import * as fs from 'fs';
import * as path from 'path';
import { DetectedDocument, PdfReadOptions } from './types.js';
import { readPdfDocument } from './pdf-reader.js';

/**
 * Universal Document Detector for ekstre2ofx.
 * Sniffs a file (PDF, XLSX, CSV) and automatically detects the bank,
 * account type (credit card vs checking), and identifying number (card / account).
 */

export async function detectDocument(
  filePath: string,
  pdfOptions?: PdfReadOptions
): Promise<DetectedDocument> {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Dosya bulunamadı: ${filePath}`);
  }

  const ext = path.extname(filePath).toLowerCase();

  if (ext === '.xlsx' || ext === '.xls') {
    return detectExcelDocument(filePath);
  }

  if (ext === '.pdf') {
    return detectPdfDocument(filePath, pdfOptions);
  }

  return {
    bankId: 'unknown',
    accountType: 'credit_card',
    confidence: 0,
    format: 'csv',
  };
}

async function detectPdfDocument(
  filePath: string,
  pdfOptions?: PdfReadOptions
): Promise<DetectedDocument> {
  let firstPageText = '';
  try {
    const doc = await readPdfDocument(filePath, pdfOptions);
    firstPageText = doc.firstPageLayoutText || doc.layoutText;
  } catch {
    return {
      bankId: 'unknown',
      accountType: 'credit_card',
      confidence: 0,
      format: 'pdf',
    };
  }

  return detectPdfFromText(firstPageText);
}

/**
 * Pure text-based bank & account type detector (Node + Browser compatible).
 */
export function detectPdfFromText(firstPageText: string): DetectedDocument {

  const text = firstPageText.replace(/\s+/g, ' ').toLowerCase();

  // 1. VakıfBank Checking Account (Vadesiz TL Hesap Hareketleri)
  if (
    text.includes('hesap hareketleri') &&
    (text.includes('vadesiz') || text.includes('vb müş') || text.includes('iban'))
  ) {
    const accMatch = firstPageText.match(/Hesap\s+No\s*:\s*([0-9]+)/i);
    const ibanMatch = firstPageText.match(/IBAN\s*:\s*([A-Z0-9\s]+)/i);
    const dateRangeMatch = firstPageText.match(/Tarih\s+Aralığı\s*:\s*([0-9.]+\s*-\s*[0-9.]+)/i);

    return {
      bankId: 'vakifbank',
      accountType: 'checking',
      identifier: accMatch ? accMatch[1].trim() : ibanMatch ? ibanMatch[1].replace(/\s+/g, '') : undefined,
      accountName: 'VakıfBank Vadesiz TL',
      statementDate: dateRangeMatch ? dateRangeMatch[1] : undefined,
      confidence: 0.95,
      format: 'pdf',
    };
  }

  // 2. VakıfBank Credit Card (Kredi Kartı Hesap Özeti)
  if (
    text.includes('kredi kartı hesap özeti') &&
    (text.includes('vakıfbank') || text.includes('vb müşteri no') || text.includes('worldcard'))
  ) {
    const cardMatch = firstPageText.match(/Kart\s+No\s*:\s*([0-9*]+)/i);
    let cardLast4: string | undefined;
    if (cardMatch) {
      const clean = cardMatch[1].replace(/\s+/g, '');
      cardLast4 = clean.slice(-4);
    }

    const cutDateMatch = firstPageText.match(/Hesap\s+Kesim\s+Tarihi\s*:\s*([0-9.]+)/i);

    return {
      bankId: 'vakifbank',
      accountType: 'credit_card',
      identifier: cardLast4,
      accountName: cardLast4 ? `VakıfBank Kart (${cardLast4})` : 'VakıfBank Kredi Kartı',
      statementDate: cutDateMatch ? cutDateMatch[1] : undefined,
      confidence: 0.98,
      format: 'pdf',
    };
  }

  // 3. Ziraat Bankası Bankkart
  if (
    text.includes('bankkart') ||
    text.includes('ziraat bankası') ||
    (text.includes('bankkart lira') && text.includes('dönem borcu'))
  ) {
    // Card format: XXXX-####-####-XXXX
    const cardMatch = firstPageText.match(/([0-9]{4}[-#*]+([0-9]{4}))/);
    let cardLast4: string | undefined;
    if (cardMatch) {
      cardLast4 = cardMatch[2];
    }

    const cutDateMatch = firstPageText.match(/Hesap\s+Kesim\s+Tarihi\s*:\s*([0-9/.]+)/i);

    return {
      bankId: 'ziraat',
      accountType: 'credit_card',
      identifier: cardLast4,
      accountName: cardLast4 ? `Ziraat Bankkart (${cardLast4})` : 'Ziraat Bankkart',
      statementDate: cutDateMatch ? cutDateMatch[1] : undefined,
      confidence: 0.95,
      format: 'pdf',
    };
  }

  // 4. CEPTETEB / Türk Ekonomi Bankası (TEB)
  if (
    text.includes('cepteteb') ||
    text.includes('türk ekonomi bankası') ||
    text.includes('teb.com.tr')
  ) {
    const cardMatch = firstPageText.match(/Kart\s+Numarası\s+([0-9*]+)/i);
    let cardLast4: string | undefined;
    if (cardMatch) {
      cardLast4 = cardMatch[1].slice(-4);
    }

    const cutDateMatch = firstPageText.match(/Hesap\s+Kesim\s+Tarihi\s+([0-9/.]+)/i);

    return {
      bankId: 'teb',
      accountType: 'credit_card',
      identifier: cardLast4,
      accountName: cardLast4 ? `CEPTETEB (${cardLast4})` : 'CEPTETEB Kredi Kartı',
      statementDate: cutDateMatch ? cutDateMatch[1] : undefined,
      confidence: 0.95,
      format: 'pdf',
    };
  }

  // 5. Burgan Bank ON Dijital
  if (
    text.includes('on dijital') ||
    (text.includes('kredi kartı hesap özeti') && text.includes('burgan'))
  ) {
    // Card format: XXXX XX** **** XXXX
    const cardMatch = firstPageText.match(/Kart\s+Numarası\s*:\s*([0-9*\s]+)/i);
    let cardLast4: string | undefined;
    if (cardMatch) {
      const clean = cardMatch[1].replace(/\s+/g, '');
      cardLast4 = clean.slice(-4);
    }

    const cutDateMatch = firstPageText.match(/Hesap\s+Kesim\s+Tarihi\s*:\s*([0-9/.]+)/i);

    return {
      bankId: 'on_dijital',
      accountType: 'credit_card',
      identifier: cardLast4,
      accountName: cardLast4 ? `ON Dijital Kart (${cardLast4})` : 'ON Dijital Kredi Kartı',
      statementDate: cutDateMatch ? cutDateMatch[1] : undefined,
      confidence: 0.95,
      format: 'pdf',
    };
  }

  // 6. MoneyPay (MoneyPay Ödeme ve Elektronik Para Hizmetleri A.Ş.)
  if (text.includes('moneypay')) {
    const accMatch = firstPageText.match(/Hesap\s+No\s*:\s*([0-9]+)/i);
    const periodMatch = firstPageText.match(/Dönem\s*:\s*([0-9.]+\s*-\s*[0-9.]+)/i);
    const accountNo = accMatch ? accMatch[1].trim() : undefined;

    return {
      bankId: 'moneypay',
      accountType: 'checking',
      identifier: accountNo,
      accountName: accountNo ? `MoneyPay (${accountNo})` : 'MoneyPay Hesap',
      statementDate: periodMatch ? periodMatch[1].trim() : undefined,
      confidence: 0.98,
      format: 'pdf',
    };
  }

  // 7. Kuveyt Türk Katılım Bankası (Sağlam Kart)
  if (
    text.includes('kuveytturk.com.tr') ||
    text.includes('kuveyt türk') ||
    (text.includes('credit card statement') && text.includes('altin puan'))
  ) {
    const cardMatch = firstPageText.match(/Kart\s+No\s*\/\s*Card\s+Number\s+([0-9*]+)/i);
    const cardLast4 = cardMatch ? cardMatch[1].slice(-4) : undefined;
    const cutDateMatch = firstPageText.match(
      /(?:Hesap\s+Kesim\s+Tarihi\s*\/\s*)?Statement\s+Issue\s+Date\s+([0-9/]+)/i
    );

    return {
      bankId: 'kuveyt',
      accountType: 'credit_card',
      identifier: cardLast4,
      accountName: cardLast4 ? `Kuveyt Türk Sağlam Kart (${cardLast4})` : 'Kuveyt Türk Sağlam Kart',
      statementDate: cutDateMatch ? cutDateMatch[1].trim() : undefined,
      confidence: 0.98,
      format: 'pdf',
    };
  }

  // 8. Garanti BBVA (Bonus Card)
  if (
    text.includes('garantibbva.com.tr') ||
    text.includes('t. garanti bankası') ||
    (text.includes('bonus card') && text.includes('hesap kesim tarihi'))
  ) {
    const cardMatch = firstPageText.match(/Kart\s+Numaras[ıi]\s+([0-9*\s]{10,25})/i);
    const cardLast4 = cardMatch ? cardMatch[1].replace(/\s+/g, '').slice(-4) : undefined;
    const cutDateMatch = firstPageText.match(
      /Hesap\s+Kesim\s+Tarihi\s+(\d{1,2}\s+[A-Za-zÇĞIİÖŞÜçğıİöşü]+\s+\d{4})/i
    );

    return {
      bankId: 'garanti',
      accountType: 'credit_card',
      identifier: cardLast4,
      accountName: cardLast4 ? `Garanti Bonus (${cardLast4})` : 'Garanti Bonus Card',
      statementDate: cutDateMatch ? cutDateMatch[1].trim() : undefined,
      confidence: 0.98,
      format: 'pdf',
    };
  }

  // 9. Türkiye İş Bankası (Maximum / Visa Kredi Kartı Hesap Özeti)
  const asciiText = firstPageText
    .replace(/\s+/g, ' ')
    .replace(/\u0307/g, '')
    .replace(/[İIı]/g, 'i')
    .replace(/[Öö]/g, 'o')
    .replace(/[Üü]/g, 'u')
    .replace(/[Şş]/g, 's')
    .replace(/[Çç]/g, 'c')
    .replace(/[Ğğ]/g, 'g')
    .toLowerCase();
  if (
    (asciiText.includes('isbank.com.tr') ||
      asciiText.includes('maximum.com.tr') ||
      asciiText.includes('turkiye is bankasi')) &&
    asciiText.includes('kredi karti hesap ozeti')
  ) {
    const cardMatch = firstPageText.match(/Kart\s+Numaras[ıi]\s*:?\s*([0-9*\s]{10,25})/i);
    const cardLast4 = cardMatch ? cardMatch[1].replace(/\s+/g, '').slice(-4) : undefined;
    const cutDateMatch = firstPageText.match(
      /Hesap\s+Kesim\s+Tarihi\s*:?\s*([0-9]{2}[./][0-9]{2}[./][0-9]{4})/i
    );

    return {
      bankId: 'isbank',
      accountType: 'credit_card',
      identifier: cardLast4,
      accountName: cardLast4 ? `İş Bankası Kredi Kartı (${cardLast4})` : 'İş Bankası Kredi Kartı',
      statementDate: cutDateMatch ? cutDateMatch[1].trim() : undefined,
      confidence: 0.98,
      format: 'pdf',
    };
  }

  return {
    bankId: 'unknown',
    accountType: 'credit_card',
    confidence: 0,
    format: 'pdf',
  };
}

function detectExcelDocument(filePath: string): DetectedDocument {
  const baseName = path.basename(filePath);

  // If filename matches VakıfBank account pattern (e.g. 00158XXXXXXXXXXXX.xlsx)
  if (/^00158[0-9]+\.xlsx?$/i.test(baseName)) {
    const accNumber = baseName.replace(/\.xlsx?$/i, '');
    return {
      bankId: 'vakifbank',
      accountType: 'checking',
      identifier: accNumber,
      accountName: `VakıfBank Vadesiz (${accNumber.slice(-6)})`,
      confidence: 0.9,
      format: 'xlsx',
    };
  }

  return {
    bankId: 'unknown',
    accountType: 'checking',
    confidence: 0.1,
    format: 'xlsx',
  };
}
