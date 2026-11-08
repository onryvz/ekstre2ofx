import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import { StatementSummary, ParsedTransaction, ParseResult } from '../../core/types.js';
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
 * Parses TEB / CEPTETEB monetary amounts:
 * Examples:
 *   - "TL.867,51"     -> 867.51
 *   - "-TL.10.617,52" -> 10617.52
 *   - "TL.9.750,-"    -> 9750.00
 *   - "TL.0,-"        -> 0.00
 */
export function parseTebAmount(raw: string): { value: number; isNegativeInPdf: boolean } {
  let clean = raw.trim();
  const isNegativeInPdf = clean.startsWith('-') || clean.includes('-TL');
  clean = clean.replace(/^-/, '').replace(/TL\.?/gi, '').trim();
  clean = clean.replace(/,-$/, ',00');
  const val = parseTurkishAmount(clean);
  return { value: Math.abs(val), isNegativeInPdf };
}

/**
 * Formats a DD/MM/YYYY date to ISO YYYY-MM-DD.
 */
function formatIso(d: string): string {
  const parts = d.split('/');
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
  }
  return d;
}

/**
 * Cleans the transaction description and extracts installment and initial transaction date metadata.
 */
export function cleanTebPayeeAndInstallment(
  rawDesc: string,
  statementYear: number,
  monthlyTutar?: number
): {
  cleanPayee: string;
  installmentText?: string;
  initialDate?: string;
  installmentInfo?: { current: number; total: number };
} {
  let desc = rawDesc.trim();

  // 1. Extract initial purchase date prefix if present (e.g. "18/08 " or "03/07 ")
  let initialDate: string | undefined;
  const datePrefixMatch = desc.match(/^(\d{2})\/(\d{2})\s+/);
  if (datePrefixMatch) {
    const day = datePrefixMatch[1];
    const month = datePrefixMatch[2];
    initialDate = `${day}.${month}.${statementYear}`;
    desc = desc.substring(datePrefixMatch[0].length).trim();
  }

  // 2. Extract installment clause:
  // e.g. "(TL.2.602,54 tutarındaki 3 taksitli işleminizin 2. taksidi)"
  let installmentText: string | undefined;
  let installmentInfo: { current: number; total: number } | undefined;

  const instMatch = desc.match(
    /\(?(?:TL\.?[0-9.,-]+)?\s*tutarındaki\s*(\d+)\s*taksitli\s*işleminizin\s*(\d+)\.\s*taksidi\)?/i
  );

  if (instMatch) {
    const total = parseInt(instMatch[1], 10);
    const current = parseInt(instMatch[2], 10);
    installmentInfo = { current, total };
    const remaining = total - current;

    if (remaining === 1) {
      installmentText = `${current}. Taksit (Kalan: Son Taksit)`;
    } else if (remaining > 1 && monthlyTutar) {
      const formattedMonthly = monthlyTutar.toLocaleString('tr-TR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      installmentText = `${current}. Taksit (Kalan: ${remaining}x${formattedMonthly})`;
    } else if (remaining > 1) {
      installmentText = `${current}. Taksit (Kalan: ${remaining} Taksit)`;
    } else {
      installmentText = `${current}. Taksit`;
    }

    desc = desc.replace(instMatch[0], '').trim();
  }

  // 3. Clean payee
  desc = desc.replace(/[()]/g, '').trim();

  if (/ödeme|teşekkür/i.test(desc)) {
    return {
      cleanPayee: 'ÖDEMENİZ İÇİN TEŞEKKÜRLER',
      installmentText: undefined,
      initialDate: undefined,
    };
  }

  let cleanPayee = desc
    .replace(/\s+(İSTANBUL|ANKARA|İZMİR|BURSA|ANTALYA|TR|TRTR)$/i, '')
    .trim();

  cleanPayee = cleanPayee.replace(/TİANKARA$/i, 'TİCARET').trim();

  return {
    cleanPayee,
    installmentText,
    initialDate,
    installmentInfo,
  };
}

/**
 * Extracts and normalizes transactions from CEPTETEB Digital Credit Card PDF statement.
 */
export function extractTebPdf(pdfPath: string): ParseResult {
  // 1. Extract raw layout text for header and summary parsing
  const rawLayout = execFileSync('pdftotext', ['-layout', pdfPath, '-'], {
    encoding: 'utf-8',
  });

  const primaryCardMatch = rawLayout.match(/Kart\s+Numarası\s+([0-9*]+)/i);
  const primaryCard = primaryCardMatch ? primaryCardMatch[1].slice(-4) : '7433';

  const mBorc = rawLayout.match(/Dönem\s+Borcu\s+(?:TL\.?)?([0-9.,-]+)/i);
  const mAsgari = rawLayout.match(/Minimum\s+Ödeme\s+Tutarı\s+(?:TL\.?)?([0-9.,-]+)/i);
  const mKesim = rawLayout.match(/Hesap\s+Kesim\s+Tarihi\s+([0-9/.]+)/i);
  const mSon = rawLayout.match(/Son\s+Ödeme\s+Tarihi\s+([0-9/.]+)/i);
  const mSonrakiKesim = rawLayout.match(/Bir\s+Sonraki\s+Hesap\s+Kesim\s+Tarihi\s+([0-9/.]+)/i);
  const mSonrakiSon = rawLayout.match(/Bir\s+Sonraki\s+Son\s+Ödeme\s+Tarihi\s+([0-9/.]+)/i);

  const statementDate = mKesim ? formatIso(mKesim[1]) : undefined;
  const dueDate = mSon ? formatIso(mSon[1]) : undefined;
  const nextStatementDate = mSonrakiKesim ? formatIso(mSonrakiKesim[1]) : undefined;
  const nextDueDate = mSonrakiSon ? formatIso(mSonrakiSon[1]) : undefined;

  const periodDebt = mBorc ? parseTebAmount(mBorc[1]).value : undefined;
  const minPayment = mAsgari ? parseTebAmount(mAsgari[1]).value : undefined;

  const statementYear = statementDate ? parseInt(statementDate.substring(0, 4), 10) : new Date().getFullYear();

  // 2. Parse TSV words for coordinate-accurate transaction extraction
  const tsvOutput = execFileSync('pdftotext', ['-tsv', pdfPath, '-'], {
    encoding: 'utf-8',
  });

  const words: TsvWord[] = [];
  const lines = tsvOutput.split('\n');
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

  // Filter words belonging to Page 1
  const page1Words = words.filter((w) => w.page === 1);

  // Find all card headers: e.g. "439845******7433", "489494******2464" at left ~ 60.44
  const cardHeaders = page1Words
    .filter((w) => /^\d{6}\*{4,8}(\d{4})$/.test(w.text))
    .sort((a, b) => a.top - b.top);

  // Find all transaction date words: format DD/MM/YYYY at 75 <= left < 115
  const txDateWords = page1Words
    .filter(
      (w) =>
        w.left >= 75 &&
        w.left < 115 &&
        /^\d{2}\/\d{2}\/\d{4}$/.test(w.text)
    )
    .sort((a, b) => a.top - b.top);

  let totalSpending = 0;
  let totalPayments = 0;
  const cardTotals: Record<string, number> = {};
  const transactions: ParsedTransaction[] = [];
  const occurrenceTracker = new Map<string, number>();

  for (const dateWord of txDateWords) {
    // Determine the card for this transaction based on preceding card header
    let currentCard = primaryCard;
    for (const ch of cardHeaders) {
      if (ch.top < dateWord.top) {
        const m = ch.text.match(/\d{6}\*{4,8}(\d{4})/);
        if (m) currentCard = m[1];
      }
    }

    // Amount word is at 400 <= left < 455 on the same line (within 4 pt)
    const amountWord = page1Words.find(
      (w) =>
        w.left >= 400 &&
        w.left < 455 &&
        Math.abs(w.top - dateWord.top) < 4 &&
        /[0-9]/.test(w.text)
    );
    if (!amountWord) continue;

    // Skip zero amount rows if any
    const { value: absAmount, isNegativeInPdf } = parseTebAmount(amountWord.text);
    if (absAmount === 0) continue;

    // Remaining installment amount word at 455 <= left < 510
    const kalanWord = page1Words.find(
      (w) =>
        w.left >= 455 &&
        w.left < 510 &&
        Math.abs(w.top - dateWord.top) < 4 &&
        /[0-9]/.test(w.text)
    );

    // Description words: 115 <= left < 400 within [dateWord.top - 6, dateWord.top + 10]
    const descWords = page1Words
      .filter(
        (w) =>
          w.left >= 115 &&
          w.left < 400 &&
          w.top >= dateWord.top - 6 &&
          w.top <= dateWord.top + 10
      )
      .sort((a, b) => (Math.abs(a.top - b.top) < 3 ? a.left - b.left : a.top - b.top));

    const rawDescription = descWords.map((w) => w.text).join(' ').trim();

    // Skip opening balance rows
    if (/ÖNCEKİ DÖNEM HESAP ÖZETİ BORCU/i.test(rawDescription)) {
      continue;
    }

    const isPayment = isNegativeInPdf || /ödeme teşekkür/i.test(rawDescription);
    const amount = isPayment ? absAmount : -absAmount;

    if (isPayment) {
      totalPayments += absAmount;
    } else {
      totalSpending += absAmount;
      cardTotals[currentCard] = (cardTotals[currentCard] || 0) + absAmount;
    }

    const isoDate = formatIso(dateWord.text);
    const { cleanPayee, installmentText, initialDate, installmentInfo } =
      cleanTebPayeeAndInstallment(rawDescription, statementYear, absAmount);

    const noteParts: string[] = [];
    if (installmentText) {
      noteParts.push(installmentText);
      if (initialDate) {
        noteParts.push(`[İlk İşlem: ${initialDate}]`);
      }
    }
    // Tag ek/sanal cards (primary card 7433 is omitted)
    if (currentCard !== primaryCard) {
      noteParts.push(`[Kart: ...${currentCard}]`);
    }

    const notes = noteParts.join(' | ');

    // Deterministic deduplication hash
    const occurrenceKey = `${isoDate}:${amount}:${currentCard}:${rawDescription}`;
    const occIndex = (occurrenceTracker.get(occurrenceKey) || 0) + 1;
    occurrenceTracker.set(occurrenceKey, occIndex);

    const hash = createHash('sha256')
      .update(`teb:${isoDate}:${amount}:${currentCard}:${rawDescription}:${occIndex}`)
      .digest('hex')
      .slice(0, 16);
    const importedId = `teb-${hash}`;

    transactions.push({
      date: isoDate,
      rawDescription,
      cleanPayee,
      amount,
      cardNumber: currentCard,
      notes,
      importedId,
      isPayment,
      transactionType: isPayment ? 'transfer' : 'expense',
      installmentInfo,
    });
  }

  // Round summary numbers to 2 decimals
  const roundedCardTotals: Record<string, number> = {};
  for (const [k, v] of Object.entries(cardTotals)) {
    roundedCardTotals[k] = Math.round(v * 100) / 100;
  }

  const summary: StatementSummary = {
    accountType: 'credit_card',
    bankId: 'teb',
    accountNumber: primaryCard,
    periodDebt,
    minPayment,
    statementDate,
    dueDate,
    nextStatementDate,
    nextDueDate,
    totalSpending: Math.round(totalSpending * 100) / 100,
    totalPayments: Math.round(totalPayments * 100) / 100,
    cardTotals: roundedCardTotals,
    transactionCount: transactions.length,
  };

  return { summary, transactions };
}
