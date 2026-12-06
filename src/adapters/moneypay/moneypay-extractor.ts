import * as fs from 'fs';
import * as crypto from 'crypto';
import { execFileSync } from 'child_process';
import {
  ParsedTransaction,
  ParseResult,
  StatementSummary,
} from '../../core/types.js';
import { parseTurkishAmount } from '../../core/pdf-extractor.js';

interface TsvWord {
  page: number;
  top: number;
  left: number;
  width: number;
  height: number;
  text: string;
}

/**
 * Cleans MoneyPay transaction descriptions into concise Actual Budget payees.
 */
export function cleanMoneyPayPayee(rawDesc: string): string {
  let cleaned = rawDesc.replace(/\s+/g, ' ').trim();
  cleaned = cleaned.replace(/\s+Harcamas[ıi]$/i, '').trim();
  cleaned = cleaned.replace(/\s+Harcama$/i, '').trim();
  return cleaned || rawDesc.trim();
}

/**
 * Generates a deterministic importedId for MoneyPay transactions.
 * Uses the unique Dekont Numarası when present, or a SHA-256 fallback.
 */
function buildImportedId(
  dekontNo: string,
  isoDate: string,
  amount: number,
  rawDesc: string,
  occurrence: number
): string {
  if (dekontNo && dekontNo !== '-') {
    return `mp-${dekontNo}`;
  }
  const payload = `${isoDate}:${amount.toFixed(2)}:${rawDesc}:${occurrence}`;
  const hash = crypto.createHash('sha256').update(payload).digest('hex').slice(0, 16);
  return `mp-${hash}`;
}

/**
 * Extracts and structures transactions from a MoneyPay Hesap Dökümü PDF.
 */
