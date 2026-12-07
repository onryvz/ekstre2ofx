import { describe, it, expect, vi } from 'vitest';
import { runTelemetryAdmin } from './telemetry-admin.js';

describe('telemetry-admin CLI', () => {
  it('returns error code 1 when telemetry env variables are missing', async () => {
    const logs: string[] = [];
    const code = await runTelemetryAdmin(['status'], {
      baseUrl: '',
      adminToken: '',
      log: (l) => logs.push(l),
    });
    expect(code).toBe(1);
    expect(logs[0]).toContain('EKSTRE2OFX_TELEMETRY_URL');
  });

  it('prints bank health stats and pending reports for status command', async () => {
    const logs: string[] = [];
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          days: 7,
          pendingReports: 1,
          banks: [
            { bankId: 'garanti', total: 10, ok: 9, successRate: 90, issues: { total_mismatch: 1 } },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          reports: [
            {
              id: 'rep-1',
              created_at: '2026-12-06T18:00:00Z',
              failure_type: 'unknown_bank',
              detected_bank_id: 'unknown',
              user_bank_guess: 'Akbank',
              contact_info: '@arkadas',
            },
          ],
        }),
      });

    const code = await runTelemetryAdmin(['status', '--days', '7'], {
      baseUrl: 'https://worker.example.dev',
      adminToken: 'secret',
      fetchFn: mockFetch as unknown as typeof fetch,
      log: (l) => logs.push(l),
    });

    expect(code).toBe(0);
    const out = logs.join('\n');
    expect(out).toContain('garanti');
    expect(out).toContain('%90');
    expect(out).toContain('#rep-1');
    expect(out).toContain('@arkadas');
  });

  it('resolves pending reports and prints manual contacts', async () => {
    const logs: string[] = [];
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        resolvedCount: 1,
        emailedCount: 0,
        notifiedEmails: [],
        manualContacts: [{ id: 'rep-1', contactInfo: '@arkadas', contactType: 'telegram' }],
      }),
    });

    const code = await runTelemetryAdmin(['resolve', '--bank', 'Akbank', '--notify'], {
      baseUrl: 'https://worker.example.dev',
      adminToken: 'secret',
      fetchFn: mockFetch as unknown as typeof fetch,
      log: (l) => logs.push(l),
    });

    expect(code).toBe(0);
    expect(logs.join('\n')).toContain('@arkadas');
  });
});
