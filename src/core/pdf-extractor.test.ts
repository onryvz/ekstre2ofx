import { describe, it, expect } from 'vitest';
import * as path from 'path';
import { extractFromPdf, parseTurkishAmount } from './pdf-extractor.js';

describe('pdf-extractor', () => {
  const samplePdfPath = path.resolve(
    __dirname,
    '../../ekstre örnekleri/VakifBankKrediKartiHesapOzeti 2.pdf'
  );

  describe('extractFromPdf', () => {
    // Happy path
    it('should extract transactions and summary from valid VakifBank PDF', () => {
      const { rows, summary } = extractFromPdf(samplePdfPath);

      expect(rows.length).toBeGreaterThan(80);
      expect(summary.periodDebt).toBe(207018.74);
      expect(summary.minPayment).toBe(82808.0);
      expect(summary.dueDate).toBe('16.11.2026');
      expect(summary.statementDate).toBe('06.11.2026');

      // Check row structure
      const firstRow = rows[0];
      expect(firstRow).toHaveProperty('date');
      expect(firstRow).toHaveProperty('desc');
      expect(firstRow).toHaveProperty('tutar');
      expect(firstRow).toHaveProperty('card');
    });

    // Failure case
    it('should throw error when PDF file does not exist', () => {
      expect(() => {
        extractFromPdf('/invalid/non_existent_path.pdf');
      }).toThrow();
    });
  });

  describe('parseTurkishAmount', () => {
    // Happy path
    it('should correctly parse Turkish decimal format with thousands separators', () => {
      expect(parseTurkishAmount('1.867,50')).toBe(1867.5);
      expect(parseTurkishAmount('207.018,74')).toBe(207018.74);
    });

    // Edge case: signs, spaces, zero, and English format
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
