import { describe, it, expect, vi, beforeEach } from 'vitest';
import worker from './index.js';
import { D1DatabaseLike, ExecutionContextLike, WorkerEnv } from './env.js';

function createMockDb(initialEventsCount = 0) {
  const events: Array<unknown[]> = [];
  const reports: Array<{ id: string; contact_info: string | null; contact_type: string | null; detected_bank_id: string; user_bank_guess: string | null; status: string }> = [];

  const db: D1DatabaseLike = {
    prepare(sql: string) {
      let args: unknown[] = [];
      return {
        bind(...params: unknown[]) {
          args = params;
          return this;
        },
        async run() {
          if (sql.includes('INSERT INTO telemetry_events')) {
            events.push(args);
          } else if (sql.includes('INSERT INTO reports')) {
            reports.push({
              id: String(args[0]),
              detected_bank_id: String(args[3]),
              user_bank_guess: args[5] ? String(args[5]) : null,
              contact_info: args[6] ? String(args[6]) : null,
              contact_type: args[7] ? String(args[7]) : null,
              status: 'pending',
            });
          } else if (sql.includes('UPDATE reports SET status')) {
            const id = String(args[1]);
            const target = reports.find((r) => r.id === id);
            if (target) target.status = 'resolved';
          }
          return { success: true };
        },
        async first<T>() {
          if (sql.includes('FROM telemetry_events')) {
            return { cnt: initialEventsCount } as T;
          }
          if (sql.includes("WHERE status = 'pending'")) {
            return { cnt: reports.filter((r) => r.status === 'pending').length } as T;
          }
          return null;
        },
        async all<T>() {
          if (sql.includes('FROM reports')) {
            return { results: reports.filter((r) => r.status === 'pending') as unknown as T[] };
          }
          return { results: [] as T[] };
        },
      };
    },
  };

  return { db, events, reports };
}

describe('Cloudflare Worker telemetry handler', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('stores health ping and triggers Telegram alert for known bank breakage outside cooldown', async () => {
    const { db, events } = createMockDb(0);
    const waitPromises: Promise<unknown>[] = [];
    const ctx: ExecutionContextLike = { waitUntil: (p) => waitPromises.push(p) };
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));

    const env: WorkerEnv = {
      DB: db,
      ALLOWED_ORIGIN: 'https://onryvz.github.io',
      TELEGRAM_BOT_TOKEN: 'bot-token',
      TELEGRAM_CHAT_ID: '12345',
    };

    const req = new Request('https://worker.dev/api/telemetry/ping', {
      method: 'POST',
      headers: { Origin: 'https://onryvz.github.io', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventType: 'parse_health',
        bankId: 'garanti',
        accountType: 'credit_card',
        status: 'empty_transactions',
        txCount: 0,
        appVersion: '1.1.0',
      }),
    });

    const res = await worker.fetch(req, env, ctx);
    await Promise.all(waitPromises);

    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://onryvz.github.io');
    expect(events).toHaveLength(1);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][0]).toContain('/sendMessage');
  });

  it('stores diagnostic report and sends Telegram message + document', async () => {
    const { db, reports } = createMockDb();
    const waitPromises: Promise<unknown>[] = [];
    const ctx: ExecutionContextLike = { waitUntil: (p) => waitPromises.push(p) };
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));

    const env: WorkerEnv = {
      DB: db,
      ALLOWED_ORIGIN: 'https://onryvz.github.io',
      TELEGRAM_BOT_TOKEN: 'bot-token',
      TELEGRAM_CHAT_ID: '12345',
    };

    const req = new Request('https://worker.dev/api/telemetry/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        failureType: 'unknown_bank',
        detectedBankId: 'unknown',
        userBankGuess: 'Akbank',
        contactInfo: 'test@example.com',
        appVersion: '1.1.0',
        anonymizedLayout: { schemaVersion: 1, words: [] },
      }),
    });

    const res = await worker.fetch(req, env, ctx);
    await Promise.all(waitPromises);
    const data = (await res.json()) as { ok: boolean; reportId: string };

    expect(res.status).toBe(200);
    expect(data.ok).toBe(true);
    expect(reports).toHaveLength(1);
    expect(reports[0].contact_type).toBe('email');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy.mock.calls[1][0]).toContain('/sendDocument');
  });

  it('rejects unauthorized admin requests and resolves pending reports with Bearer token', async () => {
    const { db, reports } = createMockDb();
    reports.push({
      id: 'rep-1',
      detected_bank_id: 'unknown',
      user_bank_guess: 'Akbank',
      contact_info: '@arkadas',
      contact_type: 'telegram',
      status: 'pending',
    });

    const env: WorkerEnv = {
      DB: db,
      ALLOWED_ORIGIN: 'https://onryvz.github.io',
      ADMIN_TOKEN: 'super-secret-token',
    };
    const ctx: ExecutionContextLike = { waitUntil: () => {} };

    const unauthRes = await worker.fetch(
      new Request('https://worker.dev/api/admin/reports'),
      env,
      ctx
    );
    expect(unauthRes.status).toBe(401);

    const resolveRes = await worker.fetch(
      new Request('https://worker.dev/api/admin/resolve', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer super-secret-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ bank: 'Akbank' }),
      }),
      env,
      ctx
    );
    const body = (await resolveRes.json()) as {
      ok: boolean;
      resolvedCount: number;
      manualContacts: Array<{ contactInfo: string }>;
    };

    expect(resolveRes.status).toBe(200);
    expect(body.resolvedCount).toBe(1);
    expect(body.manualContacts[0].contactInfo).toBe('@arkadas');
    expect(reports[0].status).toBe('resolved');
  });
});
