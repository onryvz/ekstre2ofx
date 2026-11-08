import { describe, it, expect } from 'vitest';
import * as path from 'path';
import { extractVakifCheckingPdf } from './checking-extractor.js';

describe('VakifBank Checking Extractor', () => {
  const samplePdf = path.resolve(
    __dirname,
    '../../../ekstre örnekleri/00158007301313194.pdf'
  );

  it('should extract all 51 transactions from VakifBank checking PDF', () => {
    const { summary, transactions } = extractVakifCheckingPdf(samplePdf);

    expect(transactions.length).toBe(51);
    expect(summary.accountType).toBe('checking');
    expect(summary.bankId).toBe('vakifbank');
    expect(summary.accountNumber).toBe('00158007301313194');
  });

  it('should match bank official closing balance to the penny', () => {
    const { summary, transactions } = extractVakifCheckingPdf(samplePdf);

    // Official balance printed on PDF: 979,85 TL
    expect(summary.closingBalance).toBe(979.85);

    // Last transaction balance after must match 979.85
    const lastTx = transactions[transactions.length - 1];
    expect(lastTx.balanceAfter).toBe(979.85);

    // Opening balance + net change = closing balance
    const netChange = summary.totalInflow! - summary.totalOutflow!;
    expect(summary.openingBalance! + netChange).toBeCloseTo(979.85, 2);
  });

  it('should detect credit card payments as transfers with card last 4', () => {
    const { transactions } = extractVakifCheckingPdf(samplePdf);

    // 1. Payment for card 4775 (-159.280,11 TL)
    const tx4775 = transactions.find(
      (t) => t.amount === -159280.11 && t.date === '2026-10-15'
    );
    expect(tx4775).toBeDefined();
    expect(tx4775?.cleanPayee).toBe('Transfer: VakıfBank (4775)');
    expect(tx4775?.transferTarget).toBe('4775');
    expect(tx4775?.transactionType).toBe('transfer');

    // 2. Payment for card 2853 (-5.330,50 TL)
    const tx2853 = transactions.find(
      (t) => t.amount === -5330.5 && t.date === '2026-10-15'
    );
    expect(tx2853).toBeDefined();
    expect(tx2853?.cleanPayee).toBe('Transfer: VakıfBank (2853)');
    expect(tx2853?.transferTarget).toBe('2853');

    // 3. Payment for Troy card 0187 (-34.944,01 TL)
    const tx0187 = transactions.find(
      (t) => t.amount === -34944.01 && t.date === '2026-10-15'
    );
    expect(tx0187).toBeDefined();
    expect(tx0187?.cleanPayee).toBe('Transfer: VakıfBank (0187)');
    expect(tx0187?.transferTarget).toBe('0187');

    // 4. Payment for Ziraat card (-31.129,67 TL)
    const txZiraat = transactions.find(
      (t) => t.amount === -31129.67 && t.date === '2026-10-15'
    );
    expect(txZiraat).toBeDefined();
    expect(txZiraat?.cleanPayee).toBe('Transfer: Ziraat Bankkart');
    expect(txZiraat?.transferTarget).toBe('ziraat');
  });

  it('should clean salary payees to DHMİ Genel Müdürlüğü', () => {
    const { transactions } = extractVakifCheckingPdf(samplePdf);

    const salaryTx = transactions.find((t) => t.amount === 178507.06);
    expect(salaryTx).toBeDefined();
    expect(salaryTx?.cleanPayee).toBe('DHMİ Genel Müdürlüğü');
    expect(salaryTx?.transactionType).toBe('income');
  });

  it('should assign unique deterministic importedIds using bank reference numbers', () => {
    const { transactions } = extractVakifCheckingPdf(samplePdf);

    const ids = new Set(transactions.map((t) => t.importedId));
    expect(ids.size).toBe(51);

    for (const t of transactions) {
      expect(t.importedId).toMatch(/^vb-chk-/);
    }
  });
});
