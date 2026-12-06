import * as fs from 'fs';
import * as path from 'path';
import { parseTurkishAmount } from './core/pdf-extractor.js';
import { readPdfDocument } from './core/pdf-reader.js';
import { detectDocument } from './core/detector.js';
import { generateBaseFilename } from './core/filename-generator.js';

interface ComparisonRow {
  metric: string;
  pdfValue: string;
  fileValue: string;
  diff: string;
  status: string;
}

/**
 * Parses generated CSV file directly from disk and aggregates financial totals.
 */
export function auditCsvFile(csvPath: string): {
  spending: number;
  payments: number;
  cardTotals: Record<string, number>;
  txCount: number;
} {
  const content = fs.readFileSync(csvPath, 'utf-8').replace(/^\uFEFF/, '');
  const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length <= 1) {
    return { spending: 0, payments: 0, cardTotals: {}, txCount: 0 };
  }

  // Header is lines[0]: Date,Payee,Notes,Amount
  const txLines = lines.slice(1);
  let spending = 0;
  let payments = 0;
  const cardTotals: Record<string, number> = {};

  for (const line of txLines) {
    // Basic CSV row parsing handling quotes
    const cols = parseCsvLine(line);
    const payee = cols[1] || '';
    const notes = cols[2] || '';
    const amount = parseFloat(cols[3] || '0');

    // Extract card number from notes: [Kart: ...2300]
    const cardMatch = notes.match(/\[Kart:\s*\.{3}(\d{4})\]/);
    const card = cardMatch ? cardMatch[1] : '0000';

    if (payee.includes('ÖDEMENİZ İÇİN TEŞEKKÜRLER')) {
      payments += Math.abs(amount);
    } else if (amount < 0) {
      spending += Math.abs(amount);
      cardTotals[card] = (cardTotals[card] || 0) + Math.abs(amount);
    } else {
      // Positive amount that is not payment (refund or discount)
      spending -= Math.abs(amount);
      cardTotals[card] = (cardTotals[card] || 0) - Math.abs(amount);
    }
  }

  const roundedCardTotals: Record<string, number> = {};
  for (const [c, val] of Object.entries(cardTotals)) {
    roundedCardTotals[c] = Math.round(val * 100) / 100;
  }

  return {
    spending: Math.round(spending * 100) / 100,
    payments: Math.round(payments * 100) / 100,
    cardTotals: roundedCardTotals,
    txCount: txLines.length,
  };
}

/**
 * Parses generated OFX file directly from disk and counts transactions.
 */
export function auditOfxFile(ofxPath: string): {
  spending: number;
  payments: number;
  txCount: number;
} {
  const content = fs.readFileSync(ofxPath, 'utf-8');
  const stmtTrnMatches = content.match(/<STMTTRN>[\s\S]*?<\/STMTTRN>/g) || [];

  let spending = 0;
  let payments = 0;

  for (const block of stmtTrnMatches) {
    const amtMatch = block.match(/<TRNAMT>([+-]?[0-9.]+)<\/TRNAMT>/);
    const nameMatch = block.match(/<NAME>([\s\S]*?)<\/NAME>/);
    const amount = amtMatch ? parseFloat(amtMatch[1]) : 0;
    const name = nameMatch ? nameMatch[1] : '';

    if (name.includes('ÖDEMENİZ İÇİN TEŞEKKÜRLER')) {
      payments += Math.abs(amount);
    } else if (amount < 0) {
      spending += Math.abs(amount);
    } else {
      spending -= Math.abs(amount);
    }
  }

  return {
    spending: Math.round(spending * 100) / 100,
    payments: Math.round(payments * 100) / 100,
    txCount: stmtTrnMatches.length,
  };
}

/**
 * Extracts bank official statement numbers from PDF text.
 */
