import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { cleanMoneyPayPayee, extractMoneyPayPdf } from './moneypay-extractor.js';

const SAMPLE_PDF = path.resolve(
  process.cwd(),
  'ekstre örnekleri/MoneyPay Hesap Dökümü.pdf'
);
const hasLocalSamples = fs.existsSync(SAMPLE_PDF);

describe('MoneyPay Extractor', () => {
  describe('cleanMoneyPayPayee', () => {
    it('strips trailing Harcaması and Harcama suffixes', () => {
      expect(cleanMoneyPayPayee('HAVA TRAFIK KONTROL Harcaması')).toBe('HAVA TRAFIK KONTROL');
      expect(cleanMoneyPayPayee('Migros Harcama')).toBe('Migros');
      expect(cleanMoneyPayPayee('FILE F388 MODERN   PURSAK Harcaması')).toBe(
        'FILE F388 MODERN PURSAK'
      );
    });

    it('preserves load/top-up descriptions', () => {
      expect(cleanMoneyPayPayee('Para Yükleme')).toBe('Para Yükleme');
      expect(cleanMoneyPayPayee('Dijital Kod ile Yükleme')).toBe('Dijital Kod ile Yükleme');
    });
  });

  describe('extractMoneyPayPdf', () => {
    it('throws error when file does not exist', async () => {
      await expect(extractMoneyPayPdf('/invalid/non_existent_moneypay.pdf')).rejects.toThrow(
        /Dosya bulunamadı/
      );
    });

    it.skipIf(!hasLocalSamples)('extracts all 22 transactions across 2 pages with exact balance reconciliation', async () => {
      const result = await extractMoneyPayPdf(SAMPLE_PDF);

      expect(result.summary.bankId).toBe('moneypay');
      expect(result.summary.accountType).toBe('checking');
      expect(result.summary.accountNumber).toBe('7437480');
      expect(result.summary.statementDate).toBe('01.11.2026 - 06.12.2026');
      expect(result.summary.closingBalance).toBe(2481.81);
      expect(result.summary.totalInflow).toBe(6500);
      expect(result.summary.totalOutflow).toBe(4024.89);
      expect(result.summary.openingBalance).toBe(6.7);
      expect(result.transactions).toHaveLength(22);
    });

    it.skipIf(!hasLocalSamples)('handles multi-line wrapped descriptions and dekont numbers', async () => {
      const result = await extractMoneyPayPdf(SAMPLE_PDF);

      const first = result.transactions[0];
      expect(first.date).toBe('2026-12-06');
      expect(first.cleanPayee).toBe('HAVA TRAFIK KONTROL');
      expect(first.amount).toBe(-18);
      expect(first.referenceNo).toBe('1796537508725');
      expect(first.importedId).toBe('mp-1796537508725');
      expect(first.transactionType).toBe('expense');

      const digitalLoad = result.transactions.find(
        (t) => t.cleanPayee === 'Dijital Kod ile Yükleme'
      );
      expect(digitalLoad).toBeDefined();
      expect(digitalLoad!.date).toBe('2026-11-24');
      expect(digitalLoad!.amount).toBe(500);
      expect(digitalLoad!.referenceNo).toBeUndefined();
      expect(digitalLoad!.importedId).toMatch(/^mp-[0-9a-f]{16}$/);
      expect(digitalLoad!.transactionType).toBe('income');

      const last = result.transactions[result.transactions.length - 1];
      expect(last.date).toBe('2026-11-07');
      expect(last.cleanPayee).toBe('Para Yükleme');
      expect(last.amount).toBe(2000);
      expect(last.importedId).toBe('mp-1794031997393');
    });

    it.skipIf(!hasLocalSamples)('produces unique and deterministic importedId values across runs', async () => {
      const run1 = await extractMoneyPayPdf(SAMPLE_PDF);
      const run2 = await extractMoneyPayPdf(SAMPLE_PDF);

      const ids1 = run1.transactions.map((t) => t.importedId);
      const ids2 = run2.transactions.map((t) => t.importedId);

      expect(new Set(ids1).size).toBe(22);
      expect(ids1).toEqual(ids2);
    });
  });
});
