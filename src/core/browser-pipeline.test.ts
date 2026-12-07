import { describe, it, expect } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { processStatementBytes } from './browser-pipeline.js';

async function buildPdfBytes(lines: Array<{ text: string; x: number; top: number }>): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  for (const l of lines) {
    page.drawText(l.text, { x: l.x, y: 842 - l.top - 8, size: 9, font });
  }
  return doc.save();
}

describe('browser-pipeline module', () => {
  it('converts a supported PDF buffer into OFX and CSV without filesystem access', async () => {
    const bytes = await buildPdfBytes([
      { text: 'MoneyPay Hesap Dokumu', x: 50, top: 50 },
      { text: 'Hesap No : 9988776', x: 50, top: 70 },
      { text: 'Dönem : 01.11.2026 - 30.11.2026', x: 50, top: 85 },
      { text: 'Toplam Bakiye : 850,00 TL', x: 50, top: 100 },
      { text: 'Tarih', x: 42, top: 200 },
      { text: '15.11.2026', x: 42, top: 240 },
      { text: 'Ornek Market Harcama', x: 130, top: 240 },
      { text: 'Harcama', x: 270, top: 240 },
      { text: '-150,00 TL', x: 350, top: 240 },
      { text: '1234567890', x: 440, top: 240 },
    ]);

    const res = await processStatementBytes(bytes, 'ornek.pdf');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.baseName).toBe('2026-11_MoneyPay_Vadesiz_9988776');
      expect(res.ofxContent).toContain('<TRNAMT>-150.00</TRNAMT>');
      expect(res.csvContent).toContain('Ornek Market');
      expect(res.consistency.status).toBe('matched');
    }
  });

  it('flags known bank with zero extracted transactions as empty_transactions', async () => {
    const bytes = await buildPdfBytes([
      { text: 'MoneyPay Hesap Dokumu', x: 50, top: 50 },
      { text: 'Hesap No : 9988776', x: 50, top: 70 },
      { text: 'Toplam Bakiye : 850,00 TL', x: 50, top: 100 },
    ]);

    const res = await processStatementBytes(bytes, 'bos-ekstre.pdf');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.failureType).toBe('empty_transactions');
      expect(res.anonymizedLayout).toBeDefined();
    }
  });

  it('classifies unknown bank PDF and produces anonymized layout export', async () => {
    const bytes = await buildPdfBytes([
      { text: 'Bilinmeyen Banka Ekstresi', x: 50, top: 50 },
      { text: 'IBAN : TR120001500158007301313194', x: 50, top: 70 },
      { text: '1.250,00', x: 450, top: 200 },
    ]);

    const res = await processStatementBytes(bytes, 'yeni-banka.pdf');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.failureType).toBe('unknown_bank');
      expect(res.anonymizedLayout).toBeDefined();
      const texts = res.anonymizedLayout!.words.map((w) => w.text);
      expect(texts).not.toContain('TR120001500158007301313194');
      expect(texts).toContain('9.999,99');
    }
  });

  it('rejects non-PDF files cleanly', async () => {
    const res = await processStatementBytes(new Uint8Array([1, 2, 3]), 'hesap.xlsx');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.failureType).toBe('invalid_file');
    }
  });

  it('converts synthetic İş Bankası TL credit card PDF in browser pipeline with matched consistency', async () => {
    const bytes = await buildPdfBytes([
      { text: 'isbank.com.tr', x: 48, top: 813 },
      { text: 'KREDI KARTI HESAP OZETI', x: 240, top: 80 },
      { text: 'Kart Numarasi: 4543********9999', x: 308, top: 120 },
      { text: 'Hesap Kesim Tarihi: 25.05.2026', x: 308, top: 147 },
      { text: 'Hesap Ozeti Borcu: 180,00 TL', x: 308, top: 171 },
      { text: '23/05/2026', x: 61, top: 387 },
      { text: 'ORNEK AKARYAKIT ISTANBUL TR', x: 120, top: 387 },
      { text: '300,00', x: 407, top: 387 },
      { text: '24/05/2026', x: 61, top: 399 },
      { text: 'ORNEK INDIRIM', x: 120, top: 399 },
      { text: '-120,00', x: 403, top: 399 },
    ]);

    const res = await processStatementBytes(bytes, 'isbank-ornek.pdf');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.detected.bankId).toBe('isbank');
      expect(res.baseName).toBe('2026-05_IsBankasi_KK_9999');
      expect(res.consistency.status).toBe('matched');
      expect(res.ofxContent).toContain('<TRNAMT>-300.00</TRNAMT>');
      expect(res.ofxContent).toContain('<TRNAMT>120.00</TRNAMT>');
    }
  });
});
