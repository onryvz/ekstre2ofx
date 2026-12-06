import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  extractTebPdf,
  parseTebAmount,
  cleanTebPayeeAndInstallment,
} from './teb-extractor.js';

describe('TEB / CEPTETEB Extractor', () => {
  const samplePdf = path.resolve(
    __dirname,
    '../../../ekstre örnekleri/BKK_20261006_H_TL_19978639.PDF'
  );
  const hasLocalSamples = fs.existsSync(samplePdf);

  describe('parseTebAmount', () => {
    it('should parse standard Turkish decimal format', () => {
      expect(parseTebAmount('TL.867,51').value).toBe(867.51);
      expect(parseTebAmount('TL.867,51').isNegativeInPdf).toBe(false);
    });

    it('should parse negative payment amounts with -TL prefix', () => {
      const res = parseTebAmount('-TL.10.617,52');
      expect(res.value).toBe(10617.52);
      expect(res.isNegativeInPdf).toBe(true);
    });

    it('should parse round amounts with ",-" suffix', () => {
      expect(parseTebAmount('TL.9.750,-').value).toBe(9750.0);
      expect(parseTebAmount('TL.124.950,-').value).toBe(124950.0);
      expect(parseTebAmount('TL.0,-').value).toBe(0.0);
    });
  });

  describe('cleanTebPayeeAndInstallment', () => {
    it('should clean N11 installment transaction and extract initial purchase date', () => {
      const raw =
        '18/08 N11 ONLİNE ALIŞVERİŞ İSTANBUL (TL.2.602,54 tutarındaki 3 taksitli işleminizin 2. taksidi)';
      const cleaned = cleanTebPayeeAndInstallment(raw, 2026, 867.51);

      expect(cleaned.cleanPayee).toBe('N11 ONLİNE ALIŞVERİŞ');
      expect(cleaned.installmentText).toBe('2. Taksit (Kalan: Son Taksit)');
      expect(cleaned.initialDate).toBe('18.08.2026');
      expect(cleaned.installmentInfo).toEqual({ current: 2, total: 3 });
    });

    it('should clean Koç Pazarlama installment transaction with remaining count', () => {
      const raw =
        '03/07 KOÇ PAZARLAMA İÇ DIŞ TİANKARA (TL.58.500,- tutarındaki 6 taksitli işleminizin 4. taksidi)';
      const cleaned = cleanTebPayeeAndInstallment(raw, 2026, 9750.0);

      expect(cleaned.cleanPayee).toBe('KOÇ PAZARLAMA İÇ DIŞ TİCARET');
      expect(cleaned.installmentText).toBe('4. Taksit (Kalan: 2x9.750,00)');
      expect(cleaned.initialDate).toBe('03.07.2026');
      expect(cleaned.installmentInfo).toEqual({ current: 4, total: 6 });
    });

    it('should normalize payment description', () => {
      const raw = 'CEPTETEB ÖDEME TEŞEKKÜR EDERİZ';
      const cleaned = cleanTebPayeeAndInstallment(raw, 2026);

      expect(cleaned.cleanPayee).toBe('ÖDEMENİZ İÇİN TEŞEKKÜRLER');
      expect(cleaned.installmentText).toBeUndefined();
    });
  });

  describe.skipIf(!hasLocalSamples)('extractTebPdf (local samples)', () => {
    it('should extract all non-zero transactions from CEPTETEB statement', async () => {
      const { summary, transactions } = await extractTebPdf(samplePdf);

      // 1 payment + 2 spendings = 3 transactions (opening balance 10.617,52 row is excluded)
      expect(transactions.length).toBe(3);
      expect(summary.transactionCount).toBe(3);
      expect(summary.bankId).toBe('teb');
      expect(summary.accountType).toBe('credit_card');
      expect(summary.accountNumber).toBe('7433');
    });

    it('should match bank official totals with 0.00 TL difference', async () => {
      const { summary } = await extractTebPdf(samplePdf);

      // Official printed Dönem Harcamalarınız: 10.617,51 TL
      expect(summary.totalSpending).toBe(10617.51);
      // Official printed Dönem Borcu: 10.617,51 TL
      expect(summary.periodDebt).toBe(10617.51);
      // Official printed Asgari Ödeme: 4.248,00 TL
      expect(summary.minPayment).toBe(4248.0);
      // Official printed Ödemeleriniz: 10.617,52 TL
      expect(summary.totalPayments).toBe(10617.52);
    });

    it('should attribute spending correctly across primary and secondary cards', async () => {
      const { summary, transactions } = await extractTebPdf(samplePdf);

      expect(summary.cardTotals!['7433']).toBe(867.51);
      expect(summary.cardTotals!['2464']).toBe(9750.0);

      const n11Tx = transactions.find((t) => t.cleanPayee.includes('N11'));
      expect(n11Tx).toBeDefined();
      expect(n11Tx?.cardNumber).toBe('7433');
      expect(n11Tx?.amount).toBe(-867.51);
      // Primary card does not need [Kart: ...7433]
      expect(n11Tx?.notes).toBe('2. Taksit (Kalan: Son Taksit) | [İlk İşlem: 18.08.2026]');

      const kocTx = transactions.find((t) => t.cleanPayee.includes('KOÇ PAZARLAMA'));
      expect(kocTx).toBeDefined();
      expect(kocTx?.cardNumber).toBe('2464');
      expect(kocTx?.amount).toBe(-9750.0);
      // Secondary/virtual card tags [Kart: ...2464]
      expect(kocTx?.notes).toBe(
        '4. Taksit (Kalan: 2x9.750,00) | [İlk İşlem: 03.07.2026] | [Kart: ...2464]'
      );

      const paymentTx = transactions.find((t) => t.isPayment);
      expect(paymentTx).toBeDefined();
      expect(paymentTx?.amount).toBe(10617.52);
      expect(paymentTx?.cleanPayee).toBe('ÖDEMENİZ İÇİN TEŞEKKÜRLER');
    });

    it('should extract correct statement dates', async () => {
      const { summary } = await extractTebPdf(samplePdf);

      expect(summary.statementDate).toBe('2026-10-06');
      expect(summary.dueDate).toBe('2026-10-16');
      expect(summary.nextStatementDate).toBe('2026-11-08');
      expect(summary.nextDueDate).toBe('2026-11-18');
    });
  });
});