export function extractMoneyPayPdf(filePath: string): ParseResult {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Dosya bulunamadı: ${filePath}`);
  }

  const tsvOutput = execFileSync('pdftotext', ['-tsv', filePath, '-'], {
    encoding: 'utf-8',
  });

  const words: TsvWord[] = [];
  for (const line of tsvOutput.split('\n')) {
    const parts = line.split('\t');
    if (parts.length >= 12 && parts[0] === '5') {
      const text = parts[11].trim();
      if (!text) continue;
      words.push({
        page: parseInt(parts[1], 10),
        top: parseFloat(parts[7]),
        left: parseFloat(parts[6]),
        width: parseFloat(parts[8]),
        height: parseFloat(parts[9]),
        text,
      });
    }
  }

  // 1. Extract metadata from Page 1 layout
  const layoutHeader = execFileSync(
    'pdftotext',
    ['-l', '1', '-layout', filePath, '-'],
    { encoding: 'utf-8' }
  );

  const accNoMatch = layoutHeader.match(/Hesap\s+No\s*:\s*([0-9]+)/i);
  const accountNumber = accNoMatch ? accNoMatch[1].trim() : 'MoneyPay';

  const balanceMatch = layoutHeader.match(/Toplam\s+Bakiye\s*:\s*([0-9.,]+)\s*TL/i);
  const closingBalance = balanceMatch ? parseTurkishAmount(balanceMatch[1]) : 0;

  const periodMatch = layoutHeader.match(/Dönem\s*:\s*([0-9.]+)\s*-\s*([0-9.]+)/i);
  const startDate = periodMatch ? periodMatch[1].trim() : undefined;
  const endDate = periodMatch ? periodMatch[2].trim() : undefined;

  // 2. Find table header "Tarih" top position per page so we only parse table rows
  const headerTopByPage = new Map<number, number>();
  for (const w of words) {
    if (w.left < 80 && w.text === 'Tarih' && !headerTopByPage.has(w.page)) {
      headerTopByPage.set(w.page, w.top);
    }
  }

  // 3. Identify transaction date anchors (left ~42pt, DD.MM.YYYY)
  const txDateWords = words.filter((w) => {
    const headerTop = headerTopByPage.get(w.page) ?? (w.page === 1 ? 365 : 90);
    return (
      w.left >= 35 &&
      w.left < 80 &&
      w.top > headerTop + 10 &&
      /^[0-9]{2}\.[0-9]{2}\.[0-9]{4}$/.test(w.text)
    );
  });

  const transactions: ParsedTransaction[] = [];
  const occurrenceCounter = new Map<string, number>();
  let totalInflow = 0;
  let totalOutflow = 0;

  for (let i = 0; i < txDateWords.length; i++) {
    const cur = txDateWords[i];
    const prev = i > 0 && txDateWords[i - 1].page === cur.page ? txDateWords[i - 1] : undefined;
    const next =
      i + 1 < txDateWords.length && txDateWords[i + 1].page === cur.page
        ? txDateWords[i + 1]
        : undefined;

    const headerTop = headerTopByPage.get(cur.page) ?? (cur.page === 1 ? 365 : 90);
    const minTop = prev
      ? Math.max(cur.top - 15, (prev.top + cur.top) / 2)
      : Math.max(headerTop + 12, cur.top - 15);
    const maxTop = next
      ? Math.min(cur.top + 15, (cur.top + next.top) / 2)
      : cur.top + 15;

    const rowWords = words.filter(
      (w) => w.page === cur.page && w.top >= minTop && w.top < maxTop
    );

    // Columns:
    // - İşlem Açıklaması: 120 <= left < 260 (can wrap above/below date top)
    // - Tür:              260 <= left < 340
    // - Tutar:            340 <= left < 430
    // - Dekont Numarası:  left >= 430
    const descWords = rowWords
      .filter((w) => w.left >= 120 && w.left < 260)
      .sort((a, b) => (Math.abs(a.top - b.top) < 3 ? a.left - b.left : a.top - b.top));

    const typeWords = rowWords
      .filter((w) => w.left >= 260 && w.left < 340 && Math.abs(w.top - cur.top) < 6)
      .sort((a, b) => a.left - b.left);

    const amountWords = rowWords
      .filter(
        (w) =>
          w.left >= 340 &&
          w.left < 430 &&
          Math.abs(w.top - cur.top) < 6 &&
          /[0-9]/.test(w.text)
      )
      .sort((a, b) => a.left - b.left);

    const dekontWords = rowWords
      .filter((w) => w.left >= 430 && Math.abs(w.top - cur.top) < 6)
      .sort((a, b) => a.left - b.left);

    const rawDescription = descWords.map((w) => w.text).join(' ').trim();
    const txTypeText = typeWords.map((w) => w.text).join(' ').trim();
    const amountRaw = amountWords.map((w) => w.text).join('').trim();
    const dekontNo = dekontWords.map((w) => w.text).join('').trim();

    if (!amountRaw) continue;

    const amount = parseTurkishAmount(amountRaw);
    const [day, month, year] = cur.text.split('.');
    const isoDate = `${year}-${month}-${day}`;

    if (amount > 0) {
      totalInflow += amount;
    } else {
      totalOutflow += Math.abs(amount);
    }

    const occKey = `${isoDate}:${amount.toFixed(2)}:${rawDescription}`;
    const occ = (occurrenceCounter.get(occKey) || 0) + 1;
    occurrenceCounter.set(occKey, occ);

    const cleanPayee = cleanMoneyPayPayee(rawDescription);
    const referenceNo = dekontNo && dekontNo !== '-' ? dekontNo : undefined;
    const importedId = buildImportedId(dekontNo, isoDate, amount, rawDescription, occ);
    const notes = txTypeText && txTypeText !== 'HARCAMA' && txTypeText !== 'YÜKLEME'
      ? `[Tür: ${txTypeText}]`
      : '';

    transactions.push({
      date: isoDate,
      rawDescription,
      cleanPayee,
      amount,
      cardNumber: accountNumber,
      notes,
      importedId,
      isPayment: false,
      transactionType: amount > 0 ? 'income' : 'expense',
      referenceNo,
    });
  }

  const roundedInflow = Math.round(totalInflow * 100) / 100;
  const roundedOutflow = Math.round(totalOutflow * 100) / 100;
  const openingBalance =
    Math.round((closingBalance - (roundedInflow - roundedOutflow)) * 100) / 100;

  const summary: StatementSummary = {
    accountType: 'checking',
    bankId: 'moneypay',
    accountNumber,
    openingBalance,
    closingBalance,
    totalInflow: roundedInflow,
    totalOutflow: roundedOutflow,
    statementDate: startDate && endDate ? `${startDate} - ${endDate}` : endDate,
    cardTotals: {},
    totalSpending: roundedOutflow,
    totalPayments: 0,
    periodDebt: 0,
    minPayment: 0,
    transactionCount: transactions.length,
  };

  return { summary, transactions };
}
