import { describe, it, expect } from 'vitest';
import { createAnonymizedLayout, maskSensitiveToken } from './anonymizer.js';

describe('anonymizer module', () => {
  it('masks IBANs, card numbers, amounts, dates, and long numeric IDs while keeping keywords', () => {
    expect(maskSensitiveToken('TR120001500158007301313194')).toMatch(/^TRXX/);
    expect(maskSensitiveToken('439845******7433')).toBe('XXXX********XXXX');
    expect(maskSensitiveToken('1.234,56')).toBe('9.999,99');
    expect(maskSensitiveToken('-450,00')).toBe('-999,99');
    expect(maskSensitiveToken('15.10.2026')).toBe('00.00.0000');
    expect(maskSensitiveToken('00158007301313194')).toBe('XXXXXXXXXXXXXXXXX');
    expect(maskSensitiveToken('4775')).toBe('XXXX');
    expect(maskSensitiveToken('Hesap')).toBe('Hesap');
    expect(maskSensitiveToken('Kuveyt')).toBe('Kuveyt');
  });

  it('builds anonymized coordinate export preserving bounding boxes', () => {
    const exportData = createAnonymizedLayout(
      {
        words: [
          { page: 1, left: 50.123, top: 80.456, width: 40, height: 10, text: 'Kuveyt' },
          { page: 1, left: 450, top: 200, width: 50, height: 10, text: '1.250,00' },
        ],
        layoutText: 'Kuveyt',
        firstPageLayoutText: 'Kuveyt',
        engineUsed: 'pdfjs',
      },
      'unknown'
    );

    expect(exportData.schemaVersion).toBe(1);
    expect(exportData.detectedBankId).toBe('unknown');
    expect(exportData.words[0]).toEqual({
      page: 1,
      left: 50.12,
      top: 80.46,
      width: 40,
      height: 10,
      text: 'Kuveyt',
    });
    expect(exportData.words[1].text).toBe('9.999,99');
  });
});
