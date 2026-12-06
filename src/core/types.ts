/**
 * Core type definitions for statement parsing, normalization, export, and import.
 */

export type AccountType = 'credit_card' | 'checking';

export type BankId =
  | 'vakifbank'
  | 'ziraat'
  | 'on_dijital'
  | 'teb'
  | 'moneypay'
  | 'halkbank'
  | 'unknown';

export interface DetectedDocument {
  bankId: BankId;
  accountType: AccountType;
  identifier?: string; // Card last 4 (e.g. "4775", "2853", "0187", "1040", "3055") or Account Number (e.g. "00158007301313194")
  accountName?: string;
  customerName?: string;
  statementDate?: string;
  confidence: number; // 0.0 to 1.0
  format: 'pdf' | 'xlsx' | 'csv';
}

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
  cardNumber: string; // e.g. "4775", "2300", "2272" or account number for checking
  notes: string;
  importedId: string; // Deterministic hash or bank transaction ID for deduplication in Actual Budget
  isPayment: boolean; // True if this is a payment / transfer
  transactionType?: 'expense' | 'income' | 'transfer';
  transferTarget?: string; // e.g. credit card target name/identifier if this is a card payment from checking
  balanceAfter?: number; // Running balance after transaction (for checking accounts)
  time?: string; // HH:MM if available
  referenceNo?: string; // Bank unique transaction ID / dekont no
}

export interface StatementSummary {
  accountType?: AccountType;
  bankId?: BankId;
  periodDebt?: number;
  minPayment?: number;
  openingBalance?: number;
  closingBalance?: number;
  totalInflow?: number;
  totalOutflow?: number;
  statementDate?: string;
  dueDate?: string;
  nextStatementDate?: string;
  nextDueDate?: string;
  accountNumber?: string;
  cardTotals?: Record<string, number>;
  totalSpending?: number;
  totalPayments?: number;
  transactionCount: number;
}

export interface ParseResult {
  summary: StatementSummary;
  transactions: ParsedTransaction[];
  eliminatedPairs?: Array<{ debit: ParsedTransaction; credit: ParsedTransaction }>;
}

export interface ExporterOptions {
  skipPayments?: boolean;
  accountType?: AccountType;
  accountNumber?: string;
}

export interface ActualImportOptions {
  accountId?: string;
  dryRun?: boolean;
  skipPayments?: boolean;
  defaultCleared?: boolean;
}
