import { describe, it, expect } from 'vitest';
import * as path from 'path';
import { auditCsvFile, auditOfxFile, extractBankOfficialTotals, verifyStatement } from './verifier.js';

describe('verifier module', () => {
  const samplePdf = path.resolve(__dirname, '../ekstre örnekleri/VakifBankKrediKartiHesapOzeti 2.pdf');
  const sampleCsv = path.resolve(__dirname, '../ekstre örnekleri/VakifBankKrediKartiHesapOzeti 2.actual.csv');
  const sampleOfx = path.resolve(__dirname, '../ekstre örnekleri/VakifBankKrediKartiHesapOzeti 2.actual.ofx');

  describe('extractBankOfficialTotals', () => {
    it('should extract correct bank official spending and debt from PDF', () => {
      const bank = extractBankOfficialTotals(samplePdf);
      expect(bank.officialSpending).toBe(207018.74);
      expect(bank.officialPayments).toBe(159280.11);
      expect(bank.officialDebt).toBe(207018.74);
      expect(bank.cardTotals['2300']).toBe(11767.5);
      expect(bank.cardTotals['2272']).toBe(9754.02);
    });
  });

  describe('auditCsvFile', () => {
    it('should calculate identical totals from generated CSV file', () => {
      const csvAudit = auditCsvFile(sampleCsv);
      expect(csvAudit.spending).toBe(207018.74);
      expect(csvAudit.payments).toBe(159280.11);
      expect(csvAudit.cardTotals['2300']).toBe(11767.5);
      expect(csvAudit.cardTotals['2272']).toBe(9754.02);
      expect(csvAudit.txCount).toBe(109);
    });
  });

  describe('auditOfxFile', () => {
    it('should parse generated OFX and match CSV spending', () => {
      const ofxAudit = auditOfxFile(sampleOfx);
      expect(ofxAudit.spending).toBe(207018.74);
      expect(ofxAudit.payments).toBe(159280.11);
      expect(ofxAudit.txCount).toBe(109);
    });
  });

  describe('verifyStatement', () => {
    it('should return success true when PDF, CSV, and OFX match perfectly', () => {
      const result = verifyStatement(samplePdf);
      expect(result.success).toBe(true);
      expect(result.rows.length).toBeGreaterThanOrEqual(4);
      for (const r of result.rows) {
        expect(r.status).toContain('✅');
        expect(r.diff).toMatch(/0(,00)?\s*(TL|adet)/);
      }
    });
  });
});
