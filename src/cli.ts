#!/usr/bin/env node
import * as path from 'path';
import * as fs from 'fs';
import { Command } from 'commander';
import { extractFromPdf } from './core/pdf-extractor.js';
import { normalizeStatement } from './core/normalizer.js';
import { exportToCsvFile } from './exporters/csv-exporter.js';
import { exportToOfxFile } from './exporters/ofx-exporter.js';
import { importToActual } from './importers/actual-api-importer.js';

const program = new Command();

program
  .name('ekstre2actual')
  .description('Turkish Bank Statement Importer & Converter for Actual Budget')
  .version('1.0.0')
  .argument('<pdfPath>', 'Path to the VakifBank statement PDF file')
  .option('-o, --output-dir <dir>', 'Directory to save output files (defaults to PDF directory)')
  .option('--format <format>', 'Export format: "both", "csv", or "ofx"', 'both')
  .option('--skip-payments', 'Skip "ÖDEMENİZ İÇİN TEŞEKKÜRLER" payment transaction', false)
  .option('--keep-refund-pairs', 'Do not eliminate matching same-statement expense and refund pairs', false)
  .option('--import', 'Directly import transactions into Actual Budget via API', false)
  .option('--dry-run', 'Preview the Actual Budget import without making changes', false)
  .option('--account-id <id>', 'Actual Budget Account ID (optional, auto-detected if omitted)')
  .action(async (pdfPathArg: string, options) => {
    try {
      const resolvedPdfPath = path.resolve(process.cwd(), pdfPathArg);
      if (!fs.existsSync(resolvedPdfPath)) {
        console.error(`\x1b[31mHata: PDF dosyası bulunamadı: ${resolvedPdfPath}\x1b[0m`);
        process.exit(1);
      }

      console.log(`\n📄 Ekstre okunuyor: \x1b[36m${path.basename(resolvedPdfPath)}\x1b[0m`);

      // 1. Extract raw data from PDF
      const { rows, summary: rawSummary } = extractFromPdf(resolvedPdfPath);

      // 2. Normalize and structure transactions
      const { summary, transactions, eliminatedPairs } = normalizeStatement(
        rows,
        rawSummary,
        { eliminateRefundPairs: !options.keepRefundPairs }
      );

      // 3. Print statement summary in console
      printSummary(summary, options.skipPayments, eliminatedPairs);

      // 4. Determine output paths
      const pdfDir = options.outputDir
        ? path.resolve(process.cwd(), options.outputDir)
        : path.dirname(resolvedPdfPath);

      if (!fs.existsSync(pdfDir)) {
        fs.mkdirSync(pdfDir, { recursive: true });
      }

      const baseName = path.basename(resolvedPdfPath, path.extname(resolvedPdfPath));
      const csvPath = path.join(pdfDir, `${baseName}.actual.csv`);
      const ofxPath = path.join(pdfDir, `${baseName}.actual.ofx`);

      // 5. Generate export files
      const format = options.format.toLowerCase();
      if (format === 'csv' || format === 'both') {
        exportToCsvFile(csvPath, transactions, { skipPayments: options.skipPayments });
        console.log(`✅ CSV dosyası oluşturuldu: \x1b[32m${csvPath}\x1b[0m`);
      }

      if (format === 'ofx' || format === 'both') {
        exportToOfxFile(ofxPath, transactions, summary, { skipPayments: options.skipPayments });
        console.log(`✅ OFX dosyası oluşturuldu: \x1b[32m${ofxPath}\x1b[0m`);
      }

      // 6. Direct import via Actual API if requested
      if (options.import || options.dryRun) {
        console.log('\n🔗 Actual Budget API bağlantısı kuruluyor...');
        const importRes = await importToActual(transactions, {
          accountId: options.accountId,
          dryRun: options.dryRun,
          skipPayments: options.skipPayments,
        });

        const prefix = options.dryRun ? '\x1b[33m[DRY RUN - ÖNİZLEME]\x1b[0m ' : '';
        console.log(`\n${prefix}\x1b[32mActual Budget İçe Aktarma Özeti:\x1b[0m`);
        console.log(`  ➕ Eklenen İşlem: ${importRes.added}`);
        console.log(`  🔄 Güncellenen İşlem: ${importRes.updated}`);
        if (importRes.errors && importRes.errors.length > 0) {
          console.log(`  ❌ Hatalar: ${importRes.errors.map((e) => e.message).join(', ')}`);
        }
      }

      console.log('\n✨ İşlem başarıyla tamamlandı.\n');
    } catch (err: unknown) {
      console.error(
        `\n\x1b[31mHata oluştu:\x1b[0m`,
        err instanceof Error ? err.message : String(err)
      );
      process.exit(1);
    }
  });

function printSummary(
  summary: ReturnType<typeof normalizeStatement>['summary'],
  skipPayments: boolean,
  eliminatedPairs?: ReturnType<typeof normalizeStatement>['eliminatedPairs']
): void {
  console.log('\n' + '─'.repeat(55));
  console.log(`📊 \x1b[1mEKSTRE ÖZETİ\x1b[0m`);
  console.log('─'.repeat(55));
  if (summary.statementDate) console.log(`  Hesap Kesim Tarihi : ${summary.statementDate}`);
  if (summary.dueDate) console.log(`  Son Ödeme Tarihi   : ${summary.dueDate}`);
  console.log(`  Dönem Borcu        : \x1b[33m${summary.periodDebt.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL\x1b[0m`);
  if (summary.minPayment) console.log(`  Asgari Ödeme       : ${summary.minPayment.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL`);
  console.log(`  Dönem İçi Harcama  : \x1b[32m${summary.totalSpending.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL\x1b[0m`);
  console.log(`  Ödemeler           : ${summary.totalPayments.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL ${skipPayments ? '\x1b[33m(aktarımdan hariç tutuldu)\x1b[0m' : ''}`);

  console.log(`\n  \x1b[1mKart Kırılımı:\x1b[0m`);
  for (const [card, tot] of Object.entries(summary.cardTotals)) {
    const label = card === '4775' ? 'Ana Kart (4775)' : `Ek/Sanal Kart (${card})`;
    console.log(`    • ${label.padEnd(24)}: ${tot.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL`);
  }
  console.log(`  Aktarılacak İşlem  : ${summary.transactionCount}`);
  if (eliminatedPairs && eliminatedPairs.length > 0) {
    console.log(`  İptal/İade Çiftleri: \x1b[35m${eliminatedPairs.length} çift (${eliminatedPairs.length * 2} işlem elendi)\x1b[0m`);
    for (const p of eliminatedPairs) {
      console.log(`    ↳ Elenen: ${p.credit.cleanPayee} (${p.credit.amount.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL)`);
    }
  }
  console.log('─'.repeat(55) + '\n');
}

program.parse();
