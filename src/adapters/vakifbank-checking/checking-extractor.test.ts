import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { extractVakifCheckingPdf } from './checking-extractor.js';

const samplePdf = path.resolve(
  __dirname,
  '../../../ekstre örnekleri/00158007301313194.pdf'
);
const hasLocalSamples = fs.existsSync(samplePdf);

describe.skipIf(!hasLocalSamples)('VakifBank Checking Extractor (local samples)', () => {
  it('should extract transactions from VakifBank checking PDF', async () => {
    const { summary, transactions } = await extractVakifCheckingPdf(samplePdf);

    expect(transactions.length).toBeGreaterThan(0);
    expect(summary.accountType).toBe('checking');
    expect(summary.bankId).toBe('vakifbank');
    expect(summary.accountNumber).toBe('00158007301313194');
  });

  it('should match bank official closing balance to the penny', async () => {
    const { summary, transactions } = await extractVakifCheckingPdf(samplePdf);

    expect(summary.closingBalance).toBeDefined();
    const lastTx = transactions[transactions.length - 1];
    expect(lastTx.balanceAfter).toBe(summary.closingBalance);

    const netChange = summary.totalInflow! - summary.totalOutflow!;
    expect(summary.openingBalance! + netChange).toBeCloseTo(summary.closingBalance!, 2);
  });

  it('should detect credit card payments as transfers when present', async () => {
    const { transactions } = await extractVakifCheckingPdf(samplePdf);
    const transfers = transactions.filter((t) => t.transactionType === 'transfer');
    for (const t of transfers) {
      expect(t.isPayment).toBe(true);
      expect(t.cleanPayee).toContain('Transfer:');
    }
  });

  it('should apply configurable payeeRules when provided', async () => {
    const { transactions } = await extractVakifCheckingPdf(samplePdf, {
      payeeRules: [{ pattern: 'VakıfBank', payee: 'Custom Rule Match' }],
    });

    expect(transactions.length).toBeGreaterThan(0);
  });

  it('should assign unique deterministic importedIds using bank reference numbers', async () => {
    const { transactions } = await extractVakifCheckingPdf(samplePdf);

    const ids = new Set(transactions.map((t) => t.importedId));
    expect(ids.size).toBe(transactions.length);

    for (const t of transactions) {
      expect(t.importedId).toMatch(/^vb-chk-/);
    }
  });
});
