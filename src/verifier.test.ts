import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { auditCsvFile, auditOfxFile, extractBankOfficialTotals, verifyStatement } from './verifier.js';
import { detectDocument } from './core/detector.js';
import { extractFromPdf } from './core/pdf-extractor.js';
import { normalizeStatement } from './core/normalizer.js';
import { generateBaseFilename } from './core/filename-generator.js';
import { exportToCsvFile } from './exporters/csv-exporter.js';
import { exportToOfxFile } from './exporters/ofx-exporter.js';

const sourcePdf = path.resolve(__dirname, '../ekstre örnekleri/02-Recycle.pdf');
const hasLocalSample = fs.existsSync(sourcePdf);

describe.skipIf(!hasLocalSample)('verifier module (local sample)', () => {
  let tmpDir: string;
  let tempPdf: string;
  let tempCsv: string;
  let tempOfx: string;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ekstre2ofx-verify-'));
    tempPdf = path.join(tmpDir, '02-Recycle.pdf');
    fs.copyFileSync(sourcePdf, tempPdf);

    const detected = await detectDocument(tempPdf);
    const { rows, summary: rawSummary } = await extractFromPdf(tempPdf);
    if (!rawSummary.accountNumber && detected.identifier) {
      rawSummary.accountNumber = detected.identifier;
    }
    const normalized = normalizeStatement(rows, rawSummary);
    const baseName = generateBaseFilename({
      bankId: detected.bankId,
      accountType: detected.accountType,
      identifier: detected.identifier,
      statementDate: normalized.summary.statementDate || detected.statementDate,
      transactions: normalized.transactions,
    });

    tempCsv = path.join(tmpDir, `${baseName}.csv`);
    tempOfx = path.join(tmpDir, `${baseName}.ofx`);
    exportToCsvFile(tempCsv, normalized.transactions);
    exportToOfxFile(tempOfx, normalized.transactions, normalized.summary);
  });

  afterAll(() => {
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('extracts official totals from PDF', async () => {
    const bank = await extractBankOfficialTotals(tempPdf);
    expect(bank.officialSpending).toBe(2179.56);
    expect(bank.officialPayments).toBe(2396.25);
    expect(bank.officialDebt).toBe(2179.56);
  });

  it('audits generated CSV and OFX consistently', () => {
    const csvAudit = auditCsvFile(tempCsv);
    const ofxAudit = auditOfxFile(tempOfx);
    expect(csvAudit.spending).toBe(2179.56);
    expect(csvAudit.payments).toBe(2396.25);
    expect(ofxAudit.spending).toBe(csvAudit.spending);
    expect(ofxAudit.txCount).toBe(csvAudit.txCount);
  });

  it('returns success true when PDF, CSV, and OFX match perfectly', async () => {
    const result = await verifyStatement(tempPdf);
    expect(result.success).toBe(true);
    for (const r of result.rows) {
      expect(r.status).toContain('✅');
    }
  });
});
