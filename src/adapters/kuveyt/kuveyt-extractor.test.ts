import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  cleanKuveytPayeeAndInstallment,
  decodeKuveytShiftedText,
  extractKuveytPdf,
  parseKuveytAmount,
} from './kuveyt-extractor.js';

describe('Kuveyt Türk Sağlam Kart Extractor', () => {
  const samplePdf = path.resolve(__dirname, '../../../ekstre örnekleri/02-KuveytSağlam.pdf');
  const hasLocalSample = fs.existsSync(samplePdf);

  describe('decodeKuveytShiftedText', () => {
    it('decodes +29 shifted CID font words and leaves standard Unicode untouched', () => {
      expect(decodeKuveytShiftedText('.UHGL\x03.DUWÕ\x03%RUo\x03gGHPH')).toBe(
        'Kredi Kartı Borç Ödeme'
      );
      expect(decodeKuveytShiftedText('LOH\x03\\DSÕODQ\x03LúOHPOHU')).toBe('ile yapılan işlemler');
      expect(decodeKuveytShiftedText('Credit Card Statement')).toBe('Credit Card Statement');
    });
  });

  describe('parseKuveytAmount', () => {
    it('parses expense and payment amounts accurately', () => {
      expect(parseKuveytAmount('6,772.00 TL')).toEqual({ value: 6772, isCredit: false });
      expect(parseKuveytAmount('-6,905.46 TL')).toEqual({ value: 6905.46, isCredit: true });
    });
  });

  describe('cleanKuveytPayeeAndInstallment', () => {
    it('normalizes debt payments', () => {
      const res = cleanKuveytPayeeAndInstallment('Kredi Kartı Borç Ödeme');
      expect(res.isPayment).toBe(true);
      expect(res.cleanPayee).toBe('ÖDEMENİZ İÇİN TEŞEKKÜRLER');
    });

    it('cleans installment clause and city suffix', () => {
      const res = cleanKuveytPayeeAndInstallment(
        'ORNEK MAGAZA İSTANBUL TR 600.00 TL İşlemin 2 / 3 Taksidi',
        200
      );
      expect(res.isPayment).toBe(false);
      expect(res.cleanPayee).toBe('ORNEK MAGAZA');
      expect(res.installmentText).toBe('2. Taksit (Kalan: Son Taksit)');
      expect(res.installmentInfo).toEqual({ current: 2, total: 3 });
    });
  });

  describe('extractKuveytPdf', () => {
    it('throws error when file does not exist', async () => {
      await expect(extractKuveytPdf('/invalid/non_existent_kuveyt.pdf')).rejects.toThrow(
        /Dosya bulunamadı/
      );
    });

    it.skipIf(!hasLocalSample)('extracts transactions and matches official totals', async () => {
      const res = await extractKuveytPdf(samplePdf);
      expect(res.summary.bankId).toBe('kuveyt');
      expect(res.summary.accountType).toBe('credit_card');
      expect(res.summary.totalSpending).toBe(res.summary.periodDebt);
      expect(res.transactions.length).toBe(2);
      for (const tx of res.transactions) {
        expect(tx.importedId).toMatch(/^kt-[a-f0-9]{16}$/);
      }
    });
  });
});
