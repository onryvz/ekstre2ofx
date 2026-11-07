import * as fs from 'fs';
import { ParsedTransaction, ExporterOptions } from '../core/types.js';

/**
 * Escapes CSV field value according to RFC 4180 rules.
 */
function escapeCsvField(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates an Actual Budget compatible CSV string from transactions.
 *
 * @param transactions - Normalized transactions list
 * @param options - Exporter options (e.g. skipPayments)
 * @returns RFC 4180 compliant CSV string with UTF-8 BOM
 */
export function generateCsv(
  transactions: ParsedTransaction[],
  options: ExporterOptions = {}
): string {
  const filtered = options.skipPayments
    ? transactions.filter((t) => !t.isPayment)
    : transactions;

  const header = ['Date', 'Payee', 'Notes', 'Amount'];
  const rows: string[] = [header.join(',')];

  for (const t of filtered) {
    const row = [
      escapeCsvField(t.date),
      escapeCsvField(t.cleanPayee),
      escapeCsvField(t.notes),
      escapeCsvField(t.amount.toFixed(2)),
    ];
    rows.push(row.join(','));
  }

  // Prepend UTF-8 BOM (\uFEFF) so Excel/Numbers handles Turkish characters (ç, ğ, ı, ö, ş, ü) seamlessly
  return '\uFEFF' + rows.join('\r\n') + '\r\n';
}

/**
 * Exports transactions to a CSV file.
 *
 * @param filePath - Output CSV file path
 * @param transactions - Normalized transactions list
 * @param options - Exporter options
 */
export function exportToCsvFile(
  filePath: string,
  transactions: ParsedTransaction[],
  options: ExporterOptions = {}
): void {
  const content = generateCsv(transactions, options);
  fs.writeFileSync(filePath, content, { encoding: 'utf-8' });
}
