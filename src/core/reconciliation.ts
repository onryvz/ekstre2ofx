import { ParseResult, StatementConsistency } from './types.js';

const EPSILON = 0.05;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Audits parsed statement totals against official summary numbers (browser & Node compatible).
 * Helps catch silent PDF format drift (0 transactions or mismatched totals).
 */
export function auditStatementConsistency(parseResult: ParseResult): StatementConsistency {
  const { summary, transactions } = parseResult;

  if (transactions.length === 0) {
    return {
      status: 'empty',
      note: 'Ekstreden hiç işlem satırı çıkarılamadı. Banka formatı değişmiş olabilir.',
    };
  }

  if (summary.accountType === 'checking') {
    if (
      summary.openingBalance !== undefined &&
      summary.closingBalance !== undefined &&
      summary.totalInflow !== undefined &&
      summary.totalOutflow !== undefined
    ) {
      const computedClosing = round2(
        summary.openingBalance + summary.totalInflow - summary.totalOutflow
      );
      const printedClosing = round2(summary.closingBalance);
      const diff = round2(printedClosing - computedClosing);

      if (Math.abs(diff) > EPSILON) {
        return {
          status: 'mismatch',
          expectedTotal: printedClosing,
          actualTotal: computedClosing,
          diffAmount: diff,
          note: 'Açılış + Giriş - Çıkış toplamı ile Kapanış Bakiyesi arasında tutar farkı tespit edildi.',
        };
      }

      return {
        status: 'matched',
        expectedTotal: printedClosing,
        actualTotal: computedClosing,
        diffAmount: 0,
      };
    }

    return { status: 'unverified' };
  }

  const expected = summary.officialSpending ?? summary.periodDebt;
  const actual = summary.totalSpending;

  if (expected !== undefined && actual !== undefined) {
    const roundedExpected = round2(expected);
    const roundedActual = round2(actual);
    const diff = round2(roundedExpected - roundedActual);

    if (Math.abs(diff) > EPSILON) {
      return {
        status: 'mismatch',
        expectedTotal: roundedExpected,
        actualTotal: roundedActual,
        diffAmount: diff,
        note: 'Ayrıştırılan harcama toplamı ile ekstre özeti arasında fark var (önceki dönem devri/faiz veya format kayması olabilir).',
      };
    }

    return {
      status: 'matched',
      expectedTotal: roundedExpected,
      actualTotal: roundedActual,
      diffAmount: 0,
    };
  }

  return { status: 'unverified' };
}
