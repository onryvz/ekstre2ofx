import {
  BankId,
  Ekstre2OfxConfig,
  DetectedDocument,
  ParseResult,
  StatementConsistency,
} from './types.js';
import { PdfDocumentData, readPdfBytes } from './pdf-bytes-reader.js';
import { detectPdfFromText } from './detector.js';
import { extractFromPdfData } from './pdf-extractor.js';
import { normalizeStatement } from './normalizer.js';
import { extractVakifCheckingFromPdfData } from '../adapters/vakifbank-checking/checking-extractor.js';
import { extractZiraatFromPdfData } from '../adapters/ziraat/ziraat-extractor.js';
import { extractTebFromPdfData } from '../adapters/teb/teb-extractor.js';
import { extractOnFromPdfData } from '../adapters/on-dijital/on-extractor.js';
import { extractMoneyPayFromPdfData } from '../adapters/moneypay/moneypay-extractor.js';
import { extractKuveytFromPdfData } from '../adapters/kuveyt/kuveyt-extractor.js';
import { extractGarantiFromPdfData } from '../adapters/garanti/garanti-extractor.js';
import { extractIsbankFromPdfData } from '../adapters/isbank/isbank-extractor.js';
import { generateBaseFilename } from './filename-generator.js';
import { generateOfx } from '../exporters/ofx-exporter.js';
import { generateCsv } from '../exporters/csv-exporter.js';
import { AnonymizedLayoutExport, createAnonymizedLayout } from './anonymizer.js';
import { auditStatementConsistency } from './reconciliation.js';

export interface BrowserProcessOptions {
  skipPayments?: boolean;
  keepRefundPairs?: boolean;
  config?: Ekstre2OfxConfig;
}

export interface BrowserProcessSuccess {
  ok: true;
  fileName: string;
  detected: DetectedDocument;
  parseResult: ParseResult;
  consistency: StatementConsistency;
  baseName: string;
  ofxContent: string;
  csvContent: string;
  anonymizedLayout?: AnonymizedLayoutExport;
}

export interface BrowserProcessError {
  ok: false;
  fileName: string;
  failureType: 'unknown_bank' | 'known_bank_parse_failed' | 'empty_transactions' | 'invalid_file';
  detected?: DetectedDocument;
  message: string;
  anonymizedLayout?: AnonymizedLayoutExport;
}

export type BrowserProcessResult = BrowserProcessSuccess | BrowserProcessError;

/**
 * Processes an uploaded PDF byte buffer completely in-memory (Browser & Node compatible).
 */
