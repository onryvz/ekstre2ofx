import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { detectDocument } from './detector.js';
import { extractFromPdf } from './pdf-extractor.js';
import { normalizeStatement } from './normalizer.js';
import { extractVakifCheckingPdf } from '../adapters/vakifbank-checking/checking-extractor.js';
import { extractZiraatPdf } from '../adapters/ziraat/ziraat-extractor.js';
import { extractTebPdf } from '../adapters/teb/teb-extractor.js';
import { extractOnPdf } from '../adapters/on-dijital/on-extractor.js';
import { extractMoneyPayPdf } from '../adapters/moneypay/moneypay-extractor.js';
import { extractKuveytPdf } from '../adapters/kuveyt/kuveyt-extractor.js';
import { extractGarantiPdf } from '../adapters/garanti/garanti-extractor.js';
import { extractIsbankPdf } from '../adapters/isbank/isbank-extractor.js';
import { generateOfx } from '../exporters/ofx-exporter.js';
import { generateCsv } from '../exporters/csv-exporter.js';

type TextLineSpec = { text: string; x: number; top: number; size?: number };

async function createSyntheticPdf(filePath: string, items: TextLineSpec[]): Promise<void> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  const pageHeight = 842;

  for (const item of items) {
    const size = item.size ?? 9;
    // Convert top-down coordinate to PDF bottom-up baseline
    const y = pageHeight - item.top - size * 0.85;
    page.drawText(item.text, { x: item.x, y, size, font });
  }

  fs.writeFileSync(filePath, await doc.save());
}

