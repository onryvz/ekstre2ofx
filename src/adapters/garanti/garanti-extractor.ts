import * as fs from 'fs';
import {
  InstallmentInfo,
  ParsedTransaction,
  ParseResult,
  PdfReadOptions,
  StatementSummary,
} from '../../core/types.js';
import { parseTurkishAmount } from '../../core/pdf-extractor.js';
import { sha256Hex } from '../../core/hash.js';
import { PdfDocumentData, PdfWord } from '../../core/pdf-bytes-reader.js';
import { readPdfDocument } from '../../core/pdf-reader.js';

const TURKISH_MONTHS: Record<string, string> = {
  ocak: '01',
  şubat: '02',
  subat: '02',
  mart: '03',
  nisan: '04',
  mayıs: '05',
  mayis: '05',
  haziran: '06',
  temmuz: '07',
  ağustos: '08',
  agustos: '08',
  eylül: '09',
  eylul: '09',
  ekim: '10',
  kasım: '11',
  kasim: '11',
  aralık: '12',
  aralik: '12',
};

/**
 * Parses Turkish month-name dates like "15 Kasım 2026" or "8 Aralık 2026" into ISO YYYY-MM-DD.
 */
export function parseGarantiTurkishDate(dateStr: string): string | undefined {
  const m = dateStr.trim().match(/^(\d{1,2})\s+([A-Za-zÇĞIİÖŞÜçğıİöşü]+)\s+(\d{4})$/);
  if (!m) return undefined;
  const day = m[1].padStart(2, '0');
  const monthKey = m[2].toLocaleLowerCase('tr-TR');
  const month = TURKISH_MONTHS[monthKey];
  if (!month) return undefined;
  return `${m[3]}-${month}-${day}`;
}

/**
 * Parses Garanti Bonus monetary amounts (Turkish comma-decimal format, optional trailing '+').
 */
export function parseGarantiAmount(raw: string): { value: number; isCredit: boolean } {
  const trimmed = raw.trim();
  const isCredit = trimmed.endsWith('+') || trimmed.startsWith('+');
  const clean = trimmed.replace(/[+]/g, '').replace(/TL$/i, '').trim();
  const value = Math.abs(parseTurkishAmount(clean));
  return { value, isCredit };
}

/**
 * Parses Garanti installment column text like "12.500,00x2=25.000,00 2.Taksit".
 */
export function parseGarantiInstallment(kalanText: string): {
  installmentText?: string;
  installmentInfo?: InstallmentInfo;
} {
  const trimmed = kalanText.replace(/\s+/g, ' ').trim();
  if (!trimmed) return {};

  const instMatch = trimmed.match(/(\d+)\.\s*Taksit/i);
  if (!instMatch) return {};

  const current = parseInt(instMatch[1], 10);
  const ratioMatch = trimmed.match(/([0-9.,]+)\s*x\s*(\d+)\s*=/i);
  if (ratioMatch) {
    const monthly = ratioMatch[1];
    const remainingCount = parseInt(ratioMatch[2], 10);
    const total = current + remainingCount;
    const kalanLabel = remainingCount === 1 ? 'Son Taksit' : `${remainingCount}x${monthly}`;
    return {
      installmentText: `${current}. Taksit (Kalan: ${kalanLabel})`,
      installmentInfo: { current, total, remainingText: kalanLabel },
    };
  }

  return {
    installmentText: `${current}. Taksit`,
    installmentInfo: { current },
  };
}

/**
 * Cleans Garanti transaction descriptions.
 */
export function cleanGarantiPayee(rawDesc: string, isPayment: boolean): string {
  if (isPayment || rawDesc.toLocaleLowerCase('tr-TR').includes('ödemeniz için teşekkür')) {
    return 'ÖDEMENİZ İÇİN TEŞEKKÜRLER';
  }
  return rawDesc.replace(/\s+/g, ' ').trim();
}

/**
 * Extracts Garanti BBVA Bonus Card transactions from a PDF file on disk.
 */
