/**
 * Helper to generate standardized, meaningful, and chronologically sortable
 * filenames for exported OFX and CSV files:
 *
 * Format: YYYY-MM_Banka_HesapNo
 * Examples:
 *   - 2026-11_VakifBank_KK_4775.ofx
 *   - 2026-11_Ziraat_Bankkart_1040.ofx
 *   - 2026-10_VakifBank_Vadesiz_1313194.ofx
 */

export interface FilenameOptions {
  bankId?: string;
  accountType?: 'credit_card' | 'checking';
  identifier?: string;
  statementDate?: string;
  transactions?: Array<{ date: string }>;
}

/**
 * Extracts a normalized "YYYY-MM" string representing the statement period.
 */
export function extractPeriodMonth(
  statementDate?: string,
  transactions?: Array<{ date: string }>
): string {
  if (statementDate) {
    const trimmed = statementDate.trim();

    // 1. Date range (e.g. "15.10.2026 - 06.11.2026")
    if (trimmed.includes('-') && trimmed.includes('.')) {
      const parts = trimmed.split('-').map((s) => s.trim());
      const dParts = parts[0].split('.');
      if (dParts.length === 3) {
        return `${dParts[2]}-${dParts[1].padStart(2, '0')}`;
      }
    }

    // 2. DD.MM.YYYY (Turkish dot notation)
    const dotMatch = trimmed.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
    if (dotMatch) {
      return `${dotMatch[3]}-${dotMatch[2]}`;
    }

    // 3. DD/MM/YYYY (Slash notation)
    const slashMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (slashMatch) {
      return `${slashMatch[3]}-${slashMatch[2]}`;
    }

    // 4. YYYY-MM-DD (ISO notation)
    const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (isoMatch) {
      return `${isoMatch[1]}-${isoMatch[2]}`;
    }
  }

  // Fallback: detect dominant YYYY-MM from transaction dates
  if (transactions && transactions.length > 0) {
    const counts = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.date && tx.date.length >= 7) {
        const ym = tx.date.substring(0, 7);
        counts.set(ym, (counts.get(ym) || 0) + 1);
      }
    }
    let dominantYm = '';
    let maxCount = -1;
    for (const [ym, count] of counts.entries()) {
      if (count > maxCount) {
        maxCount = count;
        dominantYm = ym;
      }
    }
    if (dominantYm) return dominantYm;
  }

  // Fallback to current year-month
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  return `${yyyy}-${mm}`;
}

/**
 * Normalizes bank identifier to human-readable PascalCase.
 */
export function formatBankName(bankId?: string): string {
  switch (bankId?.toLowerCase()) {
    case 'vakifbank':
      return 'VakifBank';
    case 'ziraat':
      return 'Ziraat';
    case 'teb':
      return 'CEPTETEB';
    case 'on_dijital':
      return 'ONDijital';
    case 'moneypay':
      return 'MoneyPay';
    case 'kuveyt':
      return 'KuveytTurk';
    case 'garanti':
      return 'Garanti';
    case 'isbank':
      return 'IsBankasi';
    case 'halkbank':
      return 'Halkbank';
    default:
      return bankId ? bankId.charAt(0).toUpperCase() + bankId.slice(1) : 'Banka';
  }
}

/**
 * Normalizes account type and identifier into a clean tag (e.g. KK_4775, Bankkart_1040, Vadesiz_1313194).
 */
export function formatAccountTag(
  bankId?: string,
  accountType?: 'credit_card' | 'checking',
  identifier?: string
): string {
  if (accountType === 'checking') {
    let accNo = identifier || '';
    if (accNo.length > 7) {
      accNo = accNo.slice(-7);
    }
    return accNo ? `Vadesiz_${accNo}` : 'Vadesiz';
  }

  const cardLast4 = identifier || 'Kart';
  if (bankId?.toLowerCase() === 'ziraat') {
    return `Bankkart_${cardLast4}`;
  }
  return `KK_${cardLast4}`;
}

/**
 * Generates the standardized base filename without extension.
 * e.g. "2026-11_VakifBank_KK_4775"
 */
export function generateBaseFilename(options: FilenameOptions): string {
  const period = extractPeriodMonth(options.statementDate, options.transactions);
  const bank = formatBankName(options.bankId);
  const accountTag = formatAccountTag(options.bankId, options.accountType, options.identifier);
  return `${period}_${bank}_${accountTag}`;
}
