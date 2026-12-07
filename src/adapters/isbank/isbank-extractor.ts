import * as fs from 'fs';
import {
  InstallmentInfo,
  ParsedTransaction,
  ParseResult,
  PdfReadOptions,
  StatementSummary,
} from '../../core/types.js';
import { parseTurkishAmount } from '../../core/pdf-extractor.js';
import {
  calculateInstallmentDate,
  eliminateCancellingRefundPairs,
} from '../../core/normalizer.js';
import { sha256Hex } from '../../core/hash.js';
import { PdfDocumentData, PdfWord } from '../../core/pdf-bytes-reader.js';
import { readPdfDocument } from '../../core/pdf-reader.js';

export interface IsbankExtractOptions extends PdfReadOptions {
  eliminateRefundPairs?: boolean;
  primaryCards?: string[];
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Formats DD/MM/YYYY or DD.MM.YYYY into ISO YYYY-MM-DD.
 */
function formatIso(d?: string): string | undefined {
  if (!d) return undefined;
  const parts = d.trim().split(/[./]/);
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
  }
  return d;
}

/**
 * Parses İş Bankası monetary amounts (Turkish comma-decimal format, optional +/-/* prefix).
 */
export function parseIsbankAmount(raw: string): {
  value: number;
  sign: 'plus' | 'minus' | 'none';
} {
  const trimmed = raw.trim();
  const sign: 'plus' | 'minus' | 'none' = trimmed.startsWith('-')
    ? 'minus'
    : trimmed.startsWith('+')
    ? 'plus'
    : 'none';
  const clean = trimmed
    .replace(/^[+*-]+/, '')
    .replace(/TL$/i, '')
    .trim();
  const value = Math.abs(parseTurkishAmount(clean));
  return { value, sign };
}

/**
 * Parses İş Bankası installment column text like "2/6" or "02 / 06".
 */
export function parseIsbankInstallment(
  taksitText: string,
  monthlyAmount?: number
): {
  installmentText?: string;
  installmentInfo?: InstallmentInfo;
} {
  const trimmed = taksitText.replace(/\s+/g, ' ').trim();
  if (!trimmed) return {};

  const match = trimmed.match(/(\d+)\s*\/\s*(\d+)/);
  if (!match) return {};

  const current = parseInt(match[1], 10);
  const total = parseInt(match[2], 10);
  if (!current || !total || current > total) return {};

  const remaining = total - current;
  let installmentText: string;

  if (remaining === 1) {
    installmentText = `${current}. Taksit (Kalan: Son Taksit)`;
  } else if (remaining > 1 && monthlyAmount) {
    const formatted = monthlyAmount.toLocaleString('tr-TR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    installmentText = `${current}. Taksit (Kalan: ${remaining}x${formatted})`;
  } else if (remaining > 1) {
    installmentText = `${current}. Taksit (Kalan: ${remaining} Taksit)`;
  } else {
    installmentText = `${current}. Taksit`;
  }

  return {
    installmentText,
    installmentInfo: { current, total },
  };
}

/**
 * Classifies whether a negative (-) İş Bankası table row is a card bill payment vs discount/refund.
 */
export function isIsbankPaymentRow(rawDesc: string, isNegativeInPdf: boolean): boolean {
  if (!isNegativeInPdf) return false;
  const normalized = rawDesc
    .toLocaleLowerCase('tr-TR')
    .replace(/[ıiİI]/g, 'i')
    .replace(/[ğg]/g, 'g')
    .replace(/[üu]/g, 'u')
    .replace(/[şs]/g, 's')
    .replace(/[öo]/g, 'o')
    .replace(/[çc]/g, 'c');

  if (/\b(indirim|iade|iptal|kampanya|maxipuan|puan)\b/.test(normalized)) {
    return false;
  }

  return /\b(odeme|tahsilat|otomatik\s+odeme|bankamatik|hesaptan)\b|tesekkur\s+ederiz/.test(
    normalized
  );
}

/**
 * Cleans İş Bankası transaction descriptions and strips trailing city/country codes.
 */
export function cleanIsbankPayee(rawDesc: string, isPayment: boolean): string {
  if (isPayment) {
    return 'ÖDEMENİZ İÇİN TEŞEKKÜRLER';
  }

  return rawDesc
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s+(İSTANBUL|ISTANBUL|ANKARA|İZMİR|IZMIR|BURSA|ANTALYA)?\s*(TRTR|TUR|TR)$/i, '')
    .trim();
}

