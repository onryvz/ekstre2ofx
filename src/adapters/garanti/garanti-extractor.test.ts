import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  cleanGarantiPayee,
  extractGarantiPdf,
  parseGarantiAmount,
  parseGarantiInstallment,
  parseGarantiTurkishDate,
} from './garanti-extractor.js';

describe('Garanti BBVA Bonus Card Extractor', () => {
  const samplePdf = path.resolve(
    __dirname,
    '../../../ekstre örnekleri/7946662318217569278Belge.pdf'
  );
  const hasLocalSample = fs.existsSync(samplePdf);

  describe('parseGarantiTurkishDate', () => {
    it('parses Turkish month names into ISO dates', () => {
      expect(parseGarantiTurkishDate('15 Kasım 2026')).toBe('2026-11-15');
      expect(parseGarantiTurkishDate('1 Aralık 2026')).toBe('2026-12-01');
      expect(parseGarantiTurkishDate('09 Ocak 2027')).toBe('2027-01-09');
    });
  });

  describe('parseGarantiAmount', () => {
    it('parses expense and + payment amounts', () => {
      expect(parseGarantiAmount('1.250,50')).toEqual({ value: 1250.5, isCredit: false });
      expect(parseGarantiAmount('316.605,10+')).toEqual({ value: 316605.1, isCredit: true });
    });
  });

  describe('parseGarantiInstallment', () => {
    it('extracts installment progress and remaining text', () => {
      const res = parseGarantiInstallment('12.500,00x1=12.500,00 2.Taksit');
      expect(res.installmentText).toBe('2. Taksit (Kalan: Son Taksit)');
      expect(res.installmentInfo).toEqual({
        current: 2,
        total: 3,
        remainingText: 'Son Taksit',
      });
    });
  });

  describe('cleanGarantiPayee', () => {
    it('normalizes payment descriptions', () => {
      expect(cleanGarantiPayee('ÖDEMENİZ İÇİN TEŞEKKÜR EDERİZ', true)).toBe(
        'ÖDEMENİZ İÇİN TEŞEKKÜRLER'
      );
    });
  });

  describe('extractGarantiPdf', () => {
    it('throws error when file does not exist', async () => {
      await expect(extractGarantiPdf('/invalid/non_existent_garanti.pdf')).rejects.toThrow(
        /Dosya bulunamadı/
      );
    });

    it.skipIf(!hasLocalSample)('extracts transactions and matches official totals', async () => {
      const res = await extractGarantiPdf(samplePdf);
      expect(res.summary.bankId).toBe('garanti');
      expect(res.summary.accountType).toBe('credit_card');
      expect(res.summary.totalSpending).toBe(res.summary.periodDebt);
      expect(res.transactions.length).toBe(9);
      for (const tx of res.transactions) {
        expect(tx.importedId).toMatch(/^gr-[a-f0-9]{16}$/);
      }
    });
  });
});
