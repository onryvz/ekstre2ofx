import { describe, it, expect, vi } from 'vitest';
import {
  buildPingFromResult,
  sendHealthPing,
  submitDiagnosticReport,
} from './telemetry-client.js';
import { BrowserProcessResult } from './browser-pipeline.js';

describe('telemetry-client module', () => {
  it('builds PII-free ping for ok, mismatch, and error results while skipping invalid_file', () => {
    const invalidRes: BrowserProcessResult = {
      ok: false,
      fileName: 'secret-name.xlsx',
      failureType: 'invalid_file',
      message: 'not pdf',
    };
    expect(buildPingFromResult(invalidRes, '1.1.0')).toBeNull();

    const emptyRes: BrowserProcessResult = {
      ok: false,
      fileName: 'garanti-aralik-secret.pdf',
      failureType: 'empty_transactions',
      detected: {
        bankId: 'garanti',
        accountType: 'credit_card',
        confidence: 0.95,
        format: 'pdf',
      },
      message: '0 tx',
    };
    const ping = buildPingFromResult(emptyRes, '1.1.0');
    expect(ping).toEqual({
      eventType: 'parse_health',
      bankId: 'garanti',
      accountType: 'credit_card',
      status: 'empty_transactions',
      txCount: 0,
      appVersion: '1.1.0',
      platform: 'web',
      errorCode: 'empty_transactions',
    });
    expect(JSON.stringify(ping)).not.toContain('secret');
  });

  it('does not call fetch when health ping is disabled or endpoint is missing', async () => {
    const mockFetch = vi.fn();
    const sentDisabled = await sendHealthPing(
      'https://worker.example.dev',
      {
        eventType: 'parse_health',
        bankId: 'garanti',
        status: 'ok',
        txCount: 5,
        appVersion: '1.1.0',
        platform: 'web',
      },
      false,
      mockFetch as unknown as typeof fetch
    );
    expect(sentDisabled).toBe(false);
    expect(mockFetch).not.toHaveBeenCalled();

    const sentMissing = await sendHealthPing(
      undefined,
      {
        eventType: 'parse_health',
        bankId: 'garanti',
        status: 'ok',
        txCount: 5,
        appVersion: '1.1.0',
        platform: 'web',
      },
      true,
      mockFetch as unknown as typeof fetch
    );
    expect(sentMissing).toBe(false);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('submits diagnostic report and returns reportId on success', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, reportId: 'rep-123' }),
    });

    const res = await submitDiagnosticReport(
      'https://worker.example.dev/',
      {
        failureType: 'unknown_bank',
        detectedBankId: 'unknown',
        userBankGuess: 'Akbank Axess',
        contactInfo: 'friend@example.com',
        appVersion: '1.1.0',
        anonymizedLayout: {
          schemaVersion: 1,
          generatedAt: '2026-12-06T18:00:00Z',
          detectedBankId: 'unknown',
          pageCount: 1,
          words: [],
        },
      },
      mockFetch as unknown as typeof fetch
    );

    expect(res).toEqual({ ok: true, reportId: 'rep-123' });
    expect(mockFetch).toHaveBeenCalledWith(
      'https://worker.example.dev/api/telemetry/report',
      expect.objectContaining({ method: 'POST' })
    );
  });
});