/**
 * Extracts summary metadata from İş Bankası statement text and enforces TL-only support.
 */
function extractIsbankSummary(layoutText: string): {
  primaryCard: string;
  statementDate?: string;
  dueDate?: string;
  nextStatementDate?: string;
  nextDueDate?: string;
  periodDebt?: number;
  minPayment?: number;
} {
  const hasForeignCurrencyDebt =
    /(?:Hesap\s+[ÖO]zeti\s+Borcu|TOPLAM)\s*:?\s*\*?[0-9.,+-]+\s*(USD|EUR)\b/i.test(layoutText) &&
    !/Hesap\s+[ÖO]zeti\s+Borcu\s*:?\s*\*?[0-9.,+-]+\s*TL\b/i.test(layoutText);

  if (hasForeignCurrencyDebt) {
    throw new Error(
      'İş Bankası döviz (USD/EUR) kredi kartı ekstreleri henüz desteklenmiyor; yalnızca TL ekstreler desteklenmektedir.'
    );
  }

  const cardMatch = layoutText.match(/Kart\s+Numaras[ıi]\s*:?\s*([0-9*\s]{10,25})/i);
  const primaryCard = cardMatch ? cardMatch[1].replace(/\s+/g, '').slice(-4) : '0000';

  const mKesim = layoutText.match(/Hesap\s+Kesim\s+Tarihi\s*:?\s*([0-9]{2}[./][0-9]{2}[./][0-9]{4})/i);
  const mSon = layoutText.match(
    /(?<!Sonraki\s+)Son\s+[ÖO]deme\s+Tarihi\s*:?\s*([0-9]{2}[./][0-9]{2}[./][0-9]{4})/i
  );
  const mNextKesim = layoutText.match(
    /Bir\s+Sonraki\s+Hesap\s+Kesim\s+Tarihi\s*:?\s*([0-9]{2}[./][0-9]{2}[./][0-9]{4})/i
  );
  const mNextSon = layoutText.match(
    /Bir\s+Sonraki\s+Son\s+[ÖO]deme\s+Tarihi\s*:?\s*([0-9]{2}[./][0-9]{2}[./][0-9]{4})/i
  );
  const mBorc = layoutText.match(/Hesap\s+[ÖO]zeti\s+Borcu\s*:?\s*\*?([0-9.,]+)\s*TL/i);
  const mAsgari = layoutText.match(
    /[ÖO]denmesi\s+Gereken\s+Asgari\s+Tutar\s*:?\s*\*?([0-9.,]+)\s*TL/i
  );

  return {
    primaryCard,
    statementDate: formatIso(mKesim?.[1]),
    dueDate: formatIso(mSon?.[1]),
    nextStatementDate: formatIso(mNextKesim?.[1]),
    nextDueDate: formatIso(mNextSon?.[1]),
    periodDebt: mBorc ? parseIsbankAmount(mBorc[1]).value : undefined,
    minPayment: mAsgari ? parseIsbankAmount(mAsgari[1]).value : undefined,
  };
}

/**
 * Extracts İş Bankası credit card transactions from a PDF file on disk.
 */
