import { StatementSummary, ParsedTransaction, ParseResult, PdfReadOptions } from '../../core/types.js';
import { parseTurkishAmount } from '../../core/pdf-extractor.js';
import { eliminateCancellingRefundPairs } from '../../core/normalizer.js';
import { sha256Hex } from '../../core/hash.js';
import { PdfDocumentData } from '../../core/pdf-bytes-reader.js';
import { readPdfDocument } from '../../core/pdf-reader.js';

export interface OnExtractOptions extends PdfReadOptions {
  eliminateRefundPairs?: boolean;
}

/**
 * Parses Burgan Bank / ON Dijital amounts.
 * Leading '+' signifies credit/payment/refund.
 * Example:
 *   - "119.99"   -> { value: 119.99, isCredit: false }
 *   - "+119.99"  -> { value: 119.99, isCredit: true }
 *   - "+1.00"    -> { value: 1.00, isCredit: true }
 *   - "+120.00"  -> { value: 120.00, isCredit: true }
 */
export function parseOnAmount(raw: string): { value: number; isCredit: boolean } {
  let clean = raw.trim();
  const isCredit = clean.startsWith('+');
  clean = clean.replace(/^[+-]/, '').trim();
  const val = parseTurkishAmount(clean);
  return { value: Math.abs(val), isCredit };
}

/**
 * Formats a DD/MM/YYYY date to ISO YYYY-MM-DD.
 */
function formatIso(d: string): string {
  const parts = d.split('/');
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
  }
  return d;
}

/**
 * Cleans the transaction description for ON Dijital.
 */
export function cleanOnPayee(rawDesc: string, isPayment: boolean): string {
  if (/kampanyası kazanım iadesi|kampanya.*iade/i.test(rawDesc)) {
    return 'ON Dijital Kampanya İadesi';
  }

  if (isPayment || /kredi kart[ıi]\s*bor[cç]\s*odeme|kredi karti borc odeme/i.test(rawDesc)) {
    return 'ÖDEMENİZ İÇİN TEŞEKKÜRLER';
  }

  let payee = rawDesc.trim();

  // Remove city / country suffixes (e.g. " London GBGB", " ANKARA TR", " TR")
  payee = payee
    .replace(/\s+(London\s+GBGB|ANKARA\s+TR|İSTANBUL\s+TR|TR|TRTR)$/i, '')
    .trim();

  // If ends with "MOBANKARA" from truncated "MOBİL ANKARA"
  payee = payee.replace(/MOBANKARA$/i, 'MOBİL').trim();

  return payee;
}

/**
 * Extracts and normalizes transactions from Burgan Bank ON Dijital Credit Card PDF statement.
 */
export async function extractOnPdf(
  pdfPath: string,
  options: OnExtractOptions = { eliminateRefundPairs: true }
): Promise<ParseResult> {
  const doc = await readPdfDocument(pdfPath, options);
  return extractOnFromPdfData(doc, options);
}

/**
 * Extracts Burgan Bank ON Dijital transactions from pre-parsed PDF data (Node + Browser compatible).
 */
