import { execFileSync } from 'child_process';
import { RawParsedRow, StatementSummary } from './types.js';

interface TSVWord {
  page: number;
  top: number;
  left: number;
  width: number;
  height: number;
  text: string;
}

interface VisualRow {
  top: number;
  words: TSVWord[];
}

/**
 * Extracts raw transaction rows and metadata from a VakifBank statement PDF using pdftotext TSV mode.
 *
 * @param pdfPath - Absolute or relative path to the PDF file
 * @returns Raw parsed rows and extracted statement summary
 */
export function extractFromPdf(pdfPath: string): {
  rows: RawParsedRow[];
  summary: Partial<StatementSummary>;
} {
  // Execute pdftotext in TSV mode
  const tsvOutput = execFileSync('pdftotext', ['-tsv', pdfPath, '-'], {
    encoding: 'utf-8',
    maxBuffer: 50 * 1024 * 1024,
  });

  const words = parseTsvWords(tsvOutput);
  const visualRows = groupWordsIntoRows(words);
  return processVisualRows(visualRows);
}

/**
 * Parse TSV output from pdftotext into structured TSVWord items.
 */
function parseTsvWords(tsvContent: string): TSVWord[] {
  const lines = tsvContent.split('\n');
  const words: TSVWord[] = [];

  for (const line of lines) {
    if (!line.trim()) continue;
    const cols = line.split('\t');
    if (cols.length < 12 || cols[0] !== '5') {
      // Level 5 represents a word
      continue;
    }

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

  return words;
}

/**
 * Groups words by page and vertical (top) coordinate to reconstruct visual lines.
 */
function groupWordsIntoRows(words: TSVWord[]): Array<{ page: number; row: VisualRow }> {
  const pages = new Map<number, TSVWord[]>();
  for (const word of words) {
    const list = pages.get(word.page) ?? [];
    list.push(word);
    pages.set(word.page, list);
  }

  const result: Array<{ page: number; row: VisualRow }> = [];

  for (const [pageNum, pageWords] of Array.from(pages.entries()).sort(([a], [b]) => a - b)) {
    // Sort words by top coordinate, then left
    pageWords.sort((a, b) => a.top - b.top || a.left - b.left);

    const rows: VisualRow[] = [];
    for (const word of pageWords) {
      if (rows.length === 0 || Math.abs(word.top - rows[rows.length - 1].top) > 3.0) {
        rows.push({ top: word.top, words: [word] });
      } else {
        rows[rows.length - 1].words.push(word);
      }
    }

    for (const row of rows) {
      // Sort words inside row left to right
      row.words.sort((a, b) => a.left - b.left);
      result.push({ page: pageNum, row });
    }
  }

  return result;
}

/**
 * Process visual rows to extract transactions and summary info.
 */
function processVisualRows(visualRows: Array<{ page: number; row: VisualRow }>): {
  rows: RawParsedRow[];
  summary: Partial<StatementSummary>;
} {
  const rawRows: RawParsedRow[] = [];
  const cardTotals: Record<string, number> = {};
  let currentCard = '4775'; // Default primary card fallback

  const summary: Partial<StatementSummary> = {
    cardTotals,
    totalSpending: 0,
    totalPayments: 0,
  };

  const cardChangeRegex = /(\d{4})\*{3,8}(\d{4})/;
  const dateRegex = /^\d{2}\.\d{2}\.\d{4}$/;

  for (const { page, row } of visualRows) {
    const rowWords = row.words;
    if (rowWords.length === 0) continue;

    const rowText = rowWords.map((w) => w.text).join(' ');

    // Check for primary or secondary card number in headers / section breaks
    const cardMatch = rowText.match(cardChangeRegex);
    if (cardMatch && !rowText.includes('Toplam Harcama')) {
      // Use the last 4 digits as clean card identifier
      currentCard = cardMatch[2];
    }

    // Capture summary values
    const amtRegex = /([+-]?\d{1,3}(?:[.,]\d{3})*[.,]\d{2})/;
    if (rowText.includes('Dönem Borcunuz') && !summary.periodDebt) {
      const amtMatch = rowText.match(amtRegex);
      if (amtMatch) summary.periodDebt = parseTurkishAmount(amtMatch[1]);
    }
    if (rowText.includes('Asgari Ödeme Tutarı') && !summary.minPayment) {
      const amtMatch = rowText.match(amtRegex);
      if (amtMatch) summary.minPayment = parseTurkishAmount(amtMatch[1]);
    }
    if (rowText.includes('Hesap Kesim Tarihi') && !summary.statementDate) {
      const dMatch = rowText.match(/(\d{2}\.\d{2}\.\d{4})/);
      if (dMatch) summary.statementDate = dMatch[1];
    }
    if (rowText.includes('Son Ödeme Tarihi') && !summary.dueDate) {
      const dMatch = rowText.match(/(\d{2}\.\d{2}\.\d{4})/);
      if (dMatch) summary.dueDate = dMatch[1];
    }

    const firstWord = rowWords[0];
    // Transaction dates always appear at left < 70 and match DD.MM.YYYY
    if (firstWord.left < 70 && dateRegex.test(firstWord.text)) {
      const date = firstWord.text;

      // Classify words into columns according to page coordinate layout:
      // AÇIKLAMA: left < 350
      // TUTAR: 350 <= left < 430
      // KALAN TAKSİT: 430 <= left < 500
      // WORLDPUAN: left >= 500
      const descWords = rowWords.slice(1).filter((w) => w.left < 350);
      const tutarWords = rowWords.slice(1).filter((w) => w.left >= 350 && w.left < 430);
      const kalanWords = rowWords.slice(1).filter((w) => w.left >= 430 && w.left < 500);
      const puanWords = rowWords.slice(1).filter((w) => w.left >= 500);

      const tutar = tutarWords.map((w) => w.text).join(' ');
      const desc = descWords.map((w) => w.text).join(' ');
      const kalan = kalanWords.map((w) => w.text).join(' ');
      const puan = puanWords.map((w) => w.text).join(' ');

      // Ignore opening balance line (not a transaction to import)
      if (desc.includes('ÖNCEKİ DÖNEM HESAP ÖZETİ BAKİYENİZ')) {
        continue;
      }

      // Ignore pure reward point or campaign lines that have no monetary TUTAR
      if (!tutar.trim()) {
        continue;
      }

      // Ignore zero monetary amounts (e.g. Worldpuan Transferi +0,00)
      const numAmt = parseTurkishAmount(tutar);
      if (Math.abs(numAmt) === 0) {
        continue;
      }

      // Ignore reward point usage, return, and transfer operations
      const upperDesc = desc.toLocaleUpperCase('tr-TR');
      if (
        upperDesc.includes('PUAN KULLANIM') ||
        upperDesc.includes('WORLDPUAN IADE') ||
        upperDesc.includes('WORLDPUAN İADE') ||
        upperDesc.includes('WORLDPUAN TRANSFER')
      ) {
        continue;
      }

      rawRows.push({
        page,
        top: row.top,
        date,
        card: currentCard,
        desc,
        tutar,
        kalan,
        puan,
      });
    }
  }

  return { rows: rawRows, summary };
}

/**
 * Parses bank amount string supporting both Turkish (159.280,11) and English (159,280.11) formats.
 */
export function parseTurkishAmount(amountStr: string): number {
  const clean = amountStr.trim().replace(/\s+/g, '');
  const lastComma = clean.lastIndexOf(',');
  const lastDot = clean.lastIndexOf('.');

  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      // Turkish format: 159.280,11
      const normalized = clean.replace(/\./g, '').replace(',', '.');
      return parseFloat(normalized);
    } else {
      // English format: 159,280.11
      const normalized = clean.replace(/,/g, '');
      return parseFloat(normalized);
    }
  } else if (lastComma !== -1) {
    const parts = clean.split(',');
    if (parts[1] && parts[1].length === 2) {
      return parseFloat(parts[0] + '.' + parts[1]);
    }
    return parseFloat(clean.replace(',', '.'));
  } else if (lastDot !== -1) {
    const parts = clean.split('.');
    if (parts[1] && parts[1].length === 2) {
      return parseFloat(parts[0] + '.' + parts[1]);
    }
    return parseFloat(clean);
  }

  return parseFloat(clean) || 0;
}
