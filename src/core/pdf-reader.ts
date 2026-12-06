import * as fs from 'fs';
import { execFileSync } from 'child_process';
import { PdfEngineMode, PdfReadOptions } from './types.js';
import { PdfDocumentData, PdfWord, readPdfBytes } from './pdf-bytes-reader.js';

export type { PdfWord, PdfDocumentData };

/**
 * Reads a PDF file from disk into coordinate-indexed words and layout text.
 * Uses pure-JS pdfjs-dist by default; supports --legacy-pdftotext fallback.
 */
export async function readPdfDocument(
  filePath: string,
  options: PdfReadOptions = {}
): Promise<PdfDocumentData> {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Dosya bulunamadı: ${filePath}`);
  }

  const envEngine = process.env.EKSTRE2OFX_PDF_ENGINE as PdfEngineMode | undefined;
  const engine: PdfEngineMode = options.engine || envEngine || 'auto';

  if (engine === 'pdftotext') {
    return readWithPdftotext(filePath);
  }

  const rawBytes = new Uint8Array(fs.readFileSync(filePath));
  return readPdfBytes(rawBytes);
}

function readWithPdftotext(filePath: string): PdfDocumentData {
  const tsvOutput = execFileSync('pdftotext', ['-tsv', filePath, '-'], {
    encoding: 'utf-8',
    maxBuffer: 50 * 1024 * 1024,
  });

  const words: PdfWord[] = [];
  for (const line of tsvOutput.split('\n')) {
    if (!line.trim()) continue;
    const cols = line.split('\t');
    if (cols.length < 12 || cols[0] !== '5') continue;
    const text = cols[11]?.trim();
    if (!text) continue;

    words.push({
      page: parseInt(cols[1], 10),
      left: parseFloat(cols[6]),
      top: parseFloat(cols[7]),
      width: parseFloat(cols[8]),
      height: parseFloat(cols[9]),
      text,
    });
  }

  const layoutText = execFileSync('pdftotext', ['-layout', filePath, '-'], {
    encoding: 'utf-8',
    maxBuffer: 50 * 1024 * 1024,
  });

  let firstPageLayoutText = layoutText;
  try {
    firstPageLayoutText = execFileSync('pdftotext', ['-l', '1', '-layout', filePath, '-'], {
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    // Fallback to full layoutText
  }

  return {
    words,
    layoutText,
    firstPageLayoutText,
    engineUsed: 'pdftotext',
  };
}