export function extractOnFromPdfData(
  doc: PdfDocumentData,
  options: OnExtractOptions = { eliminateRefundPairs: true }
): ParseResult {
  const rawLayout = doc.layoutText;

  const cardMatch = rawLayout.match(/Kart\s+Numarası\s*:\s*([0-9*\s]+)/i);
  let primaryCard = '0000';
  if (cardMatch) {
    const clean = cardMatch[1].replace(/\s+/g, '');
    primaryCard = clean.slice(-4);
  }

  const mKesim = rawLayout.match(/Hesap\s+Kesim\s+Tarihi\s*:\s*([0-9/.]+)/i);
  const mSon = rawLayout.match(/Son\s+Ödeme\s+Tarihi\s*:\s*([0-9/.]+)/i);
  const mBorc = rawLayout.match(/Dönem\s+Borcu\s*\(TL\)\s*:\s*([0-9.,]+)/i);
  const mAsgari = rawLayout.match(/Asgari\s+Ödeme\s+Tutarı\s*\(TL\)\s*:\s*([0-9.,]+)/i);
  const mSonrakiKesim = rawLayout.match(/Bir\s+Sonraki\s+Hesap\s+Kesim\s+Tarihi\s*:\s*([0-9/.]+)/i);
  const mSonrakiSon = rawLayout.match(/Bir\s+Sonraki\s+Son\s+Ödeme\s+Tarihi\s*:\s*([0-9/.]+)/i);

  const statementDate = mKesim ? formatIso(mKesim[1]) : undefined;
  const dueDate = mSon ? formatIso(mSon[1]) : undefined;
  const nextStatementDate = mSonrakiKesim ? formatIso(mSonrakiKesim[1]) : undefined;
  const nextDueDate = mSonrakiSon ? formatIso(mSonrakiSon[1]) : undefined;

  const periodDebt = mBorc ? parseTurkishAmount(mBorc[1]) : undefined;
  const minPayment = mAsgari ? parseTurkishAmount(mAsgari[1]) : undefined;

  // 2. Coordinate words for table extraction
  const words = doc.words;

  // Page 1 words only
  const page1Words = words.filter((w) => w.page === 1);

  // Card header lines: e.g. "5418 75** **** 3055 NOLU" or "4000 NOLU"
  const noluWords = page1Words.filter(
    (w) => /^NOLU$/i.test(w.text) && w.top > 250 && w.top < 600
  );
  const cardSectionWords = noluWords
    .map((nolu) => {
      const sameLineFourDigits = page1Words
        .filter(
          (w) =>
            Math.abs(w.top - nolu.top) < 4 &&
            w.left < nolu.left &&
            /^\d{4}$/.test(w.text)
        )
        .sort((a, b) => b.left - a.left);
      return sameLineFourDigits[0];
    })
    .filter((w): w is NonNullable<typeof w> => Boolean(w))
    .sort((a, b) => a.top - b.top);

  // Transaction dates: format DD/MM/YYYY at 35 <= left < 80
  const dateWords = page1Words
    .filter(
      (w) =>
        w.left >= 35 &&
        w.left < 80 &&
        /^\d{2}\/\d{2}\/\d{4}$/.test(w.text) &&
        w.top > 340 &&
        w.top < 600
    )
    .sort((a, b) => a.top - b.top);

  let totalSpending = 0;
  let totalPayments = 0;
  const cardTotals: Record<string, number> = {};
  const transactions: ParsedTransaction[] = [];
  const occurrenceTracker = new Map<string, number>();

  for (const dateWord of dateWords) {
    // Identify current card section based on preceding card header
    let currentCard = primaryCard;
    for (const cWord of cardSectionWords) {
      if (cWord.top < dateWord.top) {
        currentCard = cWord.text;
      }
    }

    // Amount word is at left >= 500, vertically aligned with dateWord (within 4 pt)
    const tutarWord = page1Words.find(
      (w) =>
        w.left >= 500 &&
        Math.abs(w.top - dateWord.top) < 4 &&
        /[0-9]/.test(w.text)
    );
    if (!tutarWord) continue;

    const { value: absAmount, isCredit } = parseOnAmount(tutarWord.text);
    if (absAmount === 0) continue;

    // Description words: 95 <= left < 320, vertically aligned with dateWord
    const descWords = page1Words
      .filter(
        (w) =>
          w.left >= 95 &&
          w.left < 320 &&
          Math.abs(w.top - dateWord.top) < 5
      )
      .sort((a, b) => a.left - b.left);

    const rawDescription = descWords.map((w) => w.text).join(' ').trim();

    // Skip opening balance or non-transaction rows
    if (/Önceki Dönem|İŞLEM TOPLAMI/i.test(rawDescription)) {
      continue;
    }

    const isPayment =
      isCredit &&
      /kredi kart[ıi]\s*bor[cç]\s*odeme/i.test(rawDescription) &&
      !/kampanya/i.test(rawDescription);
    const amount = isCredit ? absAmount : -absAmount;

    if (isPayment) {
      totalPayments += absAmount;
    } else if (isCredit) {
      // Refund or discount decreases total spending
      totalSpending -= absAmount;
      cardTotals[currentCard] = (cardTotals[currentCard] || 0) - absAmount;
    } else {
      totalSpending += absAmount;
      cardTotals[currentCard] = (cardTotals[currentCard] || 0) + absAmount;
    }

    const isoDate = formatIso(dateWord.text);
    const cleanPayee = cleanOnPayee(rawDescription, isPayment);

    const noteParts: string[] = [];
    if (currentCard !== primaryCard) {
      noteParts.push(`[Kart: ...${currentCard}]`);
    }

    const notes = noteParts.join(' | ');

    // Deduplication hash
    const occurrenceKey = `${isoDate}:${amount}:${currentCard}:${rawDescription}`;
    const occIndex = (occurrenceTracker.get(occurrenceKey) || 0) + 1;
    occurrenceTracker.set(occurrenceKey, occIndex);

    const hash = sha256Hex(
      `on:${isoDate}:${amount}:${currentCard}:${rawDescription}:${occIndex}`
    ).slice(0, 16);
    const importedId = `on-${hash}`;

    transactions.push({
      date: isoDate,
      rawDescription,
      cleanPayee,
      amount,
      cardNumber: currentCard,
      notes,
      importedId,
      isPayment,
      transactionType: isPayment ? 'transfer' : amount > 0 ? 'income' : 'expense',
    });
  }

  // Optionally eliminate cancelling expense and refund pairs (e.g. Moka 1.00 and +1.00)
  let finalTransactions = transactions;
  let eliminatedPairs: Array<{ debit: ParsedTransaction; credit: ParsedTransaction }> | undefined;

  if (options.eliminateRefundPairs !== false) {
    const pairResult = eliminateCancellingRefundPairs(transactions);
    finalTransactions = pairResult.filtered;
    eliminatedPairs = pairResult.eliminatedPairs;
  }

  const roundedCardTotals: Record<string, number> = {};
  for (const [k, v] of Object.entries(cardTotals)) {
    roundedCardTotals[k] = Math.round(v * 100) / 100;
  }

  const summary: StatementSummary = {
    accountType: 'credit_card',
    bankId: 'on_dijital',
    accountNumber: primaryCard,
    periodDebt,
    minPayment,
    statementDate,
    dueDate,
    nextStatementDate,
    nextDueDate,
    totalSpending: Math.round(totalSpending * 100) / 100,
    totalPayments: Math.round(totalPayments * 100) / 100,
    cardTotals: roundedCardTotals,
    transactionCount: finalTransactions.length,
  };

  return { summary, transactions: finalTransactions, eliminatedPairs };
}
