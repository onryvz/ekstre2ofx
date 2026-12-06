import * as fs from 'fs';
import { execFileSync } from 'child_process';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PdfEngineMode, PdfReadOptions } from './types.js';

export interface PdfWord {
  page: number;
  top: number;
  left: number;
  width: number;
  height: number;
  text: string;
}

export interface PdfDocumentData {
  words: PdfWord[];
  layoutText: string;
  firstPageLayoutText: string;
  engineUsed: 'pdfjs' | 'pdftotext';
}

interface TextItemLike {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
}

/**
 * Reads a PDF file into coordinate-indexed words and layout text.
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

  return readWithPdfJs(filePath);
}

async function readWithPdfJs(filePath: string): Promise<PdfDocumentData> {
  const rawBytes = new Uint8Array(fs.readFileSync(filePath));
  const loadingTask = pdfjs.getDocument({
    data: rawBytes,
    verbosity: 0,
    useSystemFonts: true,
    disableFontFace: true,
  });

  const pdf = await loadingTask.promise;
  const words: PdfWord[] = [];
  const pageTexts: string[] = [];

  try {
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1.0 });
      const pageHeight = viewport.height;
      const content = await page.getTextContent();
      const pageWords: PdfWord[] = [];

      for (const rawItem of content.items as TextItemLike[]) {
        if (!rawItem.str || !rawItem.transform) continue;
        const textStr = rawItem.str;
        if (!textStr.trim()) continue;

        const itemLeft = rawItem.transform[4];
        const baselineY = rawItem.transform[5];
        const itemHeight = rawItem.height || Math.abs(rawItem.transform[3]) || 10;
        const itemTop = Math.max(0, pageHeight - baselineY - itemHeight * 0.85);
        const itemWidth = rawItem.width || textStr.length * (itemHeight * 0.5);

        splitTextItemIntoWords(
          pageNum,
          textStr,
          itemLeft,
          itemTop,
          itemWidth,
          itemHeight,
          pageWords
        );
      }

      words.push(...pageWords);
      pageTexts.push(buildLayoutText(pageWords));
    }
  } finally {
    await loadingTask.destroy();
  }

  return {
    words,
    layoutText: pageTexts.join('\n\n'),
    firstPageLayoutText: pageTexts[0] || '',
    engineUsed: 'pdfjs',
  };
}

function splitTextItemIntoWords(
  page: number,
  str: string,
  itemLeft: number,
  itemTop: number,
  itemWidth: number,
  itemHeight: number,
  out: PdfWord[]
): void {
  const totalLen = Math.max(1, str.length);
  const regex = /\S+/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(str)) !== null) {
    const wordText = match[0];
    const startRatio = match.index / totalLen;
    const lenRatio = wordText.length / totalLen;

    out.push({
      page,
      left: itemLeft + startRatio * itemWidth,
      top: itemTop,
      width: Math.max(1, lenRatio * itemWidth),
      height: itemHeight,
      text: wordText,
    });
  }
}

/**
 * Reconstructs visual layout lines from bounding-box words for header regexes.
 */
export function buildLayoutText(words: PdfWord[]): string {
  if (words.length === 0) return '';

  const sorted = [...words].sort((a, b) => a.page - b.page || a.top - b.top || a.left - b.left);
  const lines: PdfWord[][] = [];

  for (const w of sorted) {
    const lastLine = lines[lines.length - 1];
    if (
      !lastLine ||
      lastLine[0].page !== w.page ||
      Math.abs(w.top - lastLine[0].top) > 3.5
    ) {
      lines.push([w]);
    } else {
      lastLine.push(w);
    }
  }

  return lines
    .map((line) => {
      line.sort((a, b) => a.left - b.left);
      let out = '';
      let prevRight = 0;
      for (let i = 0; i < line.length; i++) {
        const w = line[i];
        if (i === 0) {
          out += w.text;
        } else {
          const gap = w.left - prevRight;
          const spaces = gap > 8 ? Math.max(2, Math.round(gap / 4.5)) : 1;
          out += ' '.repeat(spaces) + w.text;
        }
        prevRight = w.left + w.width;
      }
      return out;
    })
    .join('\n');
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
