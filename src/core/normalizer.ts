import { createHash } from 'crypto';
import { RawParsedRow, ParsedTransaction, StatementSummary, ParseResult } from './types.js';
import { parseTurkishAmount } from './pdf-extractor.js';

export interface NormalizeOptions {
  /**
   * If true (default), eliminates matching expense and refund pairs occurring within the same statement.
   */
  eliminateRefundPairs?: boolean;
  /**
   * Primary card last-4 digits whose [Kart: ...] note tag should be omitted.
   */
  primaryCards?: string[];
}

/**
 * Normalizes raw parsed statement rows into clean, structured Actual Budget transactions.
 *
 * @param rawRows - Raw rows extracted from the PDF
 * @param summaryInfo - Extracted statement summary metadata
 * @param options - Normalization options (e.g. eliminating offsetting refund pairs)
 * @returns Fully normalized ParseResult with verified totals
 */
export function normalizeStatement(
  rawRows: RawParsedRow[],
  summaryInfo: Partial<StatementSummary> = {},
  options: NormalizeOptions = { eliminateRefundPairs: true }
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

    const card = raw.card || summaryInfo.accountNumber || '0000';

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
    const rawIsoDate = `${yyyy}-${mm}-${dd}`;

    // Clean Payee and extract installment info
    const { cleanPayee, installmentText, installmentInfo } = parsePayeeAndInstallment(raw.desc, raw.kalan);

    // Shift installment date to match recurring schedule month (e.g. 13.05.2026 + 6. Taksit -> 13.10.2026)
    const isoDate = installmentInfo?.current
      ? calculateInstallmentDate(rawIsoDate, installmentInfo.current, summaryInfo.statementDate)
      : rawIsoDate;

    // Construct Notes
    const noteParts: string[] = [];
    if (installmentText) {
      noteParts.push(installmentText);
      if (isoDate !== rawIsoDate) {
        noteParts.push(`[İlk İşlem: ${raw.date}]`);
      }
    }
    // Tag the specific card used for virtual / ek cards only (primary card is omitted)
    const primarySet = new Set<string>(options.primaryCards || []);
    if (summaryInfo.accountNumber) {
      primarySet.add(summaryInfo.accountNumber);
    }
    if (card !== '0000' && !primarySet.has(card)) {
      noteParts.push(`[Kart: ...${card}]`);
    }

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

  // Optionally eliminate cancelling expense and refund pairs within the same statement
  let finalTransactions = transactions;
  let eliminatedPairs: Array<{ debit: ParsedTransaction; credit: ParsedTransaction }> | undefined;

  if (options.eliminateRefundPairs !== false) {
    const pairResult = eliminateCancellingRefundPairs(transactions);
    finalTransactions = pairResult.filtered;
    eliminatedPairs = pairResult.eliminatedPairs;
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
    transactionCount: finalTransactions.length,
  };

  return {
    summary: finalSummary,
    transactions: finalTransactions,
    eliminatedPairs,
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

/**
 * Calculates the effective installment date based on original purchase date and installment number.
 *
 * E.g.: IKEA purchase on 13.05.2026 with 6. Taksit in November statement (cut date: 06.11.2026):
 * Effective date -> 2026-10-13.
 */
export function calculateInstallmentDate(
  originalDateIso: string,
  installmentNumber: number,
  statementDateStr?: string
): string {
  if (installmentNumber <= 1) {
    return originalDateIso;
  }

  const [origYear, origMonth, origDay] = originalDateIso.split('-').map(Number);

  // Parse statementDate if provided (can be DD.MM.YYYY or YYYY-MM-DD)
  let statementDate: Date | null = null;
  if (statementDateStr) {
    if (statementDateStr.includes('.')) {
      const [sD, sM, sY] = statementDateStr.split('.').map(Number);
      statementDate = new Date(sY, sM - 1, sD);
    } else if (statementDateStr.includes('-')) {
      const [sY, sM, sD] = statementDateStr.split('-').map(Number);
      statementDate = new Date(sY, sM - 1, sD);
    }
  }

  // Calculate shifted date by adding (installmentNumber - 1) months
  const targetMonthIndex = origMonth - 1 + (installmentNumber - 1);
  const targetYear = origYear + Math.floor(targetMonthIndex / 12);
  const targetMonth = (targetMonthIndex % 12) + 1; // 1..12
  const maxDays = new Date(targetYear, targetMonth, 0).getDate();
  const targetDay = Math.min(origDay, maxDays);

  const shiftedDate = new Date(targetYear, targetMonth - 1, targetDay);

  // If statement date is known:
  // An installment date belongs to the statement cycle up to the statement date (+ 3 days leeway for weekend processing).
  // If shifting exceeds statement date, it means the original date was already the current installment's date.
  if (statementDate) {
    const leewayMs = 3 * 24 * 60 * 60 * 1000;
    if (shiftedDate.getTime() > statementDate.getTime() + leewayMs) {
      return originalDateIso;
    }
  }

  const mm = String(targetMonth).padStart(2, '0');
  const dd = String(targetDay).padStart(2, '0');
  return `${targetYear}-${mm}-${dd}`;
}

/**
 * Normalizes text for comparing payees across transaction and refund descriptions.
 */
function normalizeTextForComparison(text: string): string {
  return text
    .toLocaleLowerCase('tr-TR')
    .replace(/[ıiİI]/g, 'i')
    .replace(/[ğg]/g, 'g')
    .replace(/[üu]/g, 'u')
    .replace(/[şs]/g, 's')
    .replace(/[öo]/g, 'o')
    .replace(/[çc]/g, 'c')
    .replace(/^iade\s*\/?\s*/, '')
    .replace(/\s*iade$/, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Identifies and eliminates offsetting debit/credit pairs within the same statement
 * (e.g. Media Markt 5. Taksit -6.066,50 and Media Markt 5. İade +6.066,50).
 *
 * @param transactions - List of normalized transactions
 * @returns Object with filtered transactions and eliminated pairs
 */
export function eliminateCancellingRefundPairs(transactions: ParsedTransaction[]): {
  filtered: ParsedTransaction[];
  eliminatedPairs: Array<{ debit: ParsedTransaction; credit: ParsedTransaction }>;
} {
  const eliminatedPairs: Array<{ debit: ParsedTransaction; credit: ParsedTransaction }> = [];
  const usedIndices = new Set<number>();

  // Find all refund credits (amount > 0 and not isPayment)
  for (let cIdx = 0; cIdx < transactions.length; cIdx++) {
    const credit = transactions[cIdx];
    if (credit.amount <= 0 || credit.isPayment || usedIndices.has(cIdx)) {
      continue;
    }

    const normCreditPayee = normalizeTextForComparison(credit.cleanPayee);
    const creditInst = credit.installmentInfo?.current;

    // Search for a matching debit
    let bestDebitIdx = -1;
    let minTimeDiff = Infinity;

    for (let dIdx = 0; dIdx < transactions.length; dIdx++) {
      if (dIdx === cIdx || usedIndices.has(dIdx)) continue;
      const debit = transactions[dIdx];
      if (debit.amount >= 0) continue;

      // 1. Amount match (0.01 TL tolerance)
      if (Math.abs(Math.abs(debit.amount) - credit.amount) >= 0.01) continue;

      // 2. Card number match
      if (debit.cardNumber !== credit.cardNumber) continue;

      // 3. Installment number match
      const debitInst = debit.installmentInfo?.current;
      if (creditInst !== undefined || debitInst !== undefined) {
        if (creditInst !== debitInst) {
          continue;
        }
      }

      // 4. Payee similarity match
      const normDebitPayee = normalizeTextForComparison(debit.cleanPayee);
      const isExactMatch = normCreditPayee === normDebitPayee;
      const minLen = Math.min(normCreditPayee.length, normDebitPayee.length);
      const isSubstringMatch =
        minLen >= 4 &&
        (normCreditPayee.includes(normDebitPayee) || normDebitPayee.includes(normCreditPayee));

      if (!isExactMatch && !isSubstringMatch) continue;

      // Check date proximity
      const timeDiff = Math.abs(new Date(debit.date).getTime() - new Date(credit.date).getTime());
      if (timeDiff < minTimeDiff) {
        minTimeDiff = timeDiff;
        bestDebitIdx = dIdx;
      }
    }

    if (bestDebitIdx !== -1) {
      usedIndices.add(cIdx);
      usedIndices.add(bestDebitIdx);
      eliminatedPairs.push({
        debit: transactions[bestDebitIdx],
        credit,
      });
    }
  }

  const filtered = transactions.filter((_, idx) => !usedIndices.has(idx));
  return { filtered, eliminatedPairs };
}
