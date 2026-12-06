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
import { buildLayoutText, PdfDocumentData, PdfWord } from '../../core/pdf-bytes-reader.js';
import { readPdfDocument } from '../../core/pdf-reader.js';

const KUVEYT_TURKISH_GLYPHS: Record<number, string> = {
  100: 'Ç',
  103: 'Ö',
  104: 'Ü',
  107: 'â',
  111: 'ç',
  124: 'ö',
  129: 'ü',
  213: 'ı',
  247: 'ğ',
  248: 'İ',
  249: 'Ş',
  250: 'ş',
};

/**
 * Decodes Kuveyt Türk's custom +29 shifted CID font words into standard Unicode Turkish text.
 * Leaves standard Unicode words untouched.
 */
export function decodeKuveytShiftedText(text: string): string {
  if (!/[\x03-\x1f\x81Õ÷øùú]/.test(text)) {
    return text;
  }

  return Array.from(text)
    .map((ch) => {
      const code = ch.charCodeAt(0);
      if (KUVEYT_TURKISH_GLYPHS[code]) {
        return KUVEYT_TURKISH_GLYPHS[code];
      }
      if (code >= 3 && code <= 97) {
        return String.fromCharCode(code + 29);
      }
      return ch;
    })
    .join('');
}

function formatIso(d: string): string {
  const parts = d.split('/');
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
  }
  return d;
}

/**
 * Parses Kuveyt Türk monetary amounts (English dot-decimal format, optional leading '-' for payments).
 */
export function parseKuveytAmount(raw: string): { value: number; isCredit: boolean } {
  let clean = raw.trim();
  const isCredit = clean.startsWith('-') || clean.startsWith('+');
  clean = clean.replace(/^[+-]/, '').replace(/TL$/i, '').trim();
  const value = Math.abs(parseTurkishAmount(clean));
  return { value, isCredit };
}

/**
 * Cleans Kuveyt Türk transaction description and extracts installment metadata.
 */
