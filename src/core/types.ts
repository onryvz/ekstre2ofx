/**
 * Core type definitions for statement parsing, normalization, export, and import.
 */

export interface RawParsedRow {
  page: number;
  top: number;
  date: string;
  card: string;
  desc: string;
  tutar: string;
  kalan: string;
  puan: string;
}

export interface InstallmentInfo {
  current: number;
  total?: number;
  remainingText?: string;
}

export interface ParsedTransaction {
  date: string; // ISO format: YYYY-MM-DD
  rawDescription: string;
  cleanPayee: string;
  amount: number; // Actual Budget convention: Outflows are negative (-220.00), Inflows/Payments are positive (+159280.11)
  installmentInfo?: InstallmentInfo;
  cardNumber: string; // e.g. "4775", "2300", "2272"
  notes: string;
  importedId: string; // Deterministic hash for deduplication in Actual Budget
  isPayment: boolean; // True if this is "ÖDEMENİZ İÇİN TEŞEKKÜRLER"
}

export interface StatementSummary {
  periodDebt: number;
  minPayment: number;
  statementDate?: string;
  dueDate?: string;
  nextStatementDate?: string;
  nextDueDate?: string;
  cardTotals: Record<string, number>;
  totalSpending: number;
  totalPayments: number;
  transactionCount: number;
}

export interface ParseResult {
  summary: StatementSummary;
  transactions: ParsedTransaction[];
  eliminatedPairs?: Array<{ debit: ParsedTransaction; credit: ParsedTransaction }>;
}

export interface ExporterOptions {
  skipPayments?: boolean;
}

export interface ActualImportOptions {
  accountId?: string;
  dryRun?: boolean;
  skipPayments?: boolean;
  defaultCleared?: boolean;
}
