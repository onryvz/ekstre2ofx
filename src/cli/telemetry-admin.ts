import * as fs from 'fs';
import * as path from 'path';
import { pathToFileURL } from 'url';
import dotenv from 'dotenv';

dotenv.config();

export interface TelemetryAdminDeps {
  baseUrl?: string;
  adminToken?: string;
  fetchFn?: typeof globalThis.fetch;
  log?: (line: string) => void;
  writeFile?: (filePath: string, content: string) => void;
}

export async function runTelemetryAdmin(
  argv: string[],
  deps: TelemetryAdminDeps = {}
): Promise<number> {
  const baseUrl = (deps.baseUrl ?? process.env.EKSTRE2OFX_TELEMETRY_URL ?? '').replace(/\/+$/, '');
  const adminToken = deps.adminToken ?? process.env.EKSTRE2OFX_ADMIN_TOKEN ?? '';
  const fetchFn = deps.fetchFn ?? globalThis.fetch;
  const log = deps.log ?? ((line: string) => console.log(line));
  const writeFile =
    deps.writeFile ?? ((filePath: string, content: string) => fs.writeFileSync(filePath, content, 'utf-8'));

  if (!baseUrl || !adminToken) {
    log(
      'Hata: EKSTRE2OFX_TELEMETRY_URL ve EKSTRE2OFX_ADMIN_TOKEN ortam değişkenlerini (.env içinde) tanımlayın.'
    );
    return 1;
  }

  const command = argv[0] || 'status';
  const headers = {
    Authorization: `Bearer ${adminToken}`,
    'Content-Type': 'application/json',
  };

  if (command === 'status') {
    const daysIdx = argv.indexOf('--days');
    const days = daysIdx !== -1 && argv[daysIdx + 1] ? argv[daysIdx + 1] : '7';

    const [statsRes, reportsRes] = await Promise.all([
      fetchFn(`${baseUrl}/api/admin/stats?days=${encodeURIComponent(days)}`, { headers }),
      fetchFn(`${baseUrl}/api/admin/reports?status=pending`, { headers }),
    ]);

    if (!statsRes.ok || !reportsRes.ok) {
      log(`API hatası: stats=${statsRes.status}, reports=${reportsRes.status}`);
      return 1;
    }

    const stats = (await statsRes.json()) as {
      days: number;
      pendingReports: number;
      banks: Array<{
        bankId: string;
        total: number;
        ok: number;
        successRate: number;
        issues: Record<string, number>;
      }>;
    };
    const reports = (await reportsRes.json()) as {
      reports: Array<{
        id: string;
        created_at: string;
        failure_type: string;
        detected_bank_id: string;
        user_bank_guess: string | null;
        contact_info: string | null;
      }>;
    };

    log(`=== ekstre2ofx Telemetri Özeti (Son ${stats.days} Gün) ===`);
    log(`Bekleyen Rapor Sayısı: ${stats.pendingReports}`);
    if (stats.banks.length === 0) {
      log('Henüz sağlık pingi yok.');
    } else {
      for (const b of stats.banks) {
        const issueStr = Object.entries(b.issues)
          .map(([k, v]) => `${k}:${v}`)
          .join(', ');
        log(
          `- ${b.bankId.padEnd(14)} | Toplam: ${b.total} | Başarı: %${b.successRate}${issueStr ? ` | Sorunlar: ${issueStr}` : ''}`
        );
      }
    }

    if (reports.reports.length > 0) {
      log('\n--- Bekleyen Kullanıcı Raporları ---');
      for (const r of reports.reports) {
        log(
          `#${r.id} | ${r.failure_type} | ${r.detected_bank_id}${r.user_bank_guess ? ` (${r.user_bank_guess})` : ''} | İletişim: ${r.contact_info || '-'} | ${r.created_at}`
        );
      }
    }
    return 0;
  }

  if (command === 'download') {
    const reportId = argv[1];
    if (!reportId) {
      log('Kullanım: telemetry:download <reportId> [ciktiYolu.json]');
      return 1;
    }

    const res = await fetchFn(`${baseUrl}/api/admin/reports/${encodeURIComponent(reportId)}`, {
      headers,
    });
    if (!res.ok) {
      log(`Rapor indirilemedi (${res.status}).`);
      return 1;
    }

    const data = (await res.json()) as {
      report: { id: string; detected_bank_id: string; layout_json: string };
    };
    const outPath =
      argv[2] || path.resolve(process.cwd(), `${data.report.detected_bank_id}-${data.report.id}.anonim-sablon.json`);
    writeFile(outPath, data.report.layout_json);
    log(`Kaydedildi: ${outPath}`);
    return 0;
  }

  if (command === 'resolve') {
    const idIdx = argv.indexOf('--id');
    const bankIdx = argv.indexOf('--bank');
    const id = idIdx !== -1 ? argv[idIdx + 1] : undefined;
    const bank = bankIdx !== -1 ? argv[bankIdx + 1] : undefined;
    const notify = argv.includes('--notify');
    const dryRun = argv.includes('--dry-run');

    if (!id && !bank) {
      log('Kullanım: telemetry:resolve (--id <reportId> | --bank <banka>) [--notify] [--dry-run]');
      return 1;
    }

    const res = await fetchFn(`${baseUrl}/api/admin/resolve`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ id, bank, notify, dryRun }),
    });
    if (!res.ok) {
      log(`Çözümleme hatası (${res.status}).`);
      return 1;
    }

    const data = (await res.json()) as {
      dryRun?: boolean;
      count?: number;
      resolvedCount?: number;
      emailedCount?: number;
      notifiedEmails?: string[];
      manualContacts?: Array<{ id: string; contactInfo: string; contactType: string | null }>;
      targets?: Array<{ id: string; contact_info: string | null }>;
    };

    if (data.dryRun) {
      log(`[DRY-RUN] Etkilenecek rapor sayısı: ${data.count}`);
      for (const t of data.targets || []) {
        log(`- #${t.id} | İletişim: ${t.contact_info || '-'}`);
      }
      return 0;
    }

    log(`Çözüldü: ${data.resolvedCount} rapor | Otomatik E-posta: ${data.emailedCount}`);
    if (data.manualContacts && data.manualContacts.length > 0) {
      log('\nManuel dönüş yapılacak kişiler:');
      for (const c of data.manualContacts) {
        log(`- #${c.id}: ${c.contactInfo} (${c.contactType || 'other'})`);
      }
      log(
        '\nÖrnek mesaj: "Merhaba, ekstre2ofx üzerinde bildirdiğiniz banka desteği güncellendi! https://onryvz.github.io/ekstre2ofx/ üzerinden tekrar deneyebilirsiniz."'
      );
    }
    return 0;
  }

  log(`Bilinmeyen komut: ${command}`);
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runTelemetryAdmin(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
