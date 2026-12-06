import { BankId } from './types.js';
import { PdfDocumentData } from './pdf-bytes-reader.js';

export interface AnonymizedWord {
  page: number;
  left: number;
  top: number;
  width: number;
  height: number;
  text: string;
}

export interface AnonymizedLayoutExport {
  schemaVersion: 1;
  generatedAt: string;
  detectedBankId: BankId | 'unknown';
  pageCount: number;
  words: AnonymizedWord[];
}

/**
 * Masks sensitive personal/financial tokens (IBANs, card numbers, amounts, dates, long IDs)
 * while preserving structural headers and bounding-box coordinates for adapter development.
 */
export function maskSensitiveToken(token: string): string {
  // 1. IBANs (TR + digits)
  if (/^TR\d{2}[A-Z0-9]{4,}$/i.test(token)) {
    return 'TRXX' + 'X'.repeat(Math.max(4, token.length - 4));
  }

  // 2. Masked or full card numbers (e.g. 5418, 439845******7433, 5309-####-####-1040)
  if (/^\d{4,6}[*#-]+\d{4}$/.test(token)) {
    return 'XXXX********XXXX';
  }

  // 3. Monetary amounts (e.g. 1.234,56 | -450,00 | +120.00 | TL.9.750,-)
  if (/^[+-]?(?:TL\.?)?\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2}|,-)$/i.test(token)) {
    return token.replace(/\d/g, '9');
  }

  // 4. Dates (DD.MM.YYYY or DD/MM/YYYY) -> keep format, mask digits
  if (/^\d{2}([./])\d{2}\1\d{4}$/.test(token)) {
    return token.replace(/\d/g, '0');
  }

  // 5. Long numeric IDs (account numbers, TCKN, dekont numbers >= 6 digits)
  if (/\d{6,}/.test(token)) {
    return token.replace(/\d/g, 'X');
  }

  // 6. Any remaining standalone 4-digit numbers
  if (/^\d{4}$/.test(token)) {
    return 'XXXX';
  }

  return token;
}

export function createAnonymizedLayout(
  doc: PdfDocumentData,
  detectedBankId: BankId = 'unknown'
): AnonymizedLayoutExport {
  const pages = new Set(doc.words.map((w) => w.page));

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    detectedBankId,
    pageCount: pages.size || 1,
    words: doc.words.map((w) => ({
      page: w.page,
      left: Math.round(w.left * 100) / 100,
      top: Math.round(w.top * 100) / 100,
      width: Math.round(w.width * 100) / 100,
      height: Math.round(w.height * 100) / 100,
      text: maskSensitiveToken(w.text),
    })),
  };
}
