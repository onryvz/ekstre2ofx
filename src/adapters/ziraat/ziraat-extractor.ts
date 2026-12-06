import * as fs from 'fs';
import {
  ParsedTransaction,
  ParseResult,
  PdfReadOptions,
  StatementSummary,
} from '../../core/types.js';
import { parseTurkishAmount } from '../../core/pdf-extractor.js';
import { sha256Hex } from '../../core/hash.js';
import { PdfDocumentData, PdfWord } from '../../core/pdf-bytes-reader.js';
import { readPdfDocument } from '../../core/pdf-reader.js';

/**
 * Clean Ziraat Bankkart payee descriptions.
 * Removes POS prefixes (e.g. S/, K/, P/), city/country suffixes (İSTANBUL TRTR).
 */
export function cleanZiraatPayee(desc: string, isPayment: boolean): string {
  if (isPayment) {
    return 'ÖDEMENİZ İÇİN TEŞEKKÜRLER';
  }

  let cleaned = desc.trim();

  // Strip leading POS/Channel prefix e.g. "S/", "K/", "P/"
  cleaned = cleaned.replace(/^[SKPV]\//i, '');

  // Strip trailing location codes like "İSTANBUL TRTR", "ANKARA TRTR", "TRTR", "TUR"
  cleaned = cleaned.replace(/\s+(İSTANBUL|ANKARA|İZMİR|BURSA|ANTALYA)?\s*(TRTR|TUR|TR)$/i, '');

  return cleaned.trim();
}

/**
 * Extracts and structures transactions from a Ziraat Bankkart statement PDF.
 */
export async function extractZiraatPdf(
  filePath: string,
  pdfOptions?: PdfReadOptions
): Promise<ParseResult> {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Dosya bulunamadı: ${filePath}`);
  }

  const doc = await readPdfDocument(filePath, pdfOptions);
  return extractZiraatFromPdfData(doc);
}

/**
 * Extracts Ziraat Bankkart transactions from pre-parsed PDF data (Node + Browser compatible).
 */
export function extractZiraatFromPdfData(doc: PdfDocumentData): ParseResult {
  const layoutText = doc.layoutText;

  // Extract primary card number: e.g. XXXX-####-####-XXXX
  const primaryCardMatch = layoutText.match(/\d{4}[-#*]+([0-9]{4})/);
  const primaryCard = primaryCardMatch ? primaryCardMatch[1] : '0000';

  // Extract statement dates (format DD/MM/YYYY)
  const cutDateMatch = layoutText.match(/Hesap\s+Kesim\s+Tarihi\s*:\s*([0-9]{2}\/[0-9]{2}\/[0-9]{4})/i);
  const dueDateMatch = layoutText.match(/Son\s+Ödeme\s+Tarihi\s*:\s*([0-9]{2}\/[0-9]{2}\/[0-9]{4})/i);
  const nextCutDateMatch = layoutText.match(/Sonraki\s+Hesap\s+Kesim\s+Tarihi\s*:\s*([0-9]{2}\/[0-9]{2}\/[0-9]{4})/i);
  const nextDueDateMatch = layoutText.match(/Sonraki\s+Son\s+Ödeme\s+Tarihi\s*:\s*([0-9]{2}\/[0-9]{2}\/[0-9]{4})/i);

  // Extract official debt and payment totals
  const debtMatch = layoutText.match(/Dönem\s+Borcu\s+TL\s*:\s*([0-9.,]+)\s*TL/i);
  const minPayMatch = layoutText.match(/Asgari\s+Ödeme\s+Tutarı\s+TL\s*:\s*([0-9.,]+)\s*TL/i);

  const periodDebt = debtMatch ? parseTurkishAmount(debtMatch[1]) : 0;
  const minPayment = minPayMatch ? parseTurkishAmount(minPayMatch[1]) : 0;

  // Format dates to ISO (YYYY-MM-DD)
  const formatIso = (dStr?: string) => {
    if (!dStr) return undefined;
    const parts = dStr.split('/');
    return parts.length === 3 ? `${parts[2]}-${parts[1]}-${parts[0]}` : dStr;
  };

  const statementDate = formatIso(cutDateMatch?.[1]);
  const dueDate = formatIso(dueDateMatch?.[1]);
  const nextStatementDate = formatIso(nextCutDateMatch?.[1]);
  const nextDueDate = formatIso(nextDueDateMatch?.[1]);

  // 2. Coordinate words for table parsing
  const words = doc.words;

  // Group table words by line (within top range 220 to 650 on page 1)
  const lineGroups = new Map<number, PdfWord[]>();
  for (const w of words) {
    if (w.top < 220 || w.top > 650) continue;
    let matchedTop: number | null = null;
    for (const top of lineGroups.keys()) {
      if (Math.abs(top - w.top) < 3.5) {
        matchedTop = top;
        break;
      }
    }
    if (matchedTop !== null) {
      lineGroups.get(matchedTop)!.push(w);
    } else {
      lineGroups.set(w.top, [w]);
    }
  }

  const sortedTops = Array.from(lineGroups.keys()).sort((a, b) => a - b);

  let currentCard = primaryCard;
  let totalSpending = 0;
  let totalPayments = 0;
  const cardTotals: Record<string, number> = {};
  const transactions: ParsedTransaction[] = [];
  const occurrenceTracker = new Map<string, number>();

  for (const top of sortedTops) {
    const rowWords = lineGroups.get(top)!.sort((a, b) => a.left - b.left);
    const rowText = rowWords.map((w) => w.text).join(' ');

    // Check for card switch header: KART NO : 6502-####-####-9469 / O*** Y****
    const cardMatch = rowText.match(/KART\s+NO\s*:\s*[0-9#-]+([0-9]{4})/i);
    if (cardMatch) {
      currentCard = cardMatch[1];
      continue;
    }

    // Date must be present at left < 50 with format DD/MM/YYYY
    const dateWord = rowWords.find(
      (w) => w.left < 50 && /^[0-9]{2}\/[0-9]{2}\/[0-9]{4}$/.test(w.text)
    );
    if (!dateWord) {
      continue;
    }

    // Description words: 50 <= left < 415
    const descWords = rowWords.filter((w) => w.left >= 50 && w.left < 415);
    const rawDescription = descWords.map((w) => w.text).join(' ').trim();

    // TL Tutar word: 415 <= left < 470
    const tutarWord = rowWords.find(
      (w) => w.left >= 415 && w.left < 470 && /[0-9]/.test(w.text)
    );
    if (!tutarWord) continue;

    const rawTutar = tutarWord.text;
    const isPayment = rawTutar.endsWith('+') || /şube-hesaptan ödeme|ödeme-teşekkür/i.test(rawDescription);
    const cleanNumStr = rawTutar.replace('+', '');
    const amountVal = parseTurkishAmount(cleanNumStr);

    // Skip zero amount rows (e.g. Bankkart Lira ile ödeme 0.00 TL)
    if (amountVal === 0) {
      continue;
    }

    const isoDate = formatIso(dateWord.text)!;
    const cleanPayee = cleanZiraatPayee(rawDescription, isPayment);
    const amount = isPayment ? Math.abs(amountVal) : -Math.abs(amountVal);

    if (isPayment) {
      totalPayments += Math.abs(amountVal);
    } else {
      totalSpending += Math.abs(amountVal);
      cardTotals[currentCard] = (cardTotals[currentCard] || 0) + Math.abs(amountVal);
    }

    // Ziraat card transactions do not need card number in notes
    const notes = '';

    // Deterministic deduplication hash
    const occurrenceKey = `${isoDate}:${amount}:${currentCard}:${rawDescription}`;
    const occIndex = (occurrenceTracker.get(occurrenceKey) || 0) + 1;
    occurrenceTracker.set(occurrenceKey, occIndex);

    const hash = sha256Hex(
      `zr:${isoDate}:${amount}:${currentCard}:${rawDescription}:${occIndex}`
    ).slice(0, 16);
    const importedId = `zr-${hash}`;

    transactions.push({
      date: isoDate,
      rawDescription,
      cleanPayee,
      amount,
      cardNumber: currentCard,
      notes,
      importedId,
      isPayment,
      transactionType: isPayment ? 'transfer' : 'expense',
    });
  }

  const summary: StatementSummary = {
    accountType: 'credit_card',
    bankId: 'ziraat',
    periodDebt,
    minPayment,
    statementDate,
    dueDate,
    nextStatementDate,
    nextDueDate,
    cardTotals,
    totalSpending: Math.round(totalSpending * 100) / 100,
    totalPayments: Math.round(totalPayments * 100) / 100,
    transactionCount: transactions.length,
  };

  return { summary, transactions };
}