export async function processStatementBytes(
  bytes: Uint8Array,
  fileName: string,
  options: BrowserProcessOptions = {}
): Promise<BrowserProcessResult> {
  if (!fileName.toLowerCase().endsWith('.pdf')) {
    return {
      ok: false,
      fileName,
      failureType: 'invalid_file',
      message: 'Web arayüzünde şu an yalnızca PDF ekstre dosyaları desteklenmektedir.',
    };
  }

  let doc: PdfDocumentData;
  try {
    doc = await readPdfBytes(bytes);
  } catch (err: unknown) {
    return {
      ok: false,
      fileName,
      failureType: 'invalid_file',
      message: `PDF dosyası okunamadı: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const detected = detectPdfFromText(doc.firstPageLayoutText || doc.layoutText);

  if (detected.bankId === 'unknown') {
    return {
      ok: false,
      fileName,
      failureType: 'unknown_bank',
      detected,
      message:
        'Bu ekstredeki banka formatı henüz tanımlanamadı. Aşağıdan kişisel verilerden arındırılmış şablon dosyasını indirip geliştiriciyle paylaşabilirsiniz.',
      anonymizedLayout: createAnonymizedLayout(doc, 'unknown'),
    };
  }

  try {
    let parseResult: ParseResult;
    const cfg = options.config || {};

    if (detected.bankId === 'vakifbank' && detected.accountType === 'checking') {
      parseResult = extractVakifCheckingFromPdfData(doc, { payeeRules: cfg.payeeRules });
    } else if (detected.bankId === 'vakifbank' && detected.accountType === 'credit_card') {
      const { rows, summary: rawSummary } = extractFromPdfData(doc);
      if (!rawSummary.accountNumber && detected.identifier) {
        rawSummary.accountNumber = detected.identifier;
      }
      parseResult = normalizeStatement(rows, rawSummary, {
        eliminateRefundPairs: !options.keepRefundPairs,
        primaryCards: cfg.primaryCards,
      });
    } else if (detected.bankId === 'ziraat' && detected.accountType === 'credit_card') {
      parseResult = extractZiraatFromPdfData(doc);
    } else if (detected.bankId === 'teb' && detected.accountType === 'credit_card') {
      parseResult = extractTebFromPdfData(doc);
    } else if (detected.bankId === 'on_dijital' && detected.accountType === 'credit_card') {
      parseResult = extractOnFromPdfData(doc, {
        eliminateRefundPairs: !options.keepRefundPairs,
      });
    } else if (detected.bankId === 'moneypay' && detected.accountType === 'checking') {
      parseResult = extractMoneyPayFromPdfData(doc);
    } else if (detected.bankId === 'kuveyt' && detected.accountType === 'credit_card') {
      parseResult = extractKuveytFromPdfData(doc);
    } else if (detected.bankId === 'garanti' && detected.accountType === 'credit_card') {
      parseResult = extractGarantiFromPdfData(doc);
    } else if (detected.bankId === 'isbank' && detected.accountType === 'credit_card') {
      parseResult = extractIsbankFromPdfData(doc, {
        eliminateRefundPairs: !options.keepRefundPairs,
        primaryCards: cfg.primaryCards,
      });
    } else {
      return {
        ok: false,
        fileName,
        failureType: 'known_bank_parse_failed',
        detected,
        message: `'${detected.bankId}' (${detected.accountType}) formatı henüz tam desteklenmiyor.`,
        anonymizedLayout: createAnonymizedLayout(doc, detected.bankId),
      };
    }

    const consistency = auditStatementConsistency(parseResult);
    if (consistency.status === 'empty') {
      return {
        ok: false,
        fileName,
        failureType: 'empty_transactions',
        detected,
        message:
          consistency.note ||
          'Bu ekstre tanımlandı ancak hiç işlem satırı çıkarılamadı. Banka formatı değişmiş olabilir.',
        anonymizedLayout: createAnonymizedLayout(doc, detected.bankId),
      };
    }

    const { summary, transactions } = parseResult;
    const baseName = generateBaseFilename({
      bankId: summary.bankId || detected.bankId,
      accountType: summary.accountType || detected.accountType,
      identifier: summary.accountNumber || detected.identifier,
      statementDate: summary.statementDate || detected.statementDate,
      transactions,
    });

    const ofxContent = generateOfx(transactions, summary, {
      skipPayments: options.skipPayments,
    });
    const csvContent = generateCsv(transactions, {
      skipPayments: options.skipPayments,
    });

    return {
      ok: true,
      fileName,
      detected,
      parseResult,
      consistency,
      baseName,
      ofxContent,
      csvContent,
      anonymizedLayout:
        consistency.status === 'mismatch'
          ? createAnonymizedLayout(doc, detected.bankId)
          : undefined,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      fileName,
      failureType: 'known_bank_parse_failed',
      detected,
      message: `${detected.accountName || detected.bankId} ekstresi ayrıştırılırken hata oluştu: ${
        err instanceof Error ? err.message : String(err)
      }`,
      anonymizedLayout: createAnonymizedLayout(doc, detected.bankId),
    };
  }
}

/**
 * Generates an anonymized layout snapshot on demand from raw PDF bytes.
 */
export async function createAnonymizedLayoutFromBytes(
  bytes: Uint8Array,
  detectedBankId: BankId = 'unknown'
): Promise<AnonymizedLayoutExport> {
  const doc = await readPdfBytes(bytes);
  return createAnonymizedLayout(doc, detectedBankId);
}
