import { describe, it, expect } from 'vitest';
import { auditStatementConsistency } from './reconciliation.js';
import { ParseResult, ParsedTransaction } from './types.js';

function makeTx(amount: number): ParsedTransaction {
  return {
    date: '2026-12-01',
    rawDescription: 'TEST',
    cleanPayee: 'Test',
    amount,
    cardNumber: '1234',
    notes: '',
    importedId: 'id-1',
    isPayment: false,
  };
}

describe('reconciliation module', () => {
  it('flags empty transactions as format-drift risk', () => {
    const res: ParseResult = {
      summary: { accountType: 'credit_card', periodDebt: 1000, totalSpending: 0, transactionCount: 0 },
      transactions: [],
    };
    const audit = auditStatementConsistency(res);
    expect(audit.status).toBe('empty');
  });

  it('returns matched when credit card spending matches periodDebt', () => {
    const res: ParseResult = {
      summary: { accountType: 'credit_card', periodDebt: 1500.5, totalSpending: 1500.5, transactionCount: 1 },
      transactions: [makeTx(-1500.5)],
    };
    const audit = auditStatementConsistency(res);
    expect(audit.status).toBe('matched');
    expect(audit.diffAmount).toBe(0);
  });

  it('returns mismatch with diffAmount when credit card spending differs from official summary', () => {
    const res: ParseResult = {
      summary: {
        accountType: 'credit_card',
        officialSpending: 2000,
        totalSpending: 1750,
        transactionCount: 1,
      },
      transactions: [makeTx(-1750)],
    };
    const audit = auditStatementConsistency(res);
    expect(audit.status).toBe('mismatch');
    expect(audit.diffAmount).toBe(250);
  });

  it('validates checking account balance equation', () => {
    const okRes: ParseResult = {
      summary: {
        accountType: 'checking',
        openingBalance: 1000,
        totalInflow: 500,
        totalOutflow: 200,
        closingBalance: 1300,
        transactionCount: 2,
      },
      transactions: [makeTx(500), makeTx(-200)],
    };
    expect(auditStatementConsistency(okRes).status).toBe('matched');

    const badRes: ParseResult = {
      summary: {
        accountType: 'checking',
        openingBalance: 1000,
        totalInflow: 500,
        totalOutflow: 200,
        closingBalance: 1450,
        transactionCount: 2,
      },
      transactions: [makeTx(500), makeTx(-200)],
    };
    const badAudit = auditStatementConsistency(badRes);
    expect(badAudit.status).toBe('mismatch');
    expect(badAudit.diffAmount).toBe(150);
  });
});
