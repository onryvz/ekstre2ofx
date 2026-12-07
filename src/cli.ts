#!/usr/bin/env node
import * as path from 'path';
import * as fs from 'fs';
import { execFile } from 'child_process';
import { Command } from 'commander';
import { startUiServer } from './server/ui-server.js';
import { detectDocument } from './core/detector.js';
import { extractFromPdf } from './core/pdf-extractor.js';
import { normalizeStatement } from './core/normalizer.js';
import { extractVakifCheckingPdf } from './adapters/vakifbank-checking/checking-extractor.js';
import { extractZiraatPdf } from './adapters/ziraat/ziraat-extractor.js';
import { extractTebPdf } from './adapters/teb/teb-extractor.js';
import { extractOnPdf } from './adapters/on-dijital/on-extractor.js';
import { extractMoneyPayPdf } from './adapters/moneypay/moneypay-extractor.js';
import { extractKuveytPdf } from './adapters/kuveyt/kuveyt-extractor.js';
import { extractGarantiPdf } from './adapters/garanti/garanti-extractor.js';
import { extractIsbankPdf } from './adapters/isbank/isbank-extractor.js';
import { exportToCsvFile } from './exporters/csv-exporter.js';
import { exportToOfxFile } from './exporters/ofx-exporter.js';
import { importToActual } from './importers/actual-api-importer.js';
import { generateBaseFilename } from './core/filename-generator.js';
import { loadConfig } from './core/config.js';
import { ParseResult, PdfEngineMode, PdfReadOptions, StatementSummary } from './core/types.js';

const program = new Command();