export async function extractIsbankPdf(
  filePath: string,
  options: IsbankExtractOptions = {}
): Promise<ParseResult> {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Dosya bulunamadı: ${filePath}`);
  }

  const doc = await readPdfDocument(filePath, options);
  return extractIsbankFromPdfData(doc, options);
}

/**
 * Extracts İş Bankası credit card transactions from pre-parsed PDF data (Node + Browser compatible).
 */
export function extractIsbankFromPdfData(
  doc: PdfDocumentData,
  options: IsbankExtractOptions = {}
): ParseResult {
  const {
    primaryCard,
    statementDate,
    dueDate,
    nextStatementDate,
    nextDueDate,
    periodDebt,
    minPayment,
  } = extractIsbankSummary(doc.layoutText);

  const primarySet = new Set<string>(options.primaryCards || []);
  primarySet.add(primaryCard);

  const pageLines = groupWordsByLine(doc.words);

  let currentCard = primaryCard;
  let openingCredit = 0;
  let openingDebt = 0;
  let totalSpending = 0;
  let totalPayments = 0;
  const cardTotals: Record<string, number> = {};
  const transactions: ParsedTransaction[] = [];
  const occurrenceTracker = new Map<string, number>();

  for (const lineWords of pageLines) {
    const lineText = lineWords.map((w) => w.text).join(' ');

    // 1. Virtual / supplementary card section header
    const cardHeaderMatch = lineText.match(
      /(?:SANAL\s+KART|EK\s+KART|KART)\s+NO\s*:\s*([0-9*\s]{10,25})/i
    );
    if (cardHeaderMatch) {
      currentCard = cardHeaderMatch[1].replace(/\s+/g, '').slice(-4);
      continue;
    }

    // 2. Previous statement balance row (captured for reconciliation, excluded from transactions)
    if (/B[İI]R\s+[ÖO]NCEK[İI]\s+HESAP\s+[ÖO]ZET[İI]\s+BAK[İI]YEN[İI]Z/i.test(lineText)) {
      const prevAmtWords = lineWords.filter(
        (w) => w.left >= 360 && w.left < 450 && /[0-9]/.test(w.text)
      );
      if (prevAmtWords.length > 0) {
        const { value, sign } = parseIsbankAmount(prevAmtWords[prevAmtWords.length - 1].text);
        if (sign === 'plus') {
          openingCredit += value;
        } else {
          openingDebt += value;
        }
      }
      continue;
    }

    // 3. Skip summary/footer lines
    if (
      /^(?:TOPLAM|AYLIK\s+TAKSİTLİ\s+BORÇ|KALAN\s+TAKSİTLİ\s+BORÇ)/i.test(lineText.trim())
    ) {
      continue;
    }

    // 4. Transaction date anchor in İŞLEM TARİHİ column (40 <= left < 100)
    const dateWord = lineWords.find(
      (w) => w.left >= 40 && w.left < 100 && /^\d{2}[./]\d{2}[./]\d{4}$/.test(w.text)
    );
    if (!dateWord) continue;

    // 5. TUTAR column (360 <= left < 450), strictly excluding MAXIPUAN (left >= 520)
    const amountWords = lineWords.filter(
      (w) => w.left >= 360 && w.left < 450 && /[0-9]/.test(w.text)
    );
    if (amountWords.length === 0) continue;

    const rawAmountStr = amountWords[amountWords.length - 1].text;
    const { value: absAmount, sign } = parseIsbankAmount(rawAmountStr);
    if (absAmount === 0) continue;

    // 6. Description column (100 <= left < 360)
    const descWords = lineWords.filter((w) => w.left >= 100 && w.left < 360);
    const rawDescription = descWords.map((w) => w.text).join(' ').trim();
    if (!rawDescription) continue;

    // 7. Installment column (445 <= left < 520)
    const taksitWords = lineWords.filter((w) => w.left >= 445 && w.left < 520);
    const taksitText = taksitWords.map((w) => w.text).join(' ').trim();
    const { installmentText, installmentInfo } = parseIsbankInstallment(taksitText, absAmount);

    const isNegativeInPdf = sign === 'minus';
    const isPayment = isIsbankPaymentRow(rawDescription, isNegativeInPdf);
    const amount = isNegativeInPdf ? absAmount : -absAmount;
    const cleanPayee = cleanIsbankPayee(rawDescription, isPayment);

    if (isPayment) {
      totalPayments += absAmount;
    } else if (isNegativeInPdf) {
      totalSpending -= absAmount;
      cardTotals[currentCard] = (cardTotals[currentCard] || 0) - absAmount;
    } else {
      totalSpending += absAmount;
      cardTotals[currentCard] = (cardTotals[currentCard] || 0) + absAmount;
    }

    const rawIsoDate = formatIso(dateWord.text)!;
    const isoDate = installmentInfo?.current
      ? calculateInstallmentDate(rawIsoDate, installmentInfo.current, statementDate)
      : rawIsoDate;

    const noteParts: string[] = [];
    if (installmentText) {
      noteParts.push(installmentText);
      if (isoDate !== rawIsoDate) {
        noteParts.push(`[İlk İşlem: ${dateWord.text.replace(/\//g, '.')}]`);
      }
    }
    if (currentCard !== '0000' && !primarySet.has(currentCard)) {
      noteParts.push(`[Kart: ...${currentCard}]`);
    }
    const notes = noteParts.join(' | ');

    const occKey = `${isoDate}:${amount}:${currentCard}:${rawDescription}`;
    const occIndex = (occurrenceTracker.get(occKey) || 0) + 1;
    occurrenceTracker.set(occKey, occIndex);

    const hash = sha256Hex(`ib:${occKey}:${occIndex}`).slice(0, 16);
    const importedId = `ib-${hash}`;

    transactions.push({
      date: isoDate,
      rawDescription,
      cleanPayee,
      amount,
      installmentInfo,
      cardNumber: currentCard,
      notes,
      importedId,
      isPayment,
      transactionType: isPayment ? 'transfer' : isNegativeInPdf ? 'income' : 'expense',
    });
  }

  let finalTransactions = transactions;
  let eliminatedPairs: Array<{ debit: ParsedTransaction; credit: ParsedTransaction }> | undefined;

  if (options.eliminateRefundPairs !== false) {
    const pairResult = eliminateCancellingRefundPairs(transactions);
    finalTransactions = pairResult.filtered;
    eliminatedPairs = pairResult.eliminatedPairs;
  }

  const roundedCardTotals: Record<string, number> = {};
  for (const [c, val] of Object.entries(cardTotals)) {
    roundedCardTotals[c] = round2(val);
  }

  const roundedTotalSpending = round2(totalSpending);
  const roundedTotalPayments = round2(totalPayments);
  const officialSpending =
    periodDebt !== undefined
      ? round2(periodDebt + roundedTotalPayments + openingCredit - openingDebt)
      : undefined;
  const openingBalance =
    openingCredit > 0 || openingDebt > 0 ? round2(openingCredit - openingDebt) : undefined;

  const summary: StatementSummary = {
    bankId: 'isbank',
    accountType: 'credit_card',
    accountNumber: primaryCard,
    periodDebt,
    minPayment,
    openingBalance,
    statementDate,
    dueDate,
    nextStatementDate,
    nextDueDate,
    cardTotals: roundedCardTotals,
    officialSpending,
    totalSpending: roundedTotalSpending,
    totalPayments: roundedTotalPayments,
    transactionCount: finalTransactions.length,
  };

  return { summary, transactions: finalTransactions, eliminatedPairs };
}

function groupWordsByLine(words: PdfWord[]): PdfWord[][] {
  const sorted = [...words].sort((a, b) => a.page - b.page || a.top - b.top || a.left - b.left);
  const lines: PdfWord[][] = [];

  for (const w of sorted) {
    const last = lines[lines.length - 1];
    if (!last || last[0].page !== w.page || Math.abs(w.top - last[0].top) > 3.5) {
      lines.push([w]);
    } else {
      last.push(w);
    }
  }

  for (const line of lines) {
    line.sort((a, b) => a.left - b.left);
  }
  return lines;
}
