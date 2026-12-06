import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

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
 * Pure-JS PDF coordinate and layout reader from Uint8Array bytes (Node + Browser compatible).
 */
export async function readPdfBytes(rawBytes: Uint8Array): Promise<PdfDocumentData> {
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
