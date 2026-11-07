import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { generateCsv, exportToCsvFile } from './csv-exporter.js';
import { ParsedTransaction } from '../core/types.js';

describe('csv-exporter', () => {
  let tempFilePath: string;

  beforeEach(() => {
    tempFilePath = path.join(os.tmpdir(), `test-export-${Date.now()}.csv`);
  });

  afterEach(() => {
    if (fs.existsSync(tempFilePath)) {
      fs.unlinkSync(tempFilePath);
    }
  });

  const sampleTransactions: ParsedTransaction[] = [
    {
      date: '2026-10-04',
      rawDescription: 'MELODİ RESTORANT/ANKARA',
      cleanPayee: 'MELODİ RESTORANT/ANKARA',
      amount: -220.0,
      cardNumber: '4775',
      notes: '[Kart: ...4775]',
      importedId: 'vb-1',
      isPayment: false,
    },
    {
      date: '2026-10-15',
      rawDescription: 'ÖDEMENİZ İÇİN TEŞEKKÜRLER',
      cleanPayee: 'ÖDEMENİZ İÇİN TEŞEKKÜRLER',
      amount: 159280.11,
      cardNumber: '4775',
      notes: '[Kart: ...4775]',
      importedId: 'vb-2',
      isPayment: true,
    },
    {
      date: '2026-10-20',
      rawDescription: 'BIM A.S., K003 "SUBE"',
      cleanPayee: 'BIM A.S., K003 "SUBE"',
      amount: -204.5,
      cardNumber: '4775',
      notes: 'Contains, comma "and quotes"',
      importedId: 'vb-3',
      isPayment: false,
    },
  ];

  describe('generateCsv - Happy Path', () => {
    it('should generate valid RFC 4180 CSV with UTF-8 BOM and correct headers', () => {
      const csv = generateCsv(sampleTransactions);

      expect(csv.startsWith('\uFEFF')).toBe(true);
      expect(csv).toContain('Date,Payee,Notes,Amount');
      expect(csv).toContain('2026-10-04,MELODİ RESTORANT/ANKARA,[Kart: ...4775],-220.00');
      expect(csv).toContain('2026-10-15,ÖDEMENİZ İÇİN TEŞEKKÜRLER,[Kart: ...4775],159280.11');
    });
  });

  describe('generateCsv - Edge Cases', () => {
    it('should properly escape quotes and commas in fields', () => {
      const csv = generateCsv([sampleTransactions[2]]);
      // Double quotes should be escaped as "" and wrapped in quotes
      expect(csv).toContain('"BIM A.S., K003 ""SUBE"""');
      expect(csv).toContain('"Contains, comma ""and quotes"""');
    });

    it('should skip payment transaction when skipPayments option is true', () => {
      const csv = generateCsv(sampleTransactions, { skipPayments: true });
      expect(csv).not.toContain('ÖDEMENİZ İÇİN TEŞEKKÜRLER');
      expect(csv).toContain('MELODİ RESTORANT/ANKARA');
    });
  });

  describe('exportToCsvFile', () => {
    it('should write CSV content to filesystem', () => {
      exportToCsvFile(tempFilePath, sampleTransactions);
      expect(fs.existsSync(tempFilePath)).toBe(true);
      const content = fs.readFileSync(tempFilePath, 'utf-8');
      expect(content).toContain('MELODİ RESTORANT');
    });
  });
});
