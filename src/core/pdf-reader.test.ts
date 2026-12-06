import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { readPdfDocument } from './pdf-reader.js';

describe('pdf-reader module', () => {
  let tmpDir: string;
  let samplePdfPath: string;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ekstre2ofx-pdf-'));
    samplePdfPath = path.join(tmpDir, 'sample.pdf');

    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const page = pdfDoc.addPage([595, 842]);
    page.drawText('Hesap Kesim Tarihi : 06.11.2026', { x: 50, y: 780, size: 10, font });
    page.drawText('15.10.2026', { x: 40, y: 700, size: 10, font });
    page.drawText('ORNEK MARKET', { x: 140, y: 700, size: 10, font });
    page.drawText('125,50', { x: 460, y: 700, size: 10, font });

    const bytes = await pdfDoc.save();
    fs.writeFileSync(samplePdfPath, bytes);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('extracts coordinate-indexed words and layout text with pure-JS pdfjs engine', async () => {
    const doc = await readPdfDocument(samplePdfPath, { engine: 'pdfjs' });

    expect(doc.engineUsed).toBe('pdfjs');
    expect(doc.words.length).toBeGreaterThanOrEqual(8);
    expect(doc.firstPageLayoutText).toContain('Hesap Kesim Tarihi : 06.11.2026');
    expect(doc.layoutText).toContain('ORNEK MARKET');

    const dateWord = doc.words.find((w) => w.text === '15.10.2026');
    const amtWord = doc.words.find((w) => w.text === '125,50');
    expect(dateWord).toBeDefined();
    expect(amtWord).toBeDefined();
    expect(dateWord!.left).toBeLessThan(amtWord!.left);
    expect(Math.abs(dateWord!.top - amtWord!.top)).toBeLessThan(3);
  });

  it('throws clear error when PDF file does not exist', async () => {
    await expect(readPdfDocument('/nonexistent/file.pdf')).rejects.toThrow(/Dosya bulunamadı/);
  });
});