export function cleanKuveytPayeeAndInstallment(
  rawDesc: string,
  monthlyAmount?: number
): {
  cleanPayee: string;
  installmentText?: string;
  installmentInfo?: InstallmentInfo;
  isPayment: boolean;
} {
  const trimmed = rawDesc.replace(/\s+/g, ' ').trim();

  if (/kredi\s+kart[ıi]\s+bor[çc]\s+[öo]deme/i.test(trimmed)) {
    return {
      cleanPayee: 'ÖDEMENİZ İÇİN TEŞEKKÜRLER',
      isPayment: true,
    };
  }

  let desc = trimmed;
  let installmentText: string | undefined;
  let installmentInfo: InstallmentInfo | undefined;

  // Pattern: "... 14,598.00 TL İşlemin 3 / 3 Taksidi" or "2 / 6 Taksidi"
  const instMatch = desc.match(
    /(?:[0-9.,]+\s*TL\s+)?[İI]şlemin\s+(\d+)\s*\/\s*(\d+)\s*Taksidi/i
  );

  if (instMatch) {
    const current = parseInt(instMatch[1], 10);
    const total = parseInt(instMatch[2], 10);
    installmentInfo = { current, total };

    const remaining = total - current;
    if (remaining === 1) {
      installmentText = `${current}. Taksit (Kalan: Son Taksit)`;
    } else if (remaining > 1 && monthlyAmount) {
      const formatted = monthlyAmount.toLocaleString('tr-TR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      installmentText = `${current}. Taksit (Kalan: ${remaining}x${formatted})`;
    } else if (remaining > 1) {
      installmentText = `${current}. Taksit (Kalan: ${remaining} Taksit)`;
    } else {
      installmentText = `${current}. Taksit`;
    }

    desc = desc.slice(0, instMatch.index).trim();
  }

  // Strip trailing city/country markers like "İSTANBUL TR", "ANKARA TR", "TR"
  desc = desc
    .replace(/\s+(İSTANBUL|ANKARA|İZMİR|BURSA|ANTALYA)?\s*(TRTR|TUR|TR)$/i, '')
    .trim();

  return {
    cleanPayee: desc || trimmed,
    installmentText,
    installmentInfo,
    isPayment: false,
  };
}

/**
 * Extracts Kuveyt Türk Sağlam Kart transactions from a PDF file on disk.
 */
export async function extractKuveytPdf(
  filePath: string,
  pdfOptions?: PdfReadOptions
): Promise<ParseResult> {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Dosya bulunamadı: ${filePath}`);
  }

  const doc = await readPdfDocument(filePath, pdfOptions);
  return extractKuveytFromPdfData(doc);
}

/**
 * Extracts Kuveyt Türk Sağlam Kart transactions from pre-parsed PDF data (Node + Browser compatible).
 */
export function extractKuveytFromPdfData(doc: PdfDocumentData): ParseResult {
  const decodedWords: PdfWord[] = doc.words.map((w) => ({
    ...w,
    text: decodeKuveytShiftedText(w.text),
  }));
  const layoutText = buildLayoutText(decodedWords);

  const cardMatch = layoutText.match(/Kart\s+No\s*\/\s*Card\s+Number\s+([0-9*]+)/i);
  const primaryCard = cardMatch ? cardMatch[1].slice(-4) : '0000';

  const mKesim = layoutText.match(/Statement\s+Issue\s+Date\s+([0-9/]+)/i);
  const mSon = layoutText.match(/Due\s+Date\s+for\s+Payment\s+([0-9/]+)/i);
  const mNextKesim = layoutText.match(/Next\s+Statement\s+Date\s+([0-9/]+)/i);
  const mNextSon = layoutText.match(/Next\s+Due\s+Date\s+for\s+Payment\s+([0-9/]+)/i);
  const mBorc = layoutText.match(/Your\s+Current\s+Debt\s+([0-9.,]+)\s*TL/i);
  const mAsgari = layoutText.match(/Minimum\s+Payment\s+Amount\s+([0-9.,]+)\s*TL/i);

  const statementDate = mKesim ? formatIso(mKesim[1]) : undefined;
  const dueDate = mSon ? formatIso(mSon[1]) : undefined;
  const nextStatementDate = mNextKesim ? formatIso(mNextKesim[1]) : undefined;
  const nextDueDate = mNextSon ? formatIso(mNextSon[1]) : undefined;
  const periodDebt = mBorc ? parseTurkishAmount(mBorc[1]) : undefined;
  const minPayment = mAsgari ? parseTurkishAmount(mAsgari[1]) : undefined;

  // Identify card section headers: "<last4> ile yapılan işlemler"
  const cardHeaders: Array<{ page: number; top: number; card: string }> = [];
  const headerLines = decodedWords.filter((w) => w.text === 'yapılan');
  for (const hw of headerLines) {
    const lineWords = decodedWords
      .filter((w) => w.page === hw.page && Math.abs(w.top - hw.top) < 4)
      .sort((a, b) => a.left - b.left);
    const lineStr = lineWords.map((w) => w.text).join(' ');
    const m = lineStr.match(/(\d{4})\s+ile\s+yapılan\s+işlemler/i);
    if (m) {
      cardHeaders.push({ page: hw.page, top: hw.top, card: m[1] });
    }
  }
  cardHeaders.sort((a, b) => a.page - b.page || a.top - b.top);

  // Transaction date anchors: DD/MM/YYYY at left < 75
  const dateWords = decodedWords
    .filter((w) => w.left < 75 && /^\d{2}\/\d{2}\/\d{4}$/.test(w.text))
    .sort((a, b) => a.page - b.page || a.top - b.top);

  let totalSpending = 0;
  let totalPayments = 0;
  const cardTotals: Record<string, number> = {};
  const transactions: ParsedTransaction[] = [];
  const occurrenceTracker = new Map<string, number>();

  for (const dateWord of dateWords) {
    let currentCard = primaryCard;
    for (const ch of cardHeaders) {
      if (ch.page < dateWord.page || (ch.page === dateWord.page && ch.top < dateWord.top)) {
        currentCard = ch.card;
      }
    }

    const amountWord = decodedWords.find(
      (w) =>
        w.page === dateWord.page &&
        w.left >= 450 &&
        w.left < 530 &&
        Math.abs(w.top - dateWord.top) < 5 &&
        /[0-9]/.test(w.text)
    );
    if (!amountWord) continue;

    const { value: absAmount, isCredit } = parseKuveytAmount(amountWord.text);
    if (absAmount === 0) continue;

    const descWords = decodedWords
      .filter(
        (w) =>
          w.page === dateWord.page &&
          w.left >= 75 &&
          w.left < 450 &&
          Math.abs(w.top - dateWord.top) < 5
      )
      .sort((a, b) => a.left - b.left);

    const rawDescription = descWords.map((w) => w.text).join(' ').trim();
    const { cleanPayee, installmentText, installmentInfo, isPayment: descIsPayment } =
      cleanKuveytPayeeAndInstallment(rawDescription, absAmount);

    const isPayment = descIsPayment || isCredit;
    const amount = isPayment ? absAmount : -absAmount;

    if (isPayment) {
      totalPayments += absAmount;
    } else {
      totalSpending += absAmount;
      cardTotals[currentCard] = (cardTotals[currentCard] || 0) + absAmount;
    }

    const isoDate = formatIso(dateWord.text);
    const noteParts: string[] = [];
    if (installmentText) {
      noteParts.push(installmentText);
    }
    if (currentCard !== primaryCard && currentCard !== '0000') {
      noteParts.push(`[Kart: ...${currentCard}]`);
    }
    const notes = noteParts.join(' | ');

    const occKey = `${isoDate}:${amount}:${currentCard}:${rawDescription}`;
    const occIndex = (occurrenceTracker.get(occKey) || 0) + 1;
    occurrenceTracker.set(occKey, occIndex);

    const hash = sha256Hex(`kt:${occKey}:${occIndex}`).slice(0, 16);
    const importedId = `kt-${hash}`;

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
      transactionType: isPayment ? 'transfer' : 'expense',
    });
  }

  const roundedCardTotals: Record<string, number> = {};
  for (const [c, val] of Object.entries(cardTotals)) {
    roundedCardTotals[c] = Math.round(val * 100) / 100;
  }

  const summary: StatementSummary = {
    bankId: 'kuveyt',
    accountType: 'credit_card',
    accountNumber: primaryCard,
    periodDebt,
    minPayment,
    statementDate,
    dueDate,
    nextStatementDate,
    nextDueDate,
    cardTotals: roundedCardTotals,
    totalSpending: Math.round(totalSpending * 100) / 100,
    totalPayments: Math.round(totalPayments * 100) / 100,
    transactionCount: transactions.length,
  };

  return { summary, transactions };
}
