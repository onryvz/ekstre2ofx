import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import * as dotenv from 'dotenv';
import * as api from '@actual-app/api';
import { ParsedTransaction, ActualImportOptions } from '../core/types.js';

interface AccountCandidate {
  id: string;
  name: string;
  offbudget?: boolean;
  closed?: boolean;
}

/**
 * Loads Actual Budget credentials from environment or fallback locations.
 */
export function loadActualCredentials(): {
  serverURL: string;
  password?: string;
  budgetId: string;
  encryptionPassword?: string;
} {
  // 1. Try local .env in current project
  dotenv.config();

  // 2. Fallback to neighbor actual-mcp/.env if server URL is not yet defined
  if (!process.env.ACTUAL_SERVER_URL) {
    const neighborEnvPath = path.resolve(process.cwd(), '../actual-mcp/.env');
    if (fs.existsSync(neighborEnvPath)) {
      dotenv.config({ path: neighborEnvPath });
    }
  }

  const serverURL = process.env.ACTUAL_SERVER_URL || '';
  const password = process.env.ACTUAL_PASSWORD;
  const budgetId = process.env.ACTUAL_BUDGET_SYNC_ID || '';
  const encryptionPassword = process.env.ACTUAL_BUDGET_ENCRYPTION_PASSWORD;

  return { serverURL, password, budgetId, encryptionPassword };
}

/**
 * Initializes connection to Actual Budget API.
 */
export async function initActualConnection(): Promise<void> {
  const creds = loadActualCredentials();
  if (!creds.serverURL) {
    throw new Error(
      'ACTUAL_SERVER_URL is not configured. Please define it in .env or configure actual-mcp/.env.'
    );
  }

  const dataDir = process.env.ACTUAL_DATA_DIR || path.resolve(os.homedir(), '.actual');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  await api.init({
    dataDir,
    serverURL: creds.serverURL,
    password: creds.password || '',
  });

  const budgets = await api.getBudgets();
  if (!budgets || budgets.length === 0) {
    throw new Error('No budgets found on Actual Budget server.');
  }

  const budgetToLoad = creds.budgetId || budgets[0].cloudFileId || budgets[0].id || '';
  await api.downloadBudget(
    budgetToLoad,
    creds.encryptionPassword ? { password: creds.encryptionPassword } : undefined
  );
}

/**
 * Finds the appropriate credit card account ID (preferring accounts with '4775', 'Vakıf', or 'Kredi').
 */
export async function resolveTargetAccount(specifiedAccountId?: string): Promise<string> {
  if (specifiedAccountId) {
    return specifiedAccountId;
  }

  const accounts: AccountCandidate[] = (await api.getAccounts()) as AccountCandidate[];
  const activeAccounts = accounts.filter((a) => !a.closed);

  // Look for card number 4775 match
  const cardMatch = activeAccounts.find((a) => a.name.includes('4775'));
  if (cardMatch) {
    return cardMatch.id;
  }

  // Look for Vakıf/VakifBank match
  const vakifMatch = activeAccounts.find(
    (a) => a.name.toLowerCase().includes('vakıf') || a.name.toLowerCase().includes('vakif')
  );
  if (vakifMatch) {
    return vakifMatch.id;
  }

  // If only 1 credit card account exists, use it
  if (activeAccounts.length === 1) {
    return activeAccounts[0].id;
  }

  const candidatesList = activeAccounts.map((a) => `  - "${a.name}" (ID: ${a.id})`).join('\n');
  throw new Error(
    `Hedef Actual Budget hesabı otomatik tespit edilemedi. Lütfen --account-id parametresi ile hesap ID'sini belirtin:\n${candidatesList}`
  );
}

/**
 * Imports transactions directly into Actual Budget using reconciliation logic.
 *
 * @param transactions - List of parsed transactions
 * @param options - Import options (dryRun, skipPayments, accountId, defaultCleared)
 */
export async function importToActual(
  transactions: ParsedTransaction[],
  options: ActualImportOptions = {}
): Promise<{ added: number; updated: number; errors: Array<{ message: string }> }> {
  await initActualConnection();

  try {
    const accountId = await resolveTargetAccount(options.accountId);
    const filtered = options.skipPayments
      ? transactions.filter((t) => !t.isPayment)
      : transactions;

    // Convert transactions to Actual Import entities
    const entities = filtered.map((t) => ({
      account: accountId,
      date: t.date,
      // Actual expects integer cents: -220.00 -> -22000
      amount: api.utils.amountToInteger(t.amount),
      payee_name: t.cleanPayee,
      notes: t.notes,
      imported_id: t.importedId,
      cleared: options.defaultCleared ?? true,
    }));

    const result = await api.importTransactions(accountId, entities, {
      defaultCleared: options.defaultCleared ?? true,
      dryRun: options.dryRun ?? false,
    });

    return {
      added: result.added.length,
      updated: result.updated.length,
      errors: result.errors || [],
    };
  } finally {
    await api.shutdown();
  }
}
