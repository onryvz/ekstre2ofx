/**
 * Payee and Transfer cleaner for VakıfBank checking account transactions.
 */

export interface CleanedCheckingPayee {
  payee: string;
  isTransfer: boolean;
  transferTarget?: string;
  notes: string;
}

export function cleanCheckingPayee(
  islemAdi: string,
  subDesc: string
): CleanedCheckingPayee {
  const fullText = `${islemAdi} ${subDesc}`.replace(/\s+/g, ' ').trim();
  // Strip standard bank disclaimer text if present
  const cleanedDesc = fullText
    .replace(/\*\*\*Dekont yerine kullanılamaz[\s\S]*$/i, '')
    .trim();

  // 1. Credit Card Borç Ödemesi (VakıfBank Cards)
  // Format: 4799********4775 no'lu Kredi Kartı Borç Ödemesi
  const vakifCardMatch = cleanedDesc.match(/([0-9]{4})\*+([0-9]{4})\s+no'?lu\s+Kredi\s+Kartı\s+Borç\s+Ödemesi/i);
  if (vakifCardMatch) {
    const cardLast4 = vakifCardMatch[2];
    return {
      payee: `Transfer: VakıfBank (${cardLast4})`,
      isTransfer: true,
      transferTarget: cardLast4,
      notes: cleanedDesc,
    };
  }

  // 2. FAST / EFT to other credit card payments
  // e.g. "ekstre için ... Ziraat Bankası"
  if (/ekstre/i.test(cleanedDesc)) {
    if (/ziraat/i.test(cleanedDesc)) {
      return {
        payee: 'Transfer: Ziraat Bankkart',
        isTransfer: true,
        transferTarget: 'ziraat',
        notes: cleanedDesc,
      };
    }
    if (/türk ekonomi bankası|teb/i.test(cleanedDesc)) {
      return {
        payee: 'Transfer: CEPTETEB',
        isTransfer: true,
        transferTarget: 'teb',
        notes: cleanedDesc,
      };
    }
    if (/halk\s*bank/i.test(cleanedDesc)) {
      return {
        payee: 'Transfer: Halkbank Parafly',
        isTransfer: true,
        transferTarget: 'halkbank',
        notes: cleanedDesc,
      };
    }
  }

  // 3. Salary & Extra Work (Maaş & Ek Ödeme)
  if (/DEVLET HAVA MEYDANLARI|DHMİ|DEVLET HAVA MEY/i.test(cleanedDesc)) {
    let noteDetail = '';
    const aciklamaMatch = cleanedDesc.match(/Aciklama:\s*([^)]+)/i);
    if (aciklamaMatch) {
      noteDetail = aciklamaMatch[1].trim();
    }
    return {
      payee: 'DHMİ Genel Müdürlüğü',
      isTransfer: false,
      notes: noteDetail ? `${islemAdi}: ${noteDetail}` : cleanedDesc,
    };
  }

  // 4. Türkiye Hayat Emeklilik BES
  if (/Türkiye Hayat Emeklilik BES/i.test(cleanedDesc) || /BES Tahsilatı/i.test(cleanedDesc)) {
    return {
      payee: 'Türkiye Hayat Emeklilik (BES)',
      isTransfer: false,
      notes: cleanedDesc,
    };
  }

  // 5. Bireysel Kredi Taksiti
  if (/Bireysel Kredi Taksit/i.test(cleanedDesc)) {
    return {
      payee: 'VakıfBank Kredi Taksiti',
      isTransfer: false,
      notes: cleanedDesc,
    };
  }

  // 6. ATM Para Çekme
  if (/ATM.*Para Çek/i.test(islemAdi)) {
    return {
      payee: 'Nakit Çekim (ATM)',
      isTransfer: false,
      notes: cleanedDesc,
    };
  }

  // 7. Yatırım Fonu İşlemleri
  if (/Yatırım Fonu Satış/i.test(islemAdi)) {
    return {
      payee: 'VakıfBank Yatırım Fonu (Satış)',
      isTransfer: false,
      notes: cleanedDesc,
    };
  }
  if (/Yatırım Fonu Alış/i.test(islemAdi)) {
    return {
      payee: 'VakıfBank Yatırım Fonu (Alış)',
      isTransfer: false,
      notes: cleanedDesc,
    };
  }

  // 8. FAST Anlık Ödeme (Giden FAST)
  // Format: ... Kuveyt Türk Katılım Bankası A.Ş. meydan yaşam konutları 1a ve 1b yönetim hesabına giden FAST ödemesi
  const gidenFastMatch = cleanedDesc.match(/Bankası\s+(?:A\.Ş\.)?\s+([^)]+?)\s+hesabına\s+giden\s+FAST/i);
  if (gidenFastMatch) {
    const rawTarget = gidenFastMatch[1].trim();
    return {
      payee: titleCasePayee(rawTarget),
      isTransfer: false,
      notes: cleanedDesc,
    };
  }

  // 9. Gelen FAST
  // Format: ... Kuveyt Türk ... ONUR YAVUZ hesabından Onur YAVUZ hesabına gelen FAST
  const gelenFastMatch = cleanedDesc.match(/sorgu\s+no'?lu\s+([^(]+?)\s+hesabından/i);
  if (gelenFastMatch) {
    const rawSender = gelenFastMatch[1].replace(/Bankası.*?(A\.Ş\.)?/i, '').trim();
    return {
      payee: rawSender ? titleCasePayee(rawSender) : 'Gelen FAST',
      isTransfer: false,
      notes: cleanedDesc,
    };
  }

  // 10. Havale (Midas vb.)
  if (/MİDAS MENKUL DEĞERLER/i.test(cleanedDesc)) {
    return {
      payee: 'Midas Menkul Değerler',
      isTransfer: false,
      notes: cleanedDesc,
    };
  }

  // Fallback: use islemAdi if clean, otherwise first part of description
  return {
    payee: islemAdi || 'Banka Hareketi',
    isTransfer: false,
    notes: cleanedDesc,
  };
}

function titleCasePayee(str: string): string {
  return str
    .toLocaleLowerCase('tr-TR')
    .split(' ')
    .filter((w) => w.length > 0)
    .map((w) => w.charAt(0).toLocaleUpperCase('tr-TR') + w.slice(1))
    .join(' ');
}
