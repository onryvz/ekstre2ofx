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
    expect(maskSensitiveToken('onur@example.com')).toBe('***@***.***');
    expect(maskSensitiveToken('05321234567')).toBe('05XX-XXX-XX-XX');
  });

  it('masks customer greetings, spaced phone numbers, and personal address lines while preserving headers', () => {
    const exportData = createAnonymizedLayout(
      {
        words: [
          { page: 1, left: 40, top: 20, width: 35, height: 10, text: 'Sayın' },
          { page: 1, left: 80, top: 20, width: 40, height: 10, text: 'Ahmet' },
          { page: 1, left: 125, top: 20, width: 40, height: 10, text: 'Yılmaz' },
          { page: 1, left: 40, top: 35, width: 50, height: 10, text: 'Atatürk' },
          { page: 1, left: 95, top: 35, width: 30, height: 10, text: 'Mah.' },
          { page: 1, left: 130, top: 35, width: 35, height: 10, text: 'No:12' },
          { page: 1, left: 40, top: 50, width: 30, height: 10, text: '0532' },
          { page: 1, left: 75, top: 50, width: 25, height: 10, text: '123' },
          { page: 1, left: 105, top: 50, width: 20, height: 10, text: '45' },
          { page: 1, left: 130, top: 50, width: 20, height: 10, text: '67' },
          { page: 1, left: 40, top: 80, width: 60, height: 10, text: 'Harcama' },
        ],
        layoutText: '',
        firstPageLayoutText: '',
        engineUsed: 'pdfjs',
      },
      'unknown'
    );

    const texts = exportData.words.map((w) => w.text);
    expect(texts.slice(0, 3)).toEqual(['Sayın', 'AD_SOYAD', 'AD_SOYAD']);
    expect(texts.slice(3, 6)).toEqual(['ADRES_BILGISI', 'ADRES_BILGISI', 'ADRES_BILGISI']);
    expect(texts.slice(6, 10)).toEqual(['05XX', 'XXX', 'XX', 'XX']);
    expect(texts[10]).toBe('Harcama');
  });

  it('stops greeting masking before right-column statement metadata on the same line', () => {
    const exportData = createAnonymizedLayout(
      {
        words: [
          { page: 1, left: 56, top: 147, width: 15, height: 9, text: 'SN.' },
          { page: 1, left: 77, top: 147, width: 18, height: 9, text: 'ORNEK' },
          { page: 1, left: 98, top: 147, width: 20, height: 9, text: 'KISI' },
          { page: 1, left: 308, top: 147, width: 24, height: 9, text: 'Hesap' },
          { page: 1, left: 332, top: 147, width: 22, height: 9, text: 'Kesim' },
          { page: 1, left: 356, top: 147, width: 25, height: 9, text: 'Tarihi:' },
          { page: 1, left: 454, top: 147, width: 40, height: 9, text: '25.05.2026' },
        ],
        layoutText: '',
        firstPageLayoutText: '',
        engineUsed: 'pdfjs',
      },
      'isbank'
    );

    expect(exportData.words.map((w) => w.text)).toEqual([
      'SN.',
      'AD_SOYAD',
      'AD_SOYAD',
      'Hesap',
      'Kesim',
      'Tarihi:',
      '00.00.0000',
    ]);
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