export async function extractGarantiPdf(
  filePath: string,
  pdfOptions?: PdfReadOptions
): Promise<ParseResult> {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Dosya bulunamadı: ${filePath}`);
  }

  const doc = await readPdfDocument(filePath, pdfOptions);
  return extractGarantiFromPdfData(doc);
}

/**
 * Extracts Garanti BBVA Bonus Card transactions from pre-parsed PDF data (Node + Browser compatible).
 */
export function extractGarantiFromPdfData(doc: PdfDocumentData): ParseResult {
  const layoutText = doc.layoutText;

  const cardMatch = layoutText.match(/Kart\s+Numaras[ıi]\s+([0-9*\s]{10,25})/i);
  const primaryCard = cardMatch ? cardMatch[1].replace(/\s+/g, '').slice(-4) : '0000';

  const mKesim = layoutText.match(/Hesap\s+Kesim\s+Tarihi\s+(\d{1,2}\s+[A-Za-zÇĞIİÖŞÜçğıİöşü]+\s+\d{4})/i);
  const mSon = layoutText.match(/Son\s+Ödeme\s+Tarihi\s*:?\s*(\d{1,2}\s+[A-Za-zÇĞIİÖŞÜçğıİöşü]+\s+\d{4})/i);
  const mBorc = layoutText.match(/Dönem\s+Borcunuz\s+([0-9.,]+)\s*TL/i);
  const mAsgari = layoutText.match(/Min\.?\s*Ödeme\s+Tutarı\s+([0-9.,]+)\s*TL/i);

  const statementDate = mKesim ? parseGarantiTurkishDate(mKesim[1]) : undefined;
  const dueDate = mSon ? parseGarantiTurkishDate(mSon[1]) : undefined;
  const periodDebt = mBorc ? parseTurkishAmount(mBorc[1]) : undefined;
  const minPayment = mAsgari ? parseTurkishAmount(mAsgari[1]) : undefined;

  // Group words into visual lines per page
  const pageLines = groupWordsByLine(doc.words);

  let currentCard = primaryCard;
  let totalSpending = 0;
  let totalPayments = 0;
  const cardTotals: Record<string, number> = {};
  const transactions: ParsedTransaction[] = [];
  const occurrenceTracker = new Map<string, number>();

  for (const lineWords of pageLines) {
    const lineText = lineWords.map((w) => w.text).join(' ');

    // Detect virtual / ek card switch header:
    // "BONUS SANAL KART BİLGİLERİNİZ: ... / 5549 60** **** 1234"
    const sanalMatch = lineText.match(/SANAL\s+KART\s+BİLGİLERİNİZ.*?(\d{4})\s*$/i);
    if (sanalMatch) {
      currentCard = sanalMatch[1];
      continue;
    }

    // Check date in İşlem Tarihi column: 100 <= left < 170
    const dateWords = lineWords.filter((w) => w.left >= 100 && w.left < 170);
    if (dateWords.length < 3) continue;
    const isoDate = parseGarantiTurkishDate(dateWords.map((w) => w.text).join(' '));
    if (!isoDate) continue;

    // Tutar (TL) column: left >= 470, excluding "bosluk" placeholder
    const amountWords = lineWords.filter(
      (w) =>
        w.left >= 470 &&
        w.text.toLowerCase() !== 'bosluk' &&
        /[0-9]/.test(w.text)
    );
    if (amountWords.length === 0) {
      // Pure Bonus reward rows have Bonus (TL) at 405..470 and empty Tutar (TL) -> skip
      continue;
    }

    const rawAmountStr = amountWords[amountWords.length - 1].text;
    const { value: absAmount, isCredit } = parseGarantiAmount(rawAmountStr);
    if (absAmount === 0) continue;

    // Description: 170 <= left < 300
    const descWords = lineWords.filter((w) => w.left >= 170 && w.left < 300);
    const rawDescription = descWords.map((w) => w.text).join(' ').trim();
    if (/ÖNCEKİ DÖNEMDEN DEVİR/i.test(rawDescription)) continue;

    // Installment / Kalan Borç: 300 <= left < 405
    const kalanWords = lineWords.filter((w) => w.left >= 300 && w.left < 405);
    const kalanText = kalanWords.map((w) => w.text).join(' ').trim();
    const { installmentText, installmentInfo } = parseGarantiInstallment(kalanText);

    const isPayment =
      isCredit && rawDescription.toLocaleLowerCase('tr-TR').includes('ödemeniz için teşekkür');
    const cleanPayee = cleanGarantiPayee(rawDescription, isPayment);
    const amount = isCredit ? absAmount : -absAmount;

    if (isPayment) {
      totalPayments += absAmount;
    } else if (isCredit) {
      totalSpending -= absAmount;
      cardTotals[currentCard] = (cardTotals[currentCard] || 0) - absAmount;
    } else {
      totalSpending += absAmount;
      cardTotals[currentCard] = (cardTotals[currentCard] || 0) + absAmount;
    }

    const noteParts: string[] = [];
    if (installmentText) noteParts.push(installmentText);
    if (currentCard !== primaryCard && currentCard !== '0000') {
      noteParts.push(`[Kart: ...${currentCard}]`);
    }
    const notes = noteParts.join(' | ');

    const occKey = `${isoDate}:${amount}:${currentCard}:${rawDescription}`;
    const occIndex = (occurrenceTracker.get(occKey) || 0) + 1;
    occurrenceTracker.set(occKey, occIndex);

    const hash = sha256Hex(`gr:${occKey}:${occIndex}`).slice(0, 16);
    const importedId = `gr-${hash}`;

    transactions.push({
      date: isoDate,
      rawDescription,
      cleanPayee,
      amount,
      installmentInfo,
      cardNumber: currentCard,
      notes,
      importedId,
      isPayment,
      transactionType: isPayment ? 'transfer' : isCredit ? 'income' : 'expense',
    });
  }

  const roundedCardTotals: Record<string, number> = {};
  for (const [c, val] of Object.entries(cardTotals)) {
    roundedCardTotals[c] = Math.round(val * 100) / 100;
  }

  const summary: StatementSummary = {
    bankId: 'garanti',
    accountType: 'credit_card',
    accountNumber: primaryCard,
    periodDebt,
    minPayment,
    statementDate,
    dueDate,
    cardTotals: roundedCardTotals,
    totalSpending: Math.round(totalSpending * 100) / 100,
    totalPayments: Math.round(totalPayments * 100) / 100,
    transactionCount: transactions.length,
  };

  return { summary, transactions };
}

function groupWordsByLine(words: PdfWord[]): PdfWord[][] {
  const sorted = [...words].sort((a, b) => a.page - b.page || a.top - b.top || a.left - b.left);
  const lines: PdfWord[][] = [];

  for (const w of sorted) {
    const last = lines[lines.length - 1];
    if (!last || last[0].page !== w.page || Math.abs(w.top - last[0].top) > 3.5) {
      lines.push([w]);
    } else {
      last.push(w);
    }
  }

  for (const line of lines) {
    line.sort((a, b) => a.left - b.left);
  }
  return lines;
}
