import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  extractOnPdf,
  parseOnAmount,
  cleanOnPayee,
} from './on-extractor.js';

describe('Burgan Bank ON Dijital Extractor', () => {
  const samplePdf = path.resolve(
    __dirname,
    '../../../ekstre örnekleri/Kredi Kartı Hesap Özeti.pdf'
  );
  const hasLocalSamples = fs.existsSync(samplePdf);

  describe('parseOnAmount', () => {
    it('should parse standard expense amounts without sign', () => {
      const res = parseOnAmount('239.99');
      expect(res.value).toBe(239.99);
      expect(res.isCredit).toBe(false);
    });

    it('should parse credit amounts with leading +', () => {
      const res = parseOnAmount('+119.99');
      expect(res.value).toBe(119.99);
      expect(res.isCredit).toBe(true);
    });
  });

  describe('cleanOnPayee', () => {
    it('should clean payment transaction description', () => {
      expect(cleanOnPayee('KREDI KARTI BORC ODEME', true)).toBe('ÖDEMENİZ İÇİN TEŞEKKÜRLER');
    });

    it('should clean Google payee and strip London GBGB', () => {
      expect(cleanOnPayee('Google YouTubePremium London GBGB', false)).toBe(
        'Google YouTubePremium'
      );
    });

    it('should clean campaign reward description', () => {
      expect(
        cleanOnPayee('Dijital Platform Ödeme Kampanyası kazanım iadesi', false)
      ).toBe('ON Dijital Kampanya İadesi');
    });

    it('should clean Moka payee', () => {
      expect(cleanOnPayee('MOKA UNITED/ARVENTO MOBANKARA TR', false)).toBe(
        'MOKA UNITED/ARVENTO MOBİL'
      );
    });
  });

  describe.skipIf(!hasLocalSamples)('extractOnPdf (local samples)', () => {
    it('should extract transactions and eliminate cancelling Moka 1.00 pair by default', async () => {
      const { summary, transactions, eliminatedPairs } = await extractOnPdf(samplePdf);

      // 5 original txs - 2 eliminated (Moka 1.00 / +1.00) = 3 transactions
      expect(transactions.length).toBe(3);
      expect(eliminatedPairs?.length).toBe(1);
      expect(summary.transactionCount).toBe(3);
      expect(summary.bankId).toBe('on_dijital');
      expect(summary.accountType).toBe('credit_card');
      expect(summary.accountNumber).toBe('3055');
    });

    it('should match bank official debt and spending with 0.00 TL difference', async () => {
      const { summary } = await extractOnPdf(samplePdf);

      // Official printed Dönem Borcu: 119.99 TL
      expect(summary.periodDebt).toBe(119.99);
      // Official printed Asgari Ödeme: 24.00 TL
      expect(summary.minPayment).toBe(24.0);
      // Net spending (239.99 - 120.00 = 119.99 TL)
      expect(summary.totalSpending).toBe(119.99);
      // Payment (119.99 TL)
      expect(summary.totalPayments).toBe(119.99);
    });

    it('should attribute transactions to primary card 3055 and sanal card 4000', async () => {
      const { transactions } = await extractOnPdf(samplePdf);

      const paymentTx = transactions.find((t) => t.isPayment);
      expect(paymentTx).toBeDefined();
      expect(paymentTx?.cardNumber).toBe('3055');
      expect(paymentTx?.amount).toBe(119.99);
      expect(paymentTx?.notes).toBe('');

      const youtubeTx = transactions.find((t) => t.cleanPayee.includes('YouTube'));
      expect(youtubeTx).toBeDefined();
      expect(youtubeTx?.cardNumber).toBe('4000');
      expect(youtubeTx?.amount).toBe(-239.99);
      expect(youtubeTx?.notes).toBe('[Kart: ...4000]');

      const rewardTx = transactions.find((t) => t.cleanPayee.includes('Kampanya'));
      expect(rewardTx).toBeDefined();
      expect(rewardTx?.cardNumber).toBe('4000');
      expect(rewardTx?.amount).toBe(120.0);
      expect(rewardTx?.notes).toBe('[Kart: ...4000]');
    });

    it('should keep all transactions when eliminateRefundPairs is false', async () => {
      const { transactions } = await extractOnPdf(samplePdf, { eliminateRefundPairs: false });
      expect(transactions.length).toBe(5);
    });

    it('should extract correct statement dates', async () => {
      const { summary } = await extractOnPdf(samplePdf);

      expect(summary.statementDate).toBe('2026-11-07');
      expect(summary.dueDate).toBe('2026-11-17');
      expect(summary.nextStatementDate).toBe('2026-12-07');
      expect(summary.nextDueDate).toBe('2026-12-17');
    });
  });
});