export async function extractBankOfficialTotals(pdfPath: string): Promise<{
  officialSpending: number;
  officialPayments: number;
  officialDebt: number;
  cardTotals: Record<string, number>;
}> {
  const doc = await readPdfDocument(pdfPath);
  const rawText = doc.layoutText;

  const mDii = rawText.match(/Dönem Içi Islemler\s+([0-9.,]+)/);
  const mOde = rawText.match(/Ödemeler\s+\+?([0-9.,]+)/);
  const mBor = rawText.match(/Dönem Borcunuz\s+:\s*([0-9.,]+)/);

  const officialSpending = mDii ? parseTurkishAmount(mDii[1]) : 0;
  const officialPayments = mOde ? parseTurkishAmount(mOde[1]) : 0;
  const officialDebt = mBor ? parseTurkishAmount(mBor[1]) : 0;

  // Extract printed card totals, e.g. "4938***2300 Toplam Harcama Tutarı 11.767,50"
  const cardTotals: Record<string, number> = {};
  const cardTotalRegex = /(\d{4}\*{3,8}(\d{4}))\s+Toplam Harcama Tutarı\s+([0-9.,]+)/g;
  let match: RegExpExecArray | null;
  while ((match = cardTotalRegex.exec(rawText)) !== null) {
    const cardLast4 = match[2];
    const total = parseTurkishAmount(match[3]);
    cardTotals[cardLast4] = total;
  }

  return { officialSpending, officialPayments, officialDebt, cardTotals };
}

/**
 * Helper to parse a single CSV line with quoted fields.
 */
function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
}

/**
 * Verifies a single PDF against its generated CSV and OFX files.
 */
export async function verifyStatement(pdfPath: string): Promise<{
  success: boolean;
  rows: ComparisonRow[];
}> {
  const bank = await extractBankOfficialTotals(pdfPath);
  const dir = path.dirname(pdfPath);
  const detected = await detectDocument(pdfPath);
  const smartBase = generateBaseFilename({
    bankId: detected.bankId,
    accountType: detected.accountType,
    identifier: detected.identifier,
    statementDate: detected.statementDate,
  });

  let csvPath = path.join(dir, `${smartBase}.csv`);
  let ofxPath = path.join(dir, `${smartBase}.ofx`);

  if (!fs.existsSync(csvPath)) {
    const baseName = path.basename(pdfPath, path.extname(pdfPath));
    const legacyCsv = path.join(dir, `${baseName}.actual.csv`);
    const legacyOfx = path.join(dir, `${baseName}.actual.ofx`);
    if (fs.existsSync(legacyCsv)) {
      csvPath = legacyCsv;
      ofxPath = legacyOfx;
    }
  }

  if (!fs.existsSync(csvPath)) {
    throw new Error(`CSV dosyası bulunamadı: ${csvPath}. Lütfen önce 'npm start -- "${pdfPath}"' çalıştırın.`);
  }

  const csvAudit = auditCsvFile(csvPath);
  const ofxAudit = fs.existsSync(ofxPath) ? auditOfxFile(ofxPath) : null;

  const rows: ComparisonRow[] = [];
  let allMatched = true;

  // Helper to format currency
  const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' TL';

  // 1. Spending comparison
  const spendDiff = Math.abs(bank.officialSpending - csvAudit.spending);
  const spendOk = spendDiff < 0.01;
  if (!spendOk) allMatched = false;
  rows.push({
    metric: 'Dönem İçi Harcama',
    pdfValue: fmt(bank.officialSpending),
    fileValue: fmt(csvAudit.spending),
    diff: fmt(spendDiff),
    status: spendOk ? '✅ Eşit' : '❌ Farklı',
  });

  // 2. Payments comparison
  const payDiff = Math.abs(bank.officialPayments - csvAudit.payments);
  const payOk = payDiff < 0.01;
  if (!payOk) allMatched = false;
  rows.push({
    metric: 'Borç Ödemeleri',
    pdfValue: fmt(bank.officialPayments),
    fileValue: fmt(csvAudit.payments),
    diff: fmt(payDiff),
    status: payOk ? '✅ Eşit' : '❌ Farklı',
  });

  // 3. Card breakdown comparison
  for (const [card, expectedTotal] of Object.entries(bank.cardTotals)) {
    const csvTotal = csvAudit.cardTotals[card] || 0;
    const diff = Math.abs(expectedTotal - csvTotal);
    const ok = diff < 0.01;
    if (!ok) allMatched = false;
    rows.push({
      metric: `Ek/Sanal Kart (${card})`,
      pdfValue: fmt(expectedTotal),
      fileValue: fmt(csvTotal),
      diff: fmt(diff),
      status: ok ? '✅ Eşit' : '❌ Farklı',
    });
  }

  // 4. OFX consistency check
  if (ofxAudit) {
    const ofxOk = Math.abs(ofxAudit.spending - csvAudit.spending) < 0.01 && ofxAudit.txCount === csvAudit.txCount;
    if (!ofxOk) allMatched = false;
    rows.push({
      metric: 'OFX vs CSV Tutarlılığı',
      pdfValue: `${csvAudit.txCount} işlem`,
      fileValue: `${ofxAudit.txCount} işlem`,
      diff: '0 adet',
      status: ofxOk ? '✅ Tam Uyum' : '❌ Uyumsuz',
    });
  }

  return { success: allMatched, rows };
}