program
  .name('ekstre2ofx')
  .description('Turkish Bank Statement PDF/XLSX to OFX 1.02 & CSV Converter')
  .version('1.1.0')
  .argument('<filePath>', 'Path to the statement PDF/Excel file')
  .option('-o, --output-dir <dir>', 'Directory to save output files (defaults to input file directory)')
  .option('--format <format>', 'Export format: "both", "csv", or "ofx"', 'both')
  .option('--config <path>', 'Path to optional .ekstre2ofx.json config file')
  .option('--pdf-engine <engine>', 'PDF engine: "auto", "pdfjs", or "pdftotext"', 'auto')
  .option('--legacy-pdftotext', 'Use legacy pdftotext binary instead of pure-JS pdfjs-dist', false)
  .option('--skip-payments', 'Skip payment/transfer transactions', false)
  .option('--keep-refund-pairs', 'Do not eliminate matching same-statement expense and refund pairs', false)
  .option('--import', 'Directly import transactions via optional API plugin', false)
  .option('--dry-run', 'Preview the API import without making changes', false)
  .option('--account-id <id>', 'Target API Account ID (optional)')
  .option('--legacy-name', 'Use original file basename with .actual suffix', false)
  .action(async (filePathArg: string, options) => {
    try {
      const resolvedPath = path.resolve(process.cwd(), filePathArg);
      if (!fs.existsSync(resolvedPath)) {
        console.error(`\x1b[31mHata: Dosya bulunamadı: ${resolvedPath}\x1b[0m`);
        process.exit(1);
      }

      const config = loadConfig(options.config);
      const engine: PdfEngineMode = options.legacyPdftotext
        ? 'pdftotext'
        : (options.pdfEngine as PdfEngineMode) || 'auto';
      const pdfOptions: PdfReadOptions = { engine };

      console.log(`\n📄 Belge inceleniyor: \x1b[36m${path.basename(resolvedPath)}\x1b[0m`);

      // 1. Detect bank and document type
      const detected = await detectDocument(resolvedPath, pdfOptions);
      console.log(
        `🔍 Algılandı: \x1b[32m${detected.accountName || detected.bankId}\x1b[0m (${
          detected.accountType === 'checking' ? 'Vadesiz Hesap' : 'Kredi Kartı'
        })`
      );

      let parseResult: ParseResult;

      // 2. Route to appropriate extractor
      if (detected.bankId === 'vakifbank' && detected.accountType === 'checking') {
        parseResult = await extractVakifCheckingPdf(resolvedPath, {
          ...pdfOptions,
          payeeRules: config.payeeRules,
        });
        printCheckingSummary(parseResult.summary, options.skipPayments);
      } else if (detected.bankId === 'vakifbank' && detected.accountType === 'credit_card') {
        const { rows, summary: rawSummary } = await extractFromPdf(resolvedPath, pdfOptions);
        if (!rawSummary.accountNumber && detected.identifier) {
          rawSummary.accountNumber = detected.identifier;
        }
        const normalized = normalizeStatement(rows, rawSummary, {
          eliminateRefundPairs: !options.keepRefundPairs,
          primaryCards: config.primaryCards,
        });
        parseResult = normalized;
        printCreditCardSummary(
          parseResult.summary,
          options.skipPayments,
          normalized.eliminatedPairs
        );
      } else if (detected.bankId === 'ziraat' && detected.accountType === 'credit_card') {
        parseResult = await extractZiraatPdf(resolvedPath, pdfOptions);
        printCreditCardSummary(parseResult.summary, options.skipPayments);
      } else if (detected.bankId === 'teb' && detected.accountType === 'credit_card') {
        parseResult = await extractTebPdf(resolvedPath, pdfOptions);
        printCreditCardSummary(parseResult.summary, options.skipPayments);
      } else if (detected.bankId === 'on_dijital' && detected.accountType === 'credit_card') {
        parseResult = await extractOnPdf(resolvedPath, {
          ...pdfOptions,
          eliminateRefundPairs: !options.keepRefundPairs,
        });
        printCreditCardSummary(parseResult.summary, options.skipPayments);
      } else if (detected.bankId === 'moneypay' && detected.accountType === 'checking') {
        parseResult = await extractMoneyPayPdf(resolvedPath, pdfOptions);
        printCheckingSummary(parseResult.summary, options.skipPayments);
      } else if (detected.bankId === 'kuveyt' && detected.accountType === 'credit_card') {
        parseResult = await extractKuveytPdf(resolvedPath, pdfOptions);
        printCreditCardSummary(parseResult.summary, options.skipPayments);
      } else if (detected.bankId === 'garanti' && detected.accountType === 'credit_card') {
        parseResult = await extractGarantiPdf(resolvedPath, pdfOptions);
        printCreditCardSummary(parseResult.summary, options.skipPayments);
      } else if (detected.bankId === 'isbank' && detected.accountType === 'credit_card') {
        parseResult = await extractIsbankPdf(resolvedPath, {
          ...pdfOptions,
          eliminateRefundPairs: !options.keepRefundPairs,
          primaryCards: config.primaryCards,
        });
        printCreditCardSummary(
          parseResult.summary,
          options.skipPayments,
          parseResult.eliminatedPairs
        );
      } else {
        throw new Error(
          `'${detected.bankId}' (${detected.accountType}) henüz desteklenmiyor. Geliştirme aşamasında.`
        );
      }

      const { summary, transactions } = parseResult;

      // 3. Determine output paths
      const outDir = options.outputDir
        ? path.resolve(process.cwd(), options.outputDir)
        : path.dirname(resolvedPath);

      if (!fs.existsSync(outDir)) {
        fs.mkdirSync(outDir, { recursive: true });
      }

      const baseName = options.legacyName
        ? `${path.basename(resolvedPath, path.extname(resolvedPath))}.actual`
        : generateBaseFilename({
            bankId: summary.bankId || detected.bankId,
            accountType: summary.accountType || detected.accountType,
            identifier: summary.accountNumber || detected.identifier,
            statementDate: summary.statementDate || detected.statementDate,
            transactions,
          });

      const csvPath = path.join(outDir, `${baseName}.csv`);
      const ofxPath = path.join(outDir, `${baseName}.ofx`);

      // 4. Generate export files
      const format = options.format.toLowerCase();
      if (format === 'csv' || format === 'both') {
        exportToCsvFile(csvPath, transactions, { skipPayments: options.skipPayments });
        console.log(`✅ CSV dosyası oluşturuldu: \x1b[32m${csvPath}\x1b[0m`);
      }

      if (format === 'ofx' || format === 'both') {
        exportToOfxFile(ofxPath, transactions, summary, { skipPayments: options.skipPayments });
        console.log(`✅ OFX dosyası oluşturuldu: \x1b[32m${ofxPath}\x1b[0m`);
      }

      // 5. Direct import via Actual API if requested
      if (options.import || options.dryRun) {
        console.log('\n🔗 Actual Budget API bağlantısı kuruluyor...');
        const importRes = await importToActual(transactions, {
          accountId: options.accountId || config.defaultAccountId,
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

function printCreditCardSummary(
  summary: StatementSummary,
  skipPayments: boolean,
  eliminatedPairs?: ParseResult['eliminatedPairs']
): void {
  console.log('\n' + '─'.repeat(55));
  console.log(`📊 \x1b[1mKREDİ KARTI EKSTRE ÖZETİ\x1b[0m`);
  console.log('─'.repeat(55));
  if (summary.statementDate) console.log(`  Hesap Kesim Tarihi : ${summary.statementDate}`);
  if (summary.dueDate) console.log(`  Son Ödeme Tarihi   : ${summary.dueDate}`);
  if (summary.periodDebt !== undefined) {
    console.log(
      `  Dönem Borcu        : \x1b[33m${summary.periodDebt.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL\x1b[0m`
    );
  }
  if (summary.minPayment) {
    console.log(
      `  Asgari Ödeme       : ${summary.minPayment.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL`
    );
  }
  if (summary.totalSpending !== undefined) {
    console.log(
      `  Dönem İçi Harcama  : \x1b[32m${summary.totalSpending.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL\x1b[0m`
    );
  }
  if (summary.totalPayments !== undefined) {
    console.log(
      `  Ödemeler           : ${summary.totalPayments.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL ${
        skipPayments ? '\x1b[33m(aktarımdan hariç tutuldu)\x1b[0m' : ''
      }`
    );
  }

  if (summary.cardTotals && Object.keys(summary.cardTotals).length > 0) {
    console.log(`\n  \x1b[1mKart Kırılımı:\x1b[0m`);
    for (const [card, tot] of Object.entries(summary.cardTotals)) {
      const label =
        summary.accountNumber && card === summary.accountNumber
          ? `Ana Kart (${card})`
          : `Kart (${card})`;
      console.log(
        `    • ${label.padEnd(24)}: ${tot.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL`
      );
    }
  }
  console.log(`  Aktarılacak İşlem  : ${summary.transactionCount}`);
  if (eliminatedPairs && eliminatedPairs.length > 0) {
    console.log(
      `  İptal/İade Çiftleri: \x1b[35m${eliminatedPairs.length} çift (${
        eliminatedPairs.length * 2
      } işlem elendi)\x1b[0m`
    );
    for (const p of eliminatedPairs) {
      console.log(
        `    ↳ Elenen: ${p.credit.cleanPayee} (${p.credit.amount.toLocaleString('tr-TR', {
          minimumFractionDigits: 2,
        })} TL)`
      );
    }
  }
  console.log('─'.repeat(55) + '\n');
}

function printCheckingSummary(summary: StatementSummary, skipPayments: boolean): void {
  console.log('\n' + '─'.repeat(55));
  console.log(`📊 \x1b[1mVADESİZ HESAP HAREKETLERİ ÖZETİ\x1b[0m`);
  console.log('─'.repeat(55));
  if (summary.accountNumber) console.log(`  Hesap No           : ${summary.accountNumber}`);
  if (summary.statementDate) console.log(`  Dönem Bitiş Tarihi : ${summary.statementDate}`);
  if (summary.openingBalance !== undefined) {
    console.log(
      `  Açılış Bakiyesi    : ${summary.openingBalance.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL`
    );
  }
  if (summary.totalInflow !== undefined) {
    console.log(
      `  Toplam Giriş (Gelir): \x1b[32m+${summary.totalInflow.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL\x1b[0m`
    );
  }
  if (summary.totalOutflow !== undefined) {
    console.log(
      `  Toplam Çıkış (Gider): \x1b[31m-${summary.totalOutflow.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL\x1b[0m`
    );
  }
  if (summary.closingBalance !== undefined) {
    console.log(
      `  Kapanış Bakiyesi   : \x1b[33m${summary.closingBalance.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL\x1b[0m`
    );
  }
  console.log(`  Aktarılacak İşlem  : ${summary.transactionCount}`);
  console.log('─'.repeat(55) + '\n');
}

program
  .command('ui')
  .description('Start local Web UI in your browser')
  .option('-p, --port <port>', 'Port to listen on', '4173')
  .option('--no-open', 'Do not automatically open browser')
  .action(async (uiOpts) => {
    try {
      const port = parseInt(uiOpts.port, 10) || 4173;
      const handle = await startUiServer({ port });
      console.log(`\n🌐 ekstre2ofx Web Arayüzü çalışıyor: ${handle.url}`);
      console.log('   Kapatmak için Ctrl+C tuşlarına basın.\n');

      if (uiOpts.open) {
        const opener =
          process.platform === 'darwin'
            ? 'open'
            : process.platform === 'win32'
            ? 'cmd'
            : 'xdg-open';
        const args = process.platform === 'win32' ? ['/c', 'start', '', handle.url] : [handle.url];
        execFile(opener, args, () => {});
      }

      const shutdown = async () => {
        await handle.close();
        process.exit(0);
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    } catch (err: unknown) {
      console.error(`\x1b[31mWeb UI başlatılamadı:\x1b[0m`, err instanceof Error ? err.message : String(err));
      process.exit(1);
    }
  });

program.parse();
