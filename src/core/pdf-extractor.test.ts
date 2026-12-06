import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { extractFromPdf, parseTurkishAmount } from './pdf-extractor.js';

describe('pdf-extractor', () => {
  const samplePdfPath = path.resolve(
    __dirname,
    '../../ekstre örnekleri/VakifBankKrediKartiHesapOzeti.pdf'
  );
  const hasLocalSamples = fs.existsSync(samplePdfPath);

  describe('extractFromPdf', () => {
    it.skipIf(!hasLocalSamples)('should extract transactions and summary from valid VakifBank PDF', async () => {
      const { rows, summary } = await extractFromPdf(samplePdfPath);

      expect(rows.length).toBeGreaterThan(0);
      expect(summary.periodDebt).toBeDefined();
      expect(summary.statementDate).toMatch(/^\d{2}\.\d{2}\.\d{4}$/);

      const firstRow = rows[0];
      expect(firstRow).toHaveProperty('date');
      expect(firstRow).toHaveProperty('desc');
      expect(firstRow).toHaveProperty('tutar');
      expect(firstRow).toHaveProperty('card');
    });

    it('should throw error when PDF file does not exist', async () => {
      await expect(extractFromPdf('/invalid/non_existent_path.pdf')).rejects.toThrow();
    });
  });

  describe('parseTurkishAmount', () => {
    it('should correctly parse Turkish decimal format with thousands separators', () => {
      expect(parseTurkishAmount('1.867,50')).toBe(1867.5);
      expect(parseTurkishAmount('207.018,74')).toBe(207018.74);
    });

    it('should handle plus signs, whitespace, zero values, and English format', () => {
      expect(parseTurkishAmount('+3.916,50')).toBe(3916.5);
      expect(parseTurkishAmount('+96,00')).toBe(96.0);
      expect(parseTurkishAmount('  0,00  ')).toBe(0.0);
      expect(parseTurkishAmount('+0,00')).toBe(0.0);
      expect(parseTurkishAmount('159,280.11')).toBe(159280.11);
      expect(parseTurkishAmount('1,867.50')).toBe(1867.5);
      expect(parseTurkishAmount('+3,916.50')).toBe(3916.5);
      expect(parseTurkishAmount('0.00')).toBe(0.0);
    });
  });
});
