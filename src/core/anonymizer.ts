import { BankId } from './types.js';
import { PdfDocumentData, PdfWord } from './pdf-bytes-reader.js';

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
 * Masks sensitive personal/financial tokens (emails, phones, IBANs, card numbers, amounts, dates, IDs)
 * while preserving structural headers and bounding-box coordinates for adapter development.
 */
export function maskSensitiveToken(token: string): string {
  // 1. Email addresses
  if (/^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(token)) {
    return '***@***.***';
  }

  // 2. Turkish mobile/landline phone tokens (compact or hyphenated)
  if (/^(?:\+?90|0)?5\d{9}$/.test(token) || /^\(?0?5\d{2}\)?[-.]\d{3}[-.]\d{2}[-.]\d{2}$/.test(token)) {
    return '05XX-XXX-XX-XX';
  }

  // 3. IBANs (TR + digits)
  if (/^TR\d{2}[A-Z0-9]{4,}$/i.test(token)) {
    return 'TRXX' + 'X'.repeat(Math.max(4, token.length - 4));
  }

  // 4. Masked or full card numbers (e.g. 5418, 439845******7433, 5309-####-####-1040)
  if (/^\d{4,6}[*#-]+\d{4}$/.test(token)) {
    return 'XXXX********XXXX';
  }

  // 5. Monetary amounts (e.g. 1.234,56 | -450,00 | +120.00 | TL.9.750,-)
  if (/^[+-]?(?:TL\.?)?\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2}|,-)$/i.test(token)) {
    return token.replace(/\d/g, '9');
  }

  // 6. Dates (DD.MM.YYYY or DD/MM/YYYY) -> keep format, mask digits
  if (/^\d{2}([./])\d{2}\1\d{4}$/.test(token)) {
    return token.replace(/\d/g, '0');
  }

  // 7. Long numeric IDs (account numbers, TCKN, dekont numbers >= 6 digits)
  if (/\d{6,}/.test(token)) {
    return token.replace(/\d/g, 'X');
  }

  // 8. Any remaining standalone 4-digit numbers
  if (/^\d{4}$/.test(token)) {
    return 'XXXX';
  }

  return token;
}

function groupWordsIntoLines(words: PdfWord[]): PdfWord[][] {
  const sorted = [...words].sort((a, b) => a.page - b.page || a.top - b.top || a.left - b.left);
  const lines: PdfWord[][] = [];

  for (const w of sorted) {
    const lastLine = lines[lines.length - 1];
    if (lastLine && lastLine[0].page === w.page && Math.abs(lastLine[0].top - w.top) <= 3) {
      lastLine.push(w);
    } else {
      lines.push([w]);
    }
  }

  for (const line of lines) {
    line.sort((a, b) => a.left - b.left);
  }
  return lines;
}

function maskLineWords(line: PdfWord[]): string[] {
  const masked = line.map((w) => maskSensitiveToken(w.text));
  const rawJoined = line.map((w) => w.text).join(' ');
  const lower = rawJoined.toLocaleLowerCase('tr-TR');

  // Mask spaced Turkish phone patterns: 0532 123 45 67
  for (let i = 0; i <= line.length - 4; i++) {
    if (
      /^0?5\d{2}$/.test(line[i].text) &&
      /^\d{3}$/.test(line[i + 1].text) &&
      /^\d{2}$/.test(line[i + 2].text) &&
      /^\d{2}$/.test(line[i + 3].text)
    ) {
      masked[i] = '05XX';
      masked[i + 1] = 'XXX';
      masked[i + 2] = 'XX';
      masked[i + 3] = 'XX';
    }
  }

  // Mask customer name after greeting / label keywords within the same horizontal column block
  const greetingIdx = line.findIndex((w) =>
    /^(sayın|sn\.?)$/i.test(w.text.toLocaleLowerCase('tr-TR'))
  );
  if (greetingIdx !== -1) {
    for (let i = greetingIdx + 1; i < masked.length; i++) {
      const gap = line[i].left - (line[i - 1].left + line[i - 1].width);
      if (gap > 45 || /^(hesap|kart|müşteri|son|bir|toplam|dönem|asgari)\b/i.test(line[i].text)) {
        break;
      }
      if (!/^[:,.-]$/.test(line[i].text)) {
        masked[i] = 'AD_SOYAD';
      }
    }
    return masked;
  }

  const labelMatch = lower.match(/\b(kart sahibi|hesap sahibi|müşteri adı|ad soyad)\b/);
  if (labelMatch) {
    const colonIdx = line.findIndex((w) => w.text.includes(':'));
    const startIdx = colonIdx !== -1 ? colonIdx + 1 : 2;
    for (let i = startIdx; i < masked.length; i++) {
      masked[i] = 'AD_SOYAD';
    }
    return masked;
  }

  // Mask personal address lines (exclude bank headquarters / merchant legal suffixes)
  const looksLikePersonalAddress =
    /\b(mah\.?|mahallesi|apt\.?|daire|sok\.?|sokağı)\b/i.test(lower) &&
    !/\b(a\.ş\.|ltd\.|ticaret|bankası|genel müdürlük|www\.)\b/i.test(lower);
  if (looksLikePersonalAddress) {
    for (let i = 0; i < masked.length; i++) {
      if (!/^(adres|teslimat):?$/i.test(line[i].text)) {
        masked[i] = 'ADRES_BILGISI';
      }
    }
  }

  return masked;
}

export function createAnonymizedLayout(
  doc: PdfDocumentData,
  detectedBankId: BankId = 'unknown'
): AnonymizedLayoutExport {
  const pages = new Set(doc.words.map((w) => w.page));
  const lines = groupWordsIntoLines(doc.words);
  const anonymizedWords: AnonymizedWord[] = [];

  for (const line of lines) {
    const maskedTexts = maskLineWords(line);
    for (let i = 0; i < line.length; i++) {
      const w = line[i];
      anonymizedWords.push({
        page: w.page,
        left: Math.round(w.left * 100) / 100,
        top: Math.round(w.top * 100) / 100,
        width: Math.round(w.width * 100) / 100,
        height: Math.round(w.height * 100) / 100,
        text: maskedTexts[i],
      });
    }
  }

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    detectedBankId,
    pageCount: pages.size || 1,
    words: anonymizedWords,
  };
}
