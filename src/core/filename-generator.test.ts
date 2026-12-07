import { describe, it, expect } from 'vitest';
import {
  extractPeriodMonth,
  formatBankName,
  formatAccountTag,
  generateBaseFilename,
} from './filename-generator.js';

describe('Filename Generator', () => {
  describe('extractPeriodMonth', () => {
    it('should parse Turkish dot notation (DD.MM.YYYY)', () => {
      expect(extractPeriodMonth('06.11.2026')).toBe('2026-11');
      expect(extractPeriodMonth('05.06.2026')).toBe('2026-06');
    });

    it('should parse slash notation (DD/MM/YYYY)', () => {
      expect(extractPeriodMonth('06/10/2026')).toBe('2026-10');
    });

    it('should parse ISO notation (YYYY-MM-DD)', () => {
      expect(extractPeriodMonth('2026-11-05')).toBe('2026-11');
    });

    it('should parse date range from checking statements', () => {
      expect(extractPeriodMonth('15.10.2026 - 06.11.2026')).toBe('2026-10');
    });

    it('should fallback to dominant transaction date if statementDate is missing', () => {
      const txs = [
        { date: '2026-10-15' },
        { date: '2026-10-20' },
        { date: '2026-11-01' },
      ];
      expect(extractPeriodMonth(undefined, txs)).toBe('2026-10');
    });
  });

  describe('formatBankName', () => {
    it('should format recognized bank ids', () => {
      expect(formatBankName('vakifbank')).toBe('VakifBank');
      expect(formatBankName('ziraat')).toBe('Ziraat');
      expect(formatBankName('teb')).toBe('CEPTETEB');
      expect(formatBankName('on_dijital')).toBe('ONDijital');
      expect(formatBankName('halkbank')).toBe('Halkbank');
    });

    it('should handle fallback gracefully', () => {
      expect(formatBankName('garanti')).toBe('Garanti');
      expect(formatBankName('isbank')).toBe('IsBankasi');
      expect(formatBankName(undefined)).toBe('Banka');
    });
  });

  describe('formatAccountTag', () => {
    it('should format checking accounts with shortened last 7 digits', () => {
      expect(formatAccountTag('vakifbank', 'checking', '00158007301313194')).toBe('Vadesiz_1313194');
      expect(formatAccountTag('vakifbank', 'checking', '1313194')).toBe('Vadesiz_1313194');
    });

    it('should format Ziraat credit cards as Bankkart_XXXX', () => {
      expect(formatAccountTag('ziraat', 'credit_card', '1040')).toBe('Bankkart_1040');
    });

    it('should format standard credit cards as KK_XXXX', () => {
      expect(formatAccountTag('vakifbank', 'credit_card', '4775')).toBe('KK_4775');
      expect(formatAccountTag('teb', 'credit_card', '7433')).toBe('KK_7433');
      expect(formatAccountTag('on_dijital', 'credit_card', '3055')).toBe('KK_3055');
    });
  });

  describe('generateBaseFilename', () => {
    it('should generate exact desired filename for VakifBank Credit Card', () => {
      expect(
        generateBaseFilename({
          bankId: 'vakifbank',
          accountType: 'credit_card',
          identifier: '4775',
          statementDate: '06.11.2026',
        })
      ).toBe('2026-11_VakifBank_KK_4775');
    });

    it('should generate exact desired filename for Ziraat Bankkart', () => {
      expect(
        generateBaseFilename({
          bankId: 'ziraat',
          accountType: 'credit_card',
          identifier: '1040',
          statementDate: '2026-11-05',
        })
      ).toBe('2026-11_Ziraat_Bankkart_1040');
    });

    it('should generate exact desired filename for VakifBank Checking Account', () => {
      expect(
        generateBaseFilename({
          bankId: 'vakifbank',
          accountType: 'checking',
          identifier: '00158007301313194',
          statementDate: '15.10.2026 - 06.11.2026',
        })
      ).toBe('2026-10_VakifBank_Vadesiz_1313194');
    });

    it('should generate exact desired filename for MoneyPay Account', () => {
      expect(
        generateBaseFilename({
          bankId: 'moneypay',
          accountType: 'checking',
          identifier: '7437480',
          statementDate: '01.11.2026 - 06.12.2026',
        })
      ).toBe('2026-11_MoneyPay_Vadesiz_7437480');
    });
  });
});