describe('Synthetic Cross-Platform Adapter Suite (Pure-JS pdfjs-dist)', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ekstre2ofx-synth-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('parses synthetic VakifBank Credit Card PDF and produces valid OFX/CSV', async () => {
    const pdfPath = path.join(tmpDir, 'vakif-kk.pdf');
    await createSyntheticPdf(pdfPath, [
      { text: 'Kart No : 1234********5678', x: 50, top: 80 },
      { text: 'Hesap Kesim Tarihi : 06.11.2026', x: 50, top: 95 },
      { text: 'Son Ödeme Tarihi : 16.11.2026', x: 50, top: 110 },
      { text: 'Dönem Borcunuz : 1.500,00', x: 50, top: 125 },
      { text: '15.10.2026', x: 40, top: 220 },
      { text: 'ORNEK MARKET 2. Taksit', x: 100, top: 220 },
      { text: '1.500,00', x: 370, top: 220 },
      { text: 'Son Taksit', x: 440, top: 220 },
    ]);

    const { rows, summary: rawSummary } = await extractFromPdf(pdfPath);
    rawSummary.accountNumber = '5678';
    const result = normalizeStatement(rows, rawSummary, { primaryCards: ['5678'] });

    expect(result.transactions).toHaveLength(1);
    expect(result.transactions[0].cleanPayee).toBe('ORNEK MARKET');
    expect(result.transactions[0].amount).toBe(-1500);
    expect(result.transactions[0].notes).not.toContain('[Kart:');
    expect(result.summary.totalSpending).toBe(1500);

    const ofx = generateOfx(result.transactions, result.summary);
    const csv = generateCsv(result.transactions);
    expect(ofx).toContain('<ACCTID>5678</ACCTID>');
    expect(csv).toContain('ORNEK MARKET');
  });

  it('detects and parses synthetic VakifBank Checking PDF with custom payeeRules', async () => {
    const pdfPath = path.join(tmpDir, 'vakif-chk.pdf');
    await createSyntheticPdf(pdfPath, [
      { text: 'Hesap Hareketleri', x: 50, top: 50 },
      { text: 'IBAN : TR000000000000000000000001', x: 50, top: 70 },
      { text: 'Hesap No : 00158000000000001', x: 50, top: 85 },
      { text: 'Bakiye : 2.500,00 TL', x: 50, top: 100 },
      { text: '15.10.2026', x: 70, top: 250 },
      { text: '10:30', x: 130, top: 250 },
      { text: '99001122', x: 180, top: 250 },
      { text: '2.500,00', x: 280, top: 250 },
      { text: '2.500,00', x: 370, top: 250 },
      { text: 'Gelen Havale', x: 420, top: 250 },
      { text: 'ACME CORP MAAS ODEMESI', x: 100, top: 265 },
    ]);

    const detected = await detectDocument(pdfPath);
    expect(detected.bankId).toBe('vakifbank');
    expect(detected.accountType).toBe('checking');

    const res = await extractVakifCheckingPdf(pdfPath, {
      payeeRules: [{ pattern: 'ACME CORP', payee: 'Acme Corp Salary' }],
    });
    expect(res.transactions).toHaveLength(1);
    expect(res.transactions[0].cleanPayee).toBe('Acme Corp Salary');
    expect(res.transactions[0].amount).toBe(2500);
    expect(res.summary.closingBalance).toBe(2500);
  });

  it('detects and parses synthetic Ziraat Bankkart PDF', async () => {
    const pdfPath = path.join(tmpDir, 'ziraat.pdf');
    await createSyntheticPdf(pdfPath, [
      { text: 'Ziraat Bankkart Hesap Ozeti', x: 50, top: 50 },
      { text: '5309-####-####-1111', x: 50, top: 70 },
      { text: 'Hesap Kesim Tarihi : 05/11/2026', x: 50, top: 90 },
      { text: 'Dönem Borcu TL : 350,00 TL', x: 50, top: 110 },
      { text: '01/11/2026', x: 35, top: 250 },
      { text: 'S/ORNEK KAFE ANKARA TR', x: 100, top: 250 },
      { text: '350,00', x: 430, top: 250 },
    ]);

    const detected = await detectDocument(pdfPath);
    expect(detected.bankId).toBe('ziraat');
    expect(detected.identifier).toBe('1111');

    const res = await extractZiraatPdf(pdfPath);
    expect(res.transactions).toHaveLength(1);
    expect(res.transactions[0].cleanPayee).toBe('ORNEK KAFE');
    expect(res.transactions[0].amount).toBe(-350);
  });

  it('detects and parses synthetic CEPTETEB PDF', async () => {
    const pdfPath = path.join(tmpDir, 'teb.pdf');
    await createSyntheticPdf(pdfPath, [
      { text: 'CEPTETEB Kredi Karti Ozeti', x: 50, top: 50 },
      { text: 'Kart Numarasi 439845******2222', x: 50, top: 70 },
      { text: 'Hesap Kesim Tarihi 06/10/2026', x: 50, top: 90 },
      { text: 'Dönem Borcu TL.450,00', x: 50, top: 110 },
      { text: '439845******2222', x: 60, top: 250 },
      { text: '02/10/2026', x: 80, top: 280 },
      { text: 'ORNEK MAGAZA', x: 140, top: 280 },
      { text: 'TL.450,00', x: 415, top: 280 },
    ]);

    const detected = await detectDocument(pdfPath);
    expect(detected.bankId).toBe('teb');

    const res = await extractTebPdf(pdfPath);
    expect(res.transactions).toHaveLength(1);
    expect(res.transactions[0].cleanPayee).toBe('ORNEK MAGAZA');
    expect(res.transactions[0].amount).toBe(-450);
  });

  it('detects and parses synthetic ON Dijital PDF', async () => {
    const pdfPath = path.join(tmpDir, 'on.pdf');
    await createSyntheticPdf(pdfPath, [
      { text: 'ON Dijital Kredi Karti', x: 50, top: 50 },
      { text: 'Kart Numarasi : 5418 75** **** 3333', x: 50, top: 70 },
      { text: 'Hesap Kesim Tarihi : 07/11/2026', x: 50, top: 90 },
      { text: 'Dönem Borcu (TL) : 200,00', x: 50, top: 110 },
      { text: '5418 75** **** 3333 NOLU', x: 50, top: 280 },
      { text: '01/11/2026', x: 40, top: 360 },
      { text: 'ORNEK ABONELIK', x: 110, top: 360 },
      { text: '200.00', x: 510, top: 360 },
    ]);

    const detected = await detectDocument(pdfPath);
    expect(detected.bankId).toBe('on_dijital');

    const res = await extractOnPdf(pdfPath);
    expect(res.transactions).toHaveLength(1);
    expect(res.transactions[0].cleanPayee).toBe('ORNEK ABONELIK');
    expect(res.transactions[0].amount).toBe(-200);
  });

  it('detects and parses synthetic MoneyPay PDF', async () => {
    const pdfPath = path.join(tmpDir, 'moneypay.pdf');
    await createSyntheticPdf(pdfPath, [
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

    const detected = await detectDocument(pdfPath);
    expect(detected.bankId).toBe('moneypay');
    expect(detected.identifier).toBe('9988776');

    const res = await extractMoneyPayPdf(pdfPath);
    expect(res.transactions).toHaveLength(1);
    expect(res.transactions[0].cleanPayee).toBe('Ornek Market');
    expect(res.transactions[0].amount).toBe(-150);
    expect(res.transactions[0].importedId).toBe('mp-1234567890');
  });

  it('detects and parses synthetic Kuveyt Türk Sağlam Kart PDF', async () => {
    const pdfPath = path.join(tmpDir, 'kuveyt.pdf');
    await createSyntheticPdf(pdfPath, [
      { text: 'www.kuveytturk.com.tr', x: 50, top: 50 },
      { text: 'Kart No / Card Number  9792********4444', x: 50, top: 70 },
      { text: 'Statement Issue Date  08/02/2026', x: 50, top: 85 },
      { text: 'Your Current Debt  1,200.00 TL', x: 50, top: 100 },
      { text: '4444 ile yapilan islemler', x: 100, top: 210 },
      { text: '01/02/2026', x: 35, top: 250 },
      { text: 'ORNEK MAGAZA TR', x: 95, top: 250 },
      { text: '1,200.00 TL', x: 470, top: 250 },
    ]);

    const detected = await detectDocument(pdfPath);
    expect(detected.bankId).toBe('kuveyt');
    expect(detected.identifier).toBe('4444');

    const res = await extractKuveytPdf(pdfPath);
    expect(res.transactions).toHaveLength(1);
    expect(res.transactions[0].cleanPayee).toBe('ORNEK MAGAZA');
    expect(res.transactions[0].amount).toBe(-1200);
    expect(res.transactions[0].importedId).toMatch(/^kt-[a-f0-9]{16}$/);
  });

  it('detects and parses synthetic Garanti Bonus PDF', async () => {
    const pdfPath = path.join(tmpDir, 'garanti.pdf');
    await createSyntheticPdf(pdfPath, [
      { text: 'www.garantibbva.com.tr', x: 50, top: 50 },
      { text: 'Kart Numarasi  5549 60** **** 7777', x: 50, top: 70 },
      { text: 'Hesap Kesim Tarihi  1 Aralik 2026', x: 50, top: 85 },
      { text: 'Dönem Borcunuz  850,00 TL', x: 50, top: 100 },
      { text: '15 Kasim 2026', x: 105, top: 240 },
      { text: 'ORNEK BONUS KAMP', x: 175, top: 240 },
      { text: '10,00', x: 425, top: 240 },
      { text: '20 Kasim 2026', x: 105, top: 260 },
      { text: 'ORNEK MARKET', x: 175, top: 260 },
      { text: '425,00x1=425,00 2.Taksit', x: 305, top: 260 },
      { text: '850,00', x: 515, top: 260 },
    ]);

    const detected = await detectDocument(pdfPath);
    expect(detected.bankId).toBe('garanti');
    expect(detected.identifier).toBe('7777');

    const res = await extractGarantiPdf(pdfPath);
    expect(res.transactions).toHaveLength(1);
    expect(res.transactions[0].cleanPayee).toBe('ORNEK MARKET');
    expect(res.transactions[0].amount).toBe(-850);
    expect(res.transactions[0].notes).toBe('2. Taksit (Kalan: Son Taksit)');
    expect(res.transactions[0].importedId).toMatch(/^gr-[a-f0-9]{16}$/);
  });

  it('detects and parses synthetic İş Bankası TL credit card PDF', async () => {
    const pdfPath = path.join(tmpDir, 'isbank.pdf');
    await createSyntheticPdf(pdfPath, [
      { text: 'isbank.com.tr', x: 48, top: 813 },
      { text: 'KREDI KARTI HESAP OZETI', x: 240, top: 80 },
      { text: 'Kart Numarasi: 4543********9999', x: 308, top: 120 },
      { text: 'Hesap Kesim Tarihi: 25.05.2026', x: 308, top: 147 },
      { text: 'Hesap Ozeti Borcu: 180,00 TL', x: 308, top: 171 },
      { text: '23/05/2026', x: 61, top: 387 },
      { text: 'ORNEK AKARYAKIT ISTANBUL TR', x: 120, top: 387 },
      { text: '300,00', x: 407, top: 387 },
      { text: '0,05', x: 551, top: 387 },
      { text: '24/05/2026', x: 61, top: 399 },
      { text: 'ORNEK INDIRIM', x: 120, top: 399 },
      { text: '-120,00', x: 403, top: 399 },
    ]);

    const detected = await detectDocument(pdfPath);
    expect(detected.bankId).toBe('isbank');
    expect(detected.identifier).toBe('9999');

    const res = await extractIsbankPdf(pdfPath);
    expect(res.transactions).toHaveLength(2);
    expect(res.transactions[0].cleanPayee).toBe('ORNEK AKARYAKIT');
    expect(res.transactions[0].amount).toBe(-300);
    expect(res.transactions[1].amount).toBe(120);
    expect(res.summary.totalSpending).toBe(180);
    expect(res.transactions[0].importedId).toMatch(/^ib-[a-f0-9]{16}$/);
  });
});
