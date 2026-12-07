import { buildCorsHeaders, verifyAdminToken } from './auth.js';
import { ExecutionContextLike, WorkerEnv } from './env.js';
import {
  handleAdminReportDownload,
  handleAdminReportsList,
  handleAdminResolve,
  handleAdminStats,
} from './admin.js';
import { sendTelegramReportWithDocument, sendTelegramText } from './telegram.js';

const MAX_PING_BYTES = 4 * 1024;
const MAX_REPORT_BYTES = 512 * 1024;
const ALLOWED_STATUSES = new Set([
  'ok',
  'unknown_bank',
  'known_bank_parse_failed',
  'empty_transactions',
  'total_mismatch',
]);

function withCors(res: Response, corsHeaders: Record<string, string>): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(corsHeaders)) {
    headers.set(k, v);
  }
  return new Response(res.body, { status: res.status, headers });
}

function classifyContactType(contact: string | undefined): 'email' | 'telegram' | 'other' | null {
  if (!contact) return null;
  const trimmed = contact.trim();
  if (!trimmed) return null;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return 'email';
  if (trimmed.startsWith('@')) return 'telegram';
  return 'other';
}

async function handlePing(
  request: Request,
  env: WorkerEnv,
  ctx: ExecutionContextLike
): Promise<Response> {
  const raw = await request.text();
  if (raw.length > MAX_PING_BYTES) {
    return Response.json({ ok: false, error: 'Payload too large' }, { status: 413 });
  }

  const body = JSON.parse(raw) as {
    eventType?: string;
    bankId?: string;
    accountType?: string;
    status?: string;
    txCount?: number;
    diffAmount?: number;
    appVersion?: string;
    errorCode?: string;
  };

  if (body.eventType !== 'parse_health' || !body.bankId || !body.status || !ALLOWED_STATUSES.has(body.status)) {
    return Response.json({ ok: false, error: 'Invalid ping payload' }, { status: 400 });
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO telemetry_events (id, created_at, bank_id, account_type, status, tx_count, diff_amount, app_version, error_code)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      now,
      body.bankId.slice(0, 40),
      body.accountType?.slice(0, 20) ?? null,
      body.status,
      Number.isFinite(body.txCount) ? body.txCount : 0,
      Number.isFinite(body.diffAmount) ? body.diffAmount : 0,
      (body.appVersion || 'unknown').slice(0, 20),
      body.errorCode?.slice(0, 50) ?? null
    )
    .run();

  const isKnownBreakage =
    body.bankId !== 'unknown' &&
    (body.status === 'known_bank_parse_failed' || body.status === 'empty_transactions');

  if (isKnownBreakage) {
    const cooldownSince = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const recent = await env.DB.prepare(
      `SELECT COUNT(*) as cnt FROM telemetry_events
       WHERE bank_id = ? AND status = ? AND created_at >= ? AND id != ?`
    )
      .bind(body.bankId, body.status, cooldownSince, id)
      .first<{ cnt: number }>();

    if (!recent || recent.cnt === 0) {
      const msg = [
        `🚨 ekstre2ofx Format Uyarısı`,
        `Banka: ${body.bankId} (${body.accountType || '-'})`,
        `Durum: ${body.status}`,
        `Sürüm: ${body.appVersion || '-'}`,
        `Zaman: ${now}`,
      ].join('\n');
      ctx.waitUntil(sendTelegramText(env, msg));
    }
  }

  return Response.json({ ok: true, id });
}

