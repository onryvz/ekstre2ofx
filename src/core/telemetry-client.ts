import { AccountType, BankId } from './types.js';
import { AnonymizedLayoutExport } from './anonymizer.js';
import { BrowserProcessResult } from './browser-pipeline.js';

export type TelemetryStatus =
  | 'ok'
  | 'unknown_bank'
  | 'known_bank_parse_failed'
  | 'empty_transactions'
  | 'total_mismatch';

export interface TelemetryPingPayload {
  eventType: 'parse_health';
  bankId: BankId;
  accountType?: AccountType;
  status: TelemetryStatus;
  txCount: number;
  diffAmount?: number;
  appVersion: string;
  platform: 'web' | 'cli';
  errorCode?: string;
}

export interface DiagnosticReportPayload {
  failureType: Exclude<TelemetryStatus, 'ok'> | 'user_reported';
  detectedBankId: BankId;
  accountType?: AccountType;
  userBankGuess?: string;
  contactInfo?: string;
  userNote?: string;
  appVersion: string;
  anonymizedLayout: AnonymizedLayoutExport;
}

export type FetchLike = typeof globalThis.fetch;

/**
 * Builds a privacy-safe, PII-free health ping payload from a browser pipeline result.
 * Returns null for invalid non-PDF uploads so accidental drops do not skew metrics.
 */
export function buildPingFromResult(
  result: BrowserProcessResult,
  appVersion: string
): TelemetryPingPayload | null {
  if (result.ok) {
    const isMismatch = result.consistency.status === 'mismatch';
    return {
      eventType: 'parse_health',
      bankId: result.detected.bankId,
      accountType: result.detected.accountType,
      status: isMismatch ? 'total_mismatch' : 'ok',
      txCount: result.parseResult.transactions.length,
      diffAmount: result.consistency.diffAmount ?? 0,
      appVersion,
      platform: 'web',
    };
  }

  if (result.failureType === 'invalid_file') {
    return null;
  }

  return {
    eventType: 'parse_health',
    bankId: result.detected?.bankId ?? 'unknown',
    accountType: result.detected?.accountType,
    status: result.failureType,
    txCount: 0,
    appVersion,
    platform: 'web',
    errorCode: result.failureType,
  };
}

/**
 * Sends an anonymous health ping when enabled and an endpoint URL is configured.
 */
export async function sendHealthPing(
  endpointUrl: string | undefined,
  payload: TelemetryPingPayload,
  enabled: boolean,
  fetchFn: FetchLike = globalThis.fetch
): Promise<boolean> {
  if (!enabled || !endpointUrl) return false;

  const base = endpointUrl.replace(/\/+$/, '');
  try {
    const res = await fetchFn(`${base}/api/telemetry/ping`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Submits an explicitly user-approved anonymized layout report (+ optional contact info).
 */
export async function submitDiagnosticReport(
  endpointUrl: string | undefined,
  payload: DiagnosticReportPayload,
  fetchFn: FetchLike = globalThis.fetch
): Promise<{ ok: true; reportId: string } | { ok: false; error: string }> {
  if (!endpointUrl) {
    return {
      ok: false,
      error:
        'Telemetri sunucusu (VITE_TELEMETRY_URL) henüz yapılandırılmamış. Anonim şablonu JSON olarak indirip geliştiriciyle paylaşabilirsiniz.',
    };
  }

  const base = endpointUrl.replace(/\/+$/, '');
  try {
    const res = await fetchFn(`${base}/api/telemetry/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return {
        ok: false,
        error: `Sunucu yanıtı (${res.status}): ${text || 'Gönderim başarısız oldu.'}`,
      };
    }

    const data = (await res.json()) as { ok?: boolean; reportId?: string; error?: string };
    if (!data.ok || !data.reportId) {
      return { ok: false, error: data.error || 'Geçersiz sunucu yanıtı.' };
    }

    return { ok: true, reportId: data.reportId };
  } catch (err: unknown) {
    return {
      ok: false,
      error: `Bağlantı hatası: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
