/**
 * Core type definitions for statement parsing, normalization, export, and import.
 */

export type AccountType = 'credit_card' | 'checking';

export type PdfEngineMode = 'auto' | 'pdfjs' | 'pdftotext';

export interface PdfReadOptions {
  engine?: PdfEngineMode;
}

export interface PayeeRule {
  pattern: string;
  payee: string;
  isTransfer?: boolean;
  transferTarget?: string;
}

export interface Ekstre2OfxConfig {
  primaryCards?: string[];
  payeeRules?: PayeeRule[];
  defaultAccountId?: string;
}

export type BankId =
  | 'vakifbank'
  | 'ziraat'
  | 'on_dijital'
  | 'teb'
  | 'moneypay'
  | 'kuveyt'
  | 'garanti'
  | 'isbank'
  | 'halkbank'
  | 'unknown';

export interface DetectedDocument {
  bankId: BankId;
  accountType: AccountType;
  identifier?: string; // Card last 4 (e.g. "1234") or Account Number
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
  amount: number; // Outflows are negative (-220.00), Inflows/Payments are positive (+1500.00)
  installmentInfo?: InstallmentInfo;
  cardNumber: string; // Card last 4 or account number for checking
  notes: string;
  importedId: string; // Deterministic hash or bank transaction ID for deduplication
  isPayment: boolean; // True if this is a payment / transfer
  transactionType?: 'expense' | 'income' | 'transfer';
  transferTarget?: string;
  balanceAfter?: number;
  time?: string;
  referenceNo?: string;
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
  officialSpending?: number;
  totalSpending?: number;
  totalPayments?: number;
  transactionCount: number;
}

export type StatementConsistencyStatus = 'matched' | 'mismatch' | 'empty' | 'unverified';

export interface StatementConsistency {
  status: StatementConsistencyStatus;
  expectedTotal?: number;
  actualTotal?: number;
  diffAmount?: number;
  note?: string;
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
