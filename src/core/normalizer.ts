import { createHash } from 'crypto';
import { RawParsedRow, ParsedTransaction, StatementSummary, ParseResult } from './types.js';
import { parseTurkishAmount } from './pdf-extractor.js';

/**
 * Normalizes raw parsed statement rows into clean, structured Actual Budget transactions.
 *
 * @param rawRows - Raw rows extracted from the PDF
 * @param summaryInfo - Extracted statement summary metadata
 * @returns Fully normalized ParseResult with verified totals
 */
export function normalizeStatement(
  rawRows: RawParsedRow[],
  summaryInfo: Partial<StatementSummary> = {}
): ParseResult {
  const transactions: ParsedTransaction[] = [];
  const cardTotals: Record<string, number> = {};
  let totalSpending = 0;
  let totalPayments = 0;

  // Track occurrences of identical transactions on the same day to generate unique imported_ids
  const occurrenceMap = new Map<string, number>();

  for (const raw of rawRows) {
    const isCredit = raw.tutar.includes('+');
    const numericAmount = parseTurkishAmount(raw.tutar);
    const isPayment = raw.desc.includes('ÖDEMENİZ İÇİN TEŞEKKÜRLER');

    // In Actual Budget:
    // Expenses (debit) are NEGATIVE numbers (-220.00).
    // Inflows, refunds, discounts, and payments (credit) are POSITIVE numbers (+159280.11, +96.00).
    const amount = isCredit ? Math.abs(numericAmount) : -Math.abs(numericAmount);

    const card = raw.card || '4775';

    if (isPayment) {
      totalPayments += Math.abs(numericAmount);
    } else if (isCredit) {
      // Refunds or discounts reduce overall period spending
      totalSpending -= Math.abs(numericAmount);
      cardTotals[card] = (cardTotals[card] || 0) - Math.abs(numericAmount);
    } else {
      totalSpending += Math.abs(numericAmount);
      cardTotals[card] = (cardTotals[card] || 0) + Math.abs(numericAmount);
    }

    // Convert date DD.MM.YYYY -> YYYY-MM-DD
    const [dd, mm, yyyy] = raw.date.split('.');
    const isoDate = `${yyyy}-${mm}-${dd}`;

    // Clean Payee and extract installment info
    const { cleanPayee, installmentText, installmentInfo } = parsePayeeAndInstallment(raw.desc, raw.kalan);

    // Construct Notes
    const noteParts: string[] = [];
    if (installmentText) {
      noteParts.push(installmentText);
    }
    // Tag the specific card used (especially for virtual / ek cards)
    noteParts.push(`[Kart: ...${card}]`);

    const notes = noteParts.join(' | ');

    // Generate deterministic importedId for Actual Budget deduplication
    const occKey = `${isoDate}:${amount}:${card}:${raw.desc}`;
    const occCount = (occurrenceMap.get(occKey) || 0) + 1;
    occurrenceMap.set(occKey, occCount);

    const hashPayload = `${occKey}:${occCount}`;
    const importedId = `vb-${createHash('sha256').update(hashPayload).digest('hex').substring(0, 16)}`;

    transactions.push({
      date: isoDate,
      rawDescription: raw.desc,
      cleanPayee,
      amount,
      installmentInfo,
      cardNumber: card,
      notes,
      importedId,
      isPayment,
    });
  }

  // Round numbers to 2 decimal places to avoid floating point precision issues
  const roundedCardTotals: Record<string, number> = {};
  for (const [c, val] of Object.entries(cardTotals)) {
    roundedCardTotals[c] = Math.round(val * 100) / 100;
  }

  const finalSummary: StatementSummary = {
    periodDebt: summaryInfo.periodDebt ?? Math.round(totalSpending * 100) / 100,
    minPayment: summaryInfo.minPayment ?? 0,
    statementDate: summaryInfo.statementDate,
    dueDate: summaryInfo.dueDate,
    cardTotals: roundedCardTotals,
    totalSpending: Math.round(totalSpending * 100) / 100,
    totalPayments: Math.round(totalPayments * 100) / 100,
    transactionCount: transactions.length,
  };

  return {
    summary: finalSummary,
    transactions,
  };
}

/**
 * Separates base payee name from installment keywords and captures installment details.
 */
function parsePayeeAndInstallment(
  rawDesc: string,
  kalanTaksit: string
): {
  cleanPayee: string;
  installmentText?: string;
  installmentInfo?: { current: number; total?: number; remainingText?: string };
} {
  // Regex to match e.g. "6. Taksit", "3.Taksit", "2. İade"
  const installmentRegex = /\s+(\d+)\.\s*(Taksit|İade)/i;
  const match = rawDesc.match(installmentRegex);

  if (!match) {
    return { cleanPayee: rawDesc.trim() };
  }

  const currentInst = parseInt(match[1], 10);
  const type = match[2];
  const cleanPayee = rawDesc.replace(installmentRegex, '').trim();

  const remaining = kalanTaksit?.trim();
  let installmentText = `${currentInst}. ${type}`;
  if (remaining) {
    installmentText += ` (Kalan: ${remaining})`;
  }

  return {
    cleanPayee,
    installmentText,
    installmentInfo: {
      current: currentInst,
      remainingText: remaining || undefined,
    },
  };
}