// CLI runner when executed directly
if (process.argv[1] && process.argv[1].endsWith('verifier.ts')) {
  const target = process.argv[2] || './ekstre örnekleri';
  const targetPath = path.resolve(process.cwd(), target);

  let pdfFiles: string[] = [];
  if (fs.existsSync(targetPath)) {
    if (fs.statSync(targetPath).isDirectory()) {
      pdfFiles = fs
        .readdirSync(targetPath)
        .filter((f) => f.startsWith('VakifBankKrediKartiHesapOzeti') && f.endsWith('.pdf'))
        .map((f) => path.join(targetPath, f))
        .sort();
    } else {
      pdfFiles = [targetPath];
    }
  }

  if (pdfFiles.length === 0) {
    console.error('Doğrulanacak PDF bulunamadı.');
    process.exit(1);
  }

  console.log(`\n🔎 \x1b[1mEKSTRE VE DOSYA TUTARLILIK DENETİMİ (AUDIT VERIFIER)\x1b[0m`);
  console.log(`Toplam ${pdfFiles.length} ekstre denetleniyor...\n`);

  let totalFailed = 0;

  (async () => {
    for (const pdf of pdfFiles) {
      const fileName = path.basename(pdf);
      try {
        const { success, rows } = await verifyStatement(pdf);
        if (!success) totalFailed++;

        console.log(`📄 \x1b[36m${fileName}\x1b[0m`);
        console.log('┌' + '─'.repeat(24) + '┬' + '─'.repeat(16) + '┬' + '─'.repeat(16) + '┬' + '─'.repeat(12) + '┬' + '─'.repeat(10) + '┐');
        console.log(`│ ${'Metrik'.padEnd(22)} │ ${'PDF (Banka)'.padEnd(14)} │ ${'Oluşan Dosya'.padEnd(14)} │ ${'Fark'.padEnd(10)} │ ${'Durum'.padEnd(8)} │`);
        console.log('├' + '─'.repeat(24) + '┼' + '─'.repeat(16) + '┼' + '─'.repeat(16) + '┼' + '─'.repeat(12) + '┼' + '─'.repeat(10) + '┤');

        for (const r of rows) {
          console.log(
            `│ ${r.metric.padEnd(22)} │ ${r.pdfValue.padStart(14)} │ ${r.fileValue.padStart(14)} │ ${r.diff.padStart(10)} │ ${r.status.padEnd(8)} │`
          );
        }
        console.log('└' + '─'.repeat(24) + '┴' + '─'.repeat(16) + '┴' + '─'.repeat(16) + '┴' + '─'.repeat(12) + '┴' + '─'.repeat(10) + '┘\n');
      } catch (err: unknown) {
        totalFailed++;
        console.error(`❌ ${fileName}: ${err instanceof Error ? err.message : String(err)}\n`);
      }
    }

    if (totalFailed === 0) {
      console.log(`\x1b[32m🎉 TEBRİKLER: Tüm dosyalar PDF ekstreleri ile kuruşu kuruşuna %100 tutarlı!\x1b[0m\n`);
    } else {
      console.error(`\x1b[31m⚠️ DİKKAT: ${totalFailed} ekstrede uyuşmazlık veya eksik dosya tespit edildi.\x1b[0m\n`);
      process.exit(1);
    }
  })();
}
