import { WorkerEnv } from './env.js';

interface StatRow {
  bank_id: string;
  status: string;
  cnt: number;
}

interface ReportSummaryRow {
  id: string;
  created_at: string;
  status: string;
  failure_type: string;
  detected_bank_id: string;
  account_type: string | null;
  user_bank_guess: string | null;
  contact_info: string | null;
  contact_type: string | null;
  user_note: string | null;
  app_version: string;
  notified_at: string | null;
}

export async function handleAdminStats(env: WorkerEnv, url: URL): Promise<Response> {
  const rawDays = Number(url.searchParams.get('days') || '7');
  const days = Number.isFinite(rawDays) && rawDays > 0 && rawDays <= 90 ? Math.floor(rawDays) : 7;
  const sinceIso = new Date(Date.now() - days * 86400 * 1000).toISOString();

  const statsRes = await env.DB.prepare(
    `SELECT bank_id, status, COUNT(*) as cnt
     FROM telemetry_events
     WHERE created_at >= ?
     GROUP BY bank_id, status
     ORDER BY bank_id ASC`
  )
    .bind(sinceIso)
    .all<StatRow>();

  const pendingRes = await env.DB.prepare(
    `SELECT COUNT(*) as cnt FROM reports WHERE status = 'pending'`
  ).first<{ cnt: number }>();

  const byBank: Record<string, { total: number; ok: number; issues: Record<string, number> }> = {};
  for (const row of statsRes.results) {
    if (!byBank[row.bank_id]) {
      byBank[row.bank_id] = { total: 0, ok: 0, issues: {} };
    }
    byBank[row.bank_id].total += row.cnt;
    if (row.status === 'ok') {
      byBank[row.bank_id].ok += row.cnt;
    } else {
      byBank[row.bank_id].issues[row.status] = (byBank[row.bank_id].issues[row.status] || 0) + row.cnt;
    }
  }

  return Response.json({
    ok: true,
    days,
    since: sinceIso,
    pendingReports: pendingRes?.cnt ?? 0,
    banks: Object.entries(byBank).map(([bankId, s]) => ({
      bankId,
      total: s.total,
      ok: s.ok,
      successRate: s.total > 0 ? Math.round((s.ok / s.total) * 1000) / 10 : 0,
      issues: s.issues,
    })),
  });
}

export async function handleAdminReportsList(env: WorkerEnv, url: URL): Promise<Response> {
  const status = url.searchParams.get('status') || 'pending';
  const bank = url.searchParams.get('bank')?.trim();

  const query = bank
    ? `SELECT id, created_at, status, failure_type, detected_bank_id, account_type,
              user_bank_guess, contact_info, contact_type, user_note, app_version, notified_at
       FROM reports
       WHERE status = ? AND (detected_bank_id = ? OR LOWER(COALESCE(user_bank_guess, '')) LIKE ?)
       ORDER BY created_at DESC LIMIT 100`
    : `SELECT id, created_at, status, failure_type, detected_bank_id, account_type,
              user_bank_guess, contact_info, contact_type, user_note, app_version, notified_at
       FROM reports
       WHERE status = ?
       ORDER BY created_at DESC LIMIT 100`;

  const stmt = bank
    ? env.DB.prepare(query).bind(status, bank, `%${bank.toLowerCase()}%`)
    : env.DB.prepare(query).bind(status);

  const rows = await stmt.all<ReportSummaryRow>();
  return Response.json({ ok: true, reports: rows.results });
}

export async function handleAdminReportDownload(env: WorkerEnv, reportId: string): Promise<Response> {
  const row = await env.DB.prepare(
    `SELECT id, created_at, status, failure_type, detected_bank_id, user_bank_guess, contact_info, user_note, layout_json
     FROM reports WHERE id = ?`
  )
    .bind(reportId)
    .first<ReportSummaryRow & { layout_json: string }>();

  if (!row) {
    return Response.json({ ok: false, error: 'Report not found' }, { status: 404 });
  }
  return Response.json({ ok: true, report: row });
}

export async function handleAdminResolve(env: WorkerEnv, request: Request): Promise<Response> {
  const body = (await request.json()) as {
    id?: string;
    bank?: string;
    notify?: boolean;
    dryRun?: boolean;
    message?: string;
  };

  if (!body.id && !body.bank) {
    return Response.json({ ok: false, error: 'Provide id or bank filter' }, { status: 400 });
  }

  const rowsRes = body.id
    ? await env.DB.prepare(
        `SELECT id, detected_bank_id, user_bank_guess, contact_info, contact_type
         FROM reports WHERE id = ? AND status = 'pending'`
      )
        .bind(body.id)
        .all<ReportSummaryRow>()
    : await env.DB.prepare(
        `SELECT id, detected_bank_id, user_bank_guess, contact_info, contact_type
         FROM reports
         WHERE status = 'pending' AND (detected_bank_id = ? OR LOWER(COALESCE(user_bank_guess, '')) LIKE ?)`
      )
        .bind(body.bank!, `%${body.bank!.toLowerCase()}%`)
        .all<ReportSummaryRow>();

  const targets = rowsRes.results;
  if (body.dryRun) {
    return Response.json({ ok: true, dryRun: true, count: targets.length, targets });
  }

  const now = new Date().toISOString();
  const notifiedEmails: string[] = [];
  const manualContacts: Array<{ id: string; contactInfo: string; contactType: string | null }> = [];
  const canEmail = Boolean(body.notify && env.RESEND_API_KEY && env.RESEND_FROM_EMAIL);

  for (const item of targets) {
    let wasNotified = false;
    if (canEmail && item.contact_type === 'email' && item.contact_info) {
      const bankLabel = item.user_bank_guess || item.detected_bank_id;
      const emailText =
        body.message ||
        `Merhaba,\n\nPaylaştığınız ${bankLabel} ekstre desteği/düzeltmesi ekstre2ofx üzerine eklendi. https://onryvz.github.io/ekstre2ofx/ adresinden tekrar deneyebilirsiniz.\n\nTeşekkürler!`;

      const mailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: env.RESEND_FROM_EMAIL,
          to: [item.contact_info],
          subject: `ekstre2ofx Güncellemesi: ${bankLabel} desteği hazır`,
          text: emailText,
        }),
      });
      if (mailRes.ok) {
        wasNotified = true;
        notifiedEmails.push(item.contact_info);
      }
    }

    if (!wasNotified && item.contact_info) {
      manualContacts.push({
        id: item.id,
        contactInfo: item.contact_info,
        contactType: item.contact_type,
      });
    }

    await env.DB.prepare(`UPDATE reports SET status = 'resolved', notified_at = ? WHERE id = ?`)
      .bind(wasNotified ? now : null, item.id)
      .run();
  }

  return Response.json({
    ok: true,
    resolvedCount: targets.length,
    emailedCount: notifiedEmails.length,
    notifiedEmails,
    manualContacts,
  });
}