async function handleReport(
  request: Request,
  env: WorkerEnv,
  ctx: ExecutionContextLike
): Promise<Response> {
  const raw = await request.text();
  if (raw.length > MAX_REPORT_BYTES) {
    return Response.json({ ok: false, error: 'Report payload too large' }, { status: 413 });
  }

  const body = JSON.parse(raw) as {
    failureType?: string;
    detectedBankId?: string;
    accountType?: string;
    userBankGuess?: string;
    contactInfo?: string;
    userNote?: string;
    appVersion?: string;
    anonymizedLayout?: Record<string, unknown>;
  };

  if (!body.failureType || !body.detectedBankId || !body.anonymizedLayout) {
    return Response.json({ ok: false, error: 'Missing required report fields' }, { status: 400 });
  }

  const reportId = crypto.randomUUID().slice(0, 12);
  const now = new Date().toISOString();
  const contactInfo = body.contactInfo?.trim().slice(0, 120) || null;
  const contactType = classifyContactType(contactInfo ?? undefined);
  const layoutStr = JSON.stringify(body.anonymizedLayout, null, 2);

  await env.DB.prepare(
    `INSERT INTO reports (id, created_at, status, failure_type, detected_bank_id, account_type,
                          user_bank_guess, contact_info, contact_type, user_note, app_version, layout_json)
     VALUES (?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      reportId,
      now,
      body.failureType.slice(0, 40),
      body.detectedBankId.slice(0, 40),
      body.accountType?.slice(0, 20) ?? null,
      body.userBankGuess?.trim().slice(0, 80) ?? null,
      contactInfo,
      contactType,
      body.userNote?.trim().slice(0, 500) ?? null,
      (body.appVersion || 'unknown').slice(0, 20),
      layoutStr
    )
    .run();

  const summaryLines = [
    `📩 Yeni ekstre2ofx Raporu (#${reportId})`,
    `Tip: ${body.failureType}`,
    `Algılanan Banka: ${body.detectedBankId}`,
    body.userBankGuess ? `Kullanıcı Tahmini: ${body.userBankGuess}` : null,
    contactInfo ? `İletişim: ${contactInfo}` : null,
    body.userNote ? `Not: ${body.userNote}` : null,
    `Sürüm: ${body.appVersion || '-'}`,
  ]
    .filter(Boolean)
    .join('\n');

  const safeBank = body.detectedBankId.replace(/[^a-z0-9_-]/gi, '');
  ctx.waitUntil(
    sendTelegramReportWithDocument(
      env,
      summaryLines,
      `${safeBank || 'unknown'}-${reportId}.anonim-sablon.json`,
      layoutStr
    )
  );

  return Response.json({ ok: true, reportId });
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: ExecutionContextLike): Promise<Response> {
    const cors = buildCorsHeaders(request, env.ALLOWED_ORIGIN || 'https://onryvz.github.io');

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);
    try {
      if (request.method === 'GET' && url.pathname === '/health') {
        return withCors(Response.json({ ok: true, service: 'ekstre2ofx-telemetry' }), cors);
      }

      if (request.method === 'POST' && url.pathname === '/api/telemetry/ping') {
        return withCors(await handlePing(request, env, ctx), cors);
      }

      if (request.method === 'POST' && url.pathname === '/api/telemetry/report') {
        return withCors(await handleReport(request, env, ctx), cors);
      }

      if (url.pathname.startsWith('/api/admin/')) {
        const authorized = await verifyAdminToken(request, env.ADMIN_TOKEN);
        if (!authorized) {
          return withCors(Response.json({ ok: false, error: 'Unauthorized' }, { status: 401 }), cors);
        }

        if (request.method === 'GET' && url.pathname === '/api/admin/stats') {
          return withCors(await handleAdminStats(env, url), cors);
        }
        if (request.method === 'GET' && url.pathname === '/api/admin/reports') {
          return withCors(await handleAdminReportsList(env, url), cors);
        }
        if (request.method === 'GET' && url.pathname.startsWith('/api/admin/reports/')) {
          const id = url.pathname.slice('/api/admin/reports/'.length);
          return withCors(await handleAdminReportDownload(env, id), cors);
        }
        if (request.method === 'POST' && url.pathname === '/api/admin/resolve') {
          return withCors(await handleAdminResolve(env, request), cors);
        }
      }

      return withCors(Response.json({ ok: false, error: 'Not found' }, { status: 404 }), cors);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      console.error(JSON.stringify({ message: 'worker unhandled error', error: msg, path: url.pathname }));
      return withCors(Response.json({ ok: false, error: 'Internal server error' }, { status: 500 }), cors);
    }
  },
};
