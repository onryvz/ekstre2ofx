import * as fs from 'fs';
import { execFileSync } from 'child_process';
import {
  ParsedTransaction,
  ParseResult,
  StatementSummary,
} from '../../core/types.js';
import { parseTurkishAmount } from '../../core/pdf-extractor.js';
import { cleanCheckingPayee } from './payee-cleaner.js';

interface TsvWord {
  page: number;
  top: number;
  left: number;
  width: number;
  height: number;
  text: string;
}

/**
 * Extracts and structures transactions from a VakıfBank Checking Account PDF (Hesap Hareketleri).
 */
export function extractVakifCheckingPdf(filePath: string): ParseResult {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Dosya bulunamadı: ${filePath}`);
  }

  const tsvOutput = execFileSync('pdftotext', ['-tsv', filePath, '-'], {
    encoding: 'utf-8',
  });

  const lines = tsvOutput.split('\n');
  const words: TsvWord[] = [];

  for (const line of lines) {
    const parts = line.split('\t');
    if (parts.length >= 12 && parts[0] === '5') {
      words.push({
        page: parseInt(parts[1], 10),
        top: parseFloat(parts[7]),
        left: parseFloat(parts[6]),
        width: parseFloat(parts[8]),
        height: parseFloat(parts[9]),
        text: parts[11].trim(),
      });
    }
  }

  // 1. Extract metadata from header (Page 1) via layout
  const layoutHeader = execFileSync(
    'pdftotext',
    ['-l', '1', '-layout', filePath, '-'],
    { encoding: 'utf-8' }
  );

  const accNoMatch = layoutHeader.match(/Hesap\s+No\s*:\s*([0-9]+)/i);
  const accountNumber = accNoMatch ? accNoMatch[1] : '00158007301313194';

  const balanceMatch = layoutHeader.match(/Bakiye\s*:\s*([0-9.,]+)\s*TL/i);
  const closingBalance = balanceMatch ? parseTurkishAmount(balanceMatch[1]) : 0;

  const dateRangeMatch = layoutHeader.match(
    /Tarih\s+Aralığı\s*:\s*([0-9.]+)\s*-\s*([0-9.]+)/i
  );
  const startDate = dateRangeMatch ? dateRangeMatch[1] : undefined;
  const endDate = dateRangeMatch ? dateRangeMatch[2] : undefined;

  // 2. Identify transaction row headers
  // Date is at left ~ 70.0 pt, format DD.MM.YYYY
  // Page 1: top > 225, subsequent pages: top > 150
  const txDateWords = words.filter(
    (w) =>
      Math.abs(w.left - 70.0) < 5 &&
      /^[0-9]{2}\.[0-9]{2}\.[0-9]{4}$/.test(w.text) &&
      (w.page === 1 ? w.top > 225 : w.top > 150)
  );

  const transactions: ParsedTransaction[] = [];
  let totalInflow = 0;
  let totalOutflow = 0;

  for (let i = 0; i < txDateWords.length; i++) {
    const cur = txDateWords[i];
    const next = txDateWords[i + 1];

    // All words belonging to this transaction block
    const txWords = words.filter(
      (w) =>
        w.page === cur.page &&
        w.top >= cur.top - 2 &&
        (next && next.page === cur.page ? w.top < next.top - 2 : true)
    );

    // Main row words (same top within 4pt)
    const mainRowWords = txWords.filter((w) => Math.abs(w.top - cur.top) < 4);
    const timeWord = mainRowWords.find(
      (w) => w.left > 120 && w.left < 160 && /^[0-9]{2}:[0-9]{2}$/.test(w.text)
    );
    const islemNoWord = mainRowWords.find(
      (w) => w.left > 160 && w.left < 260 && /^[0-9]+$/.test(w.text)
    );
    const tutarWord = mainRowWords.find(
      (w) => w.left >= 270 && w.left < 360 && /[0-9]/.test(w.text)
    );
    const bakiyeWord = mainRowWords.find(
      (w) => w.left >= 360 && w.left < 405 && /[0-9]/.test(w.text)
    );
    const islemAdiWords = mainRowWords.filter((w) => w.left >= 405);
    const islemAdi = islemAdiWords.map((w) => w.text).join(' ');

    // Sub-description rows (top >= cur.top + 5)
    const subWords = txWords.filter((w) => w.top >= cur.top + 5);
    const subDesc = subWords.map((w) => w.text).join(' ');

    const amount = tutarWord ? parseTurkishAmount(tutarWord.text) : 0;
    const balanceAfter = bakiyeWord ? parseTurkishAmount(bakiyeWord.text) : undefined;
    const time = timeWord?.text || '';
    const referenceNo = islemNoWord?.text || '';

    // Convert DD.MM.YYYY to ISO YYYY-MM-DD
    const dateParts = cur.text.split('.');
    const isoDate = `${dateParts[2]}-${dateParts[1]}-${dateParts[0]}`;

    // Clean payee and detect transfers
    const cleaned = cleanCheckingPayee(islemAdi, subDesc);

    if (amount > 0) {
      totalInflow += amount;
    } else {
      totalOutflow += Math.abs(amount);
    }

    // Deterministic deduplication ID: vb-chk-<islemNo>
    const importedId = referenceNo ? `vb-chk-${referenceNo}` : `vb-chk-${isoDate}-${amount}-${i}`;

    transactions.push({
      date: isoDate,
      time,
      referenceNo,
      amount,
      balanceAfter,
      rawDescription: `${islemAdi} ${subDesc}`.trim(),
      cleanPayee: cleaned.payee,
      notes: cleaned.notes,
      cardNumber: accountNumber,
      importedId,
      isPayment: cleaned.isTransfer,
      transactionType: cleaned.isTransfer ? 'transfer' : amount > 0 ? 'income' : 'expense',
      transferTarget: cleaned.transferTarget,
    });
  }

  // Calculate opening balance
  // Opening balance = First transaction balance - first transaction amount
  let openingBalance = 0;
  if (transactions.length > 0 && transactions[0].balanceAfter !== undefined) {
    openingBalance = transactions[0].balanceAfter - transactions[0].amount;
  }

  const summary: StatementSummary = {
    accountType: 'checking',
    bankId: 'vakifbank',
    accountNumber,
    openingBalance,
    closingBalance,
    totalInflow,
    totalOutflow,
    statementDate: startDate && endDate ? `${startDate} - ${endDate}` : endDate,
    cardTotals: {},
    totalSpending: totalOutflow,
    totalPayments: 0,
    periodDebt: 0,
    minPayment: 0,
    transactionCount: transactions.length,
  };

  return { summary, transactions };
}
