import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { extractZiraatPdf, cleanZiraatPayee } from './ziraat-extractor.js';

describe('Ziraat Bankkart Extractor', () => {
  const samplePdf = path.resolve(
    __dirname,
    '../../../ekstre örnekleri/Z261105CBKKMCP161289.pdf'
  );
  const hasLocalSamples = fs.existsSync(samplePdf);

  it('should clean Ziraat payees properly', () => {
    expect(cleanZiraatPayee('S/ZEPLIN ENERJİ İSTANBUL TRTR', false)).toBe('ZEPLIN ENERJİ');
    expect(cleanZiraatPayee('K/MİGROS TİCARET ANKARA TR', false)).toBe('MİGROS TİCARET');
    expect(cleanZiraatPayee('4023 şube-hesaptan ödeme-teşekkür ederiz', true)).toBe('ÖDEMENİZ İÇİN TEŞEKKÜRLER');
  });

  it.skipIf(!hasLocalSamples)('should extract all non-zero transactions from Ziraat statement', async () => {
    const { summary, transactions } = await extractZiraatPdf(samplePdf);

    // 1 payment + 10 spending transactions = 11 transactions
    expect(transactions.length).toBe(11);
    expect(summary.transactionCount).toBe(11);
    expect(summary.bankId).toBe('ziraat');
    expect(summary.accountType).toBe('credit_card');
  });

  it.skipIf(!hasLocalSamples)('should match bank official spending total with 0.00 TL difference', async () => {
    const { summary } = await extractZiraatPdf(samplePdf);

    // Official printed Harcamalarınız: 1.624,49 TL
    expect(summary.totalSpending).toBe(1624.49);
    // Official printed Dönem Borcu: 1.624,49 TL
    expect(summary.periodDebt).toBe(1624.49);
    // Official printed Asgari Ödeme: 649,80 TL
    expect(summary.minPayment).toBe(649.8);
    // Official printed Ödemeler: 31.129,67 TL
    expect(summary.totalPayments).toBe(31129.67);
  });

  it.skipIf(!hasLocalSamples)('should extract correct statement dates', async () => {
    const { summary } = await extractZiraatPdf(samplePdf);

    expect(summary.statementDate).toBe('2026-11-05');
    expect(summary.dueDate).toBe('2026-11-16');
    expect(summary.nextStatementDate).toBe('2026-12-05');
    expect(summary.nextDueDate).toBe('2026-12-15');
  });

  it.skipIf(!hasLocalSamples)('should attribute spending to ek/sanal card 9469 without card note tag', async () => {
    const { summary, transactions } = await extractZiraatPdf(samplePdf);

    expect(summary.cardTotals!['9469']).toBe(1624.49);

    const zeplinTx = transactions.find((t) => t.rawDescription.includes('ZEPLIN'));
    expect(zeplinTx).toBeDefined();
    expect(zeplinTx?.cleanPayee).toBe('ZEPLIN ENERJİ');
    expect(zeplinTx?.cardNumber).toBe('9469');
    expect(zeplinTx?.notes).toBe('');
    expect(zeplinTx?.amount).toBeLessThan(0);
  });

  it.skipIf(!hasLocalSamples)('should attribute payment to primary card 1040 and mark as payment', async () => {
    const { transactions } = await extractZiraatPdf(samplePdf);

    const paymentTx = transactions.find((t) => t.isPayment);
    expect(paymentTx).toBeDefined();
    expect(paymentTx?.amount).toBe(31129.67);
    expect(paymentTx?.cardNumber).toBe('1040');
    expect(paymentTx?.cleanPayee).toBe('ÖDEMENİZ İÇİN TEŞEKKÜRLER');
  });

  it.skipIf(!hasLocalSamples)('should produce unique deterministic imported_id hashes', async () => {
    const { transactions } = await extractZiraatPdf(samplePdf);

    const ids = new Set(transactions.map((t) => t.importedId));
    expect(ids.size).toBe(11);

    for (const t of transactions) {
      expect(t.importedId).toMatch(/^zr-[a-f0-9]{16}$/);
    }
  });
});
