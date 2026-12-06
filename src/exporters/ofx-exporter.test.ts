import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { generateOfx, exportToOfxFile } from './ofx-exporter.js';
import { ParsedTransaction } from '../core/types.js';

describe('ofx-exporter', () => {
  let tempFilePath: string;

  beforeEach(() => {
    tempFilePath = path.join(os.tmpdir(), `test-export-${Date.now()}.ofx`);
  });

  afterEach(() => {
    if (fs.existsSync(tempFilePath)) {
      fs.unlinkSync(tempFilePath);
    }
  });

  const sampleTransactions: ParsedTransaction[] = [
    {
      date: '2026-10-04',
      rawDescription: 'MELODİ & CO <RESTORANT>',
      cleanPayee: 'MELODİ & CO <RESTORANT>',
      amount: -220.0,
      cardNumber: '4775',
      notes: '[Kart: ...4775]',
      importedId: 'vb-test-1',
      isPayment: false,
    },
    {
      date: '2026-10-15',
      rawDescription: 'ÖDEMENİZ İÇİN TEŞEKKÜRLER',
      cleanPayee: 'ÖDEMENİZ İÇİN TEŞEKKÜRLER',
      amount: 159280.11,
      cardNumber: '4775',
      notes: '[Kart: ...4775]',
      importedId: 'vb-test-2',
      isPayment: true,
    },
  ];

  describe('generateOfx - Happy Path', () => {
    it('should generate valid OFX 1.02 document with transactions', () => {
      const ofx = generateOfx(sampleTransactions, { periodDebt: 207018.74 });

      expect(ofx).toContain('OFXHEADER:100');
      expect(ofx).toContain('<OFX>');
      expect(ofx).toContain('<CCACCTFROM>');
      expect(ofx).toContain('<ACCTID>4775</ACCTID>');
      expect(ofx).toContain('<TRNTYPE>DEBIT</TRNTYPE>');
      expect(ofx).toContain('<TRNAMT>-220.00</TRNAMT>');
      expect(ofx).toContain('<FITID>vb-test-1</FITID>');
      expect(ofx).toContain('<TRNTYPE>CREDIT</TRNTYPE>');
      expect(ofx).toContain('<TRNAMT>159280.11</TRNAMT>');
      expect(ofx).toContain('<FITID>vb-test-2</FITID>');
    });

    it('should generate valid checking account OFX when accountType is checking', () => {
      const ofx = generateOfx(
        [
          {
            date: '2026-10-08',
            rawDescription: 'Ek Ödeme',
            cleanPayee: 'DHMİ',
            amount: 212.64,
            cardNumber: '00158007301313194',
            notes: '',
            importedId: 'vb-chk-1',
            isPayment: false,
          },
        ],
        {
          bankId: 'vakifbank',
          accountType: 'checking',
          accountNumber: '00158007301313194',
          closingBalance: 979.85,
        }
      );

      expect(ofx).toContain('<BANKMSGSRSV1>');
      expect(ofx).toContain('<BANKACCTFROM>');
      expect(ofx).toContain('<BANKID>VAKIFBANK</BANKID>');
      expect(ofx).toContain('<ACCTID>00158007301313194</ACCTID>');
      expect(ofx).toContain('<ACCTTYPE>CHECKING</ACCTTYPE>');
      expect(ofx).toContain('<BALAMT>979.85</BALAMT>');
      expect(ofx).not.toContain('<CREDITCARDMSGSRSV1>');
    });
  });

  describe('generateOfx - Edge Cases', () => {
    it('should properly escape XML characters in name and memo', () => {
      const ofx = generateOfx([sampleTransactions[0]]);
      expect(ofx).toContain('<NAME>MELODİ &amp; CO &lt;RESTORANT&gt;</NAME>');
      expect(ofx).not.toContain('& CO <');
    });

    it('should exclude payments when skipPayments is true', () => {
      const ofx = generateOfx(sampleTransactions, undefined, { skipPayments: true });
      expect(ofx).not.toContain('vb-test-2');
      expect(ofx).toContain('vb-test-1');
    });
  });

  describe('exportToOfxFile', () => {
    it('should write OFX file to filesystem', () => {
      exportToOfxFile(tempFilePath, sampleTransactions);
      expect(fs.existsSync(tempFilePath)).toBe(true);
      const content = fs.readFileSync(tempFilePath, 'utf-8');
      expect(content).toContain('OFXHEADER:100');
    });
  });
});
