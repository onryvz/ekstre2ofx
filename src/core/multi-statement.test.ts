import { describe, it, expect } from 'vitest';
import * as path from 'path';
import * as fs from 'fs';
import { execFileSync } from 'child_process';
import { extractFromPdf, parseTurkishAmount } from './pdf-extractor.js';
import { normalizeStatement } from './normalizer.js';

const dir = path.resolve(__dirname, '../../ekstre örnekleri');
const files = fs.existsSync(dir)
  ? fs
      .readdirSync(dir)
      .filter((f) => f.startsWith('VakifBankKrediKartiHesapOzeti') && f.endsWith('.pdf'))
      .sort()
  : [];

describe.skipIf(files.length === 0)('Multi-Statement VakifBank Credit Card Verification', () => {

  it('should find VakifBank credit card statement PDFs in examples directory', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const file of files) {
    describe(`Verification: ${file}`, () => {
      const fullPath = path.join(dir, file);

      // Extract official summary numbers printed on statement via pdftotext
      const rawText = execFileSync('pdftotext', ['-layout', fullPath, '-'], {
        encoding: 'utf-8',
      });

      const mDii = rawText.match(/Dönem Içi Islemler\s+([0-9.,]+)/);
      const mOde = rawText.match(/Ödemeler\s+\+?([0-9.,]+)/);
      const mBor = rawText.match(/Dönem Borcunuz\s+:\s*([0-9.,]+)/);

      const expectedSpending = mDii ? parseTurkishAmount(mDii[1]) : null;
      const expectedPayments = mOde ? parseTurkishAmount(mOde[1]) : null;
      const expectedPeriodDebt = mBor ? parseTurkishAmount(mBor[1]) : null;

      it('should parse without throwing', async () => {
        const { rows, summary: rawSummary } = await extractFromPdf(fullPath);
        const { summary, transactions } = normalizeStatement(rows, rawSummary);

        expect(transactions.length).toBeGreaterThan(0);
        expect(summary.totalSpending).toBeGreaterThan(0);

        // Verify Dönem Borcunuz
        if (expectedPeriodDebt !== null) {
          expect(summary.periodDebt).toBe(expectedPeriodDebt);
        }

        // Verify Dönem İçi İşlemler (Calculated spending must match to 0.01 TL)
        if (expectedSpending !== null) {
          expect(summary.totalSpending).toBeCloseTo(expectedSpending, 2);
        }

        // Verify Ödemeler (Calculated payments must match to 0.01 TL)
        if (expectedPayments !== null) {
          expect(summary.totalPayments).toBeCloseTo(expectedPayments, 2);
        }

        // Verify that every transaction has an importedId, cleanPayee, and valid date
        for (const tx of transactions) {
          expect(tx.importedId).toMatch(/^vb-[a-f0-9]{16}$/);
          expect(tx.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
          expect(tx.cleanPayee.trim().length).toBeGreaterThan(0);
          expect(typeof tx.amount).toBe('number');
          expect(isNaN(tx.amount)).toBe(false);
        }
      });
    });
  }
});
