import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { zipSync, strToU8 } from 'fflate';
import { Ekstre2OfxConfig } from '../core/types.js';
import { AnonymizedLayoutExport } from '../core/anonymizer.js';
import {
  BrowserProcessResult,
  BrowserProcessSuccess,
  createAnonymizedLayoutFromBytes,
  processStatementBytes,
} from '../core/browser-pipeline.js';
import { buildPingFromResult, sendHealthPing } from '../core/telemetry-client.js';
import { ReportModalController } from './report-modal.js';

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.1.0';
const BUILD_SHA = typeof __BUILD_SHA__ !== 'undefined' ? __BUILD_SHA__ : '';
const TELEMETRY_URL = import.meta.env.VITE_TELEMETRY_URL;
const TELEMETRY_PREF_KEY = 'ekstre2ofx_telemetry_ping';

interface ProcessedEntry {
  bytes: Uint8Array;
  result: BrowserProcessResult;
}

const dropZone = document.getElementById('drop-zone') as HTMLElement;
const fileInput = document.getElementById('file-input') as HTMLInputElement;
const optFormat = document.getElementById('opt-format') as HTMLSelectElement;
const optSkipPayments = document.getElementById('opt-skip-payments') as HTMLInputElement;
const optKeepRefunds = document.getElementById('opt-keep-refunds') as HTMLInputElement;
const optTelemetryPing = document.getElementById('opt-telemetry-ping') as HTMLInputElement;
const optConfigFile = document.getElementById('opt-config-file') as HTMLInputElement;
const bulkActions = document.getElementById('bulk-actions') as HTMLElement;
const bulkSummary = document.getElementById('bulk-summary') as HTMLElement;
const btnDownloadZip = document.getElementById('btn-download-zip') as HTMLButtonElement;
const btnClear = document.getElementById('btn-clear') as HTMLButtonElement;
const resultsEl = document.getElementById('results') as HTMLElement;
const appVersionEl = document.getElementById('app-version');
if (appVersionEl) {
  appVersionEl.textContent = BUILD_SHA ? `• v${APP_VERSION} (${BUILD_SHA})` : `• v${APP_VERSION}`;
}
const reportModal = new ReportModalController();

let loadedConfig: Ekstre2OfxConfig = {};
let currentEntries: ProcessedEntry[] = [];

const savedPingPref = localStorage.getItem(TELEMETRY_PREF_KEY);
if (savedPingPref === 'false') {
  optTelemetryPing.checked = false;
}
optTelemetryPing.addEventListener('change', () => {
  localStorage.setItem(TELEMETRY_PREF_KEY, String(optTelemetryPing.checked));
});

optConfigFile.addEventListener('change', async () => {
  const file = optConfigFile.files?.[0];
  if (!file) {
    loadedConfig = {};
    return;
  }
  try {
    loadedConfig = JSON.parse(await file.text()) as Ekstre2OfxConfig;
  } catch {
    alert('Konfigürasyon JSON dosyası okunamadı.');
    loadedConfig = {};
  }
});

dropZone.addEventListener('click', () => fileInput.click());
dropZone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    fileInput.click();
  }
});

dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropZone.classList.add('drag-over');
});
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('drag-over');
  if (e.dataTransfer?.files?.length) {
    void handleFiles(e.dataTransfer.files);
  }
});

fileInput.addEventListener('change', () => {
  if (fileInput.files?.length) {
    void handleFiles(fileInput.files);
    fileInput.value = '';
  }
});

btnClear.addEventListener('click', () => {
  currentEntries = [];
  renderResults();
});

btnDownloadZip.addEventListener('click', () => {
  const format = optFormat.value;
  const successes = currentEntries
    .map((e) => e.result)
    .filter((r): r is BrowserProcessSuccess => r.ok);
  if (successes.length === 0) return;

  const filesMap: Record<string, Uint8Array> = {};
  for (const item of successes) {
    if (format === 'ofx' || format === 'both') {
      filesMap[`${item.baseName}.ofx`] = strToU8(item.ofxContent);
    }
    if (format === 'csv' || format === 'both') {
      filesMap[`${item.baseName}.csv`] = strToU8(item.csvContent);
    }
  }

  const zipped = zipSync(filesMap);
  downloadBlob(
    new Blob([new Uint8Array(zipped)], { type: 'application/zip' }),
    'ekstre2ofx-ciktilar.zip'
  );
});

async function handleFiles(fileList: FileList): Promise<void> {
  const files = Array.from(fileList);
  for (const file of files) {
    const buffer = new Uint8Array(await file.arrayBuffer());
    const result = await processStatementBytes(buffer, file.name, {
      skipPayments: optSkipPayments.checked,
      keepRefundPairs: optKeepRefunds.checked,
      config: loadedConfig,
    });
    currentEntries.push({ bytes: buffer, result });

    const ping = buildPingFromResult(result, APP_VERSION);
    if (ping) {
      void sendHealthPing(TELEMETRY_URL, ping, optTelemetryPing.checked);
    }
  }
  renderResults();
}

function renderResults(): void {
  resultsEl.innerHTML = '';
  const successes = currentEntries
    .map((e) => e.result)
    .filter((r): r is BrowserProcessSuccess => r.ok);

  if (currentEntries.length === 0) {
    bulkActions.classList.add('hidden');
    return;
  }

  bulkActions.classList.remove('hidden');
  bulkSummary.textContent = `${successes.length} / ${currentEntries.length} ekstre dönüştürüldü`;
  btnDownloadZip.disabled = successes.length === 0;

  for (const entry of currentEntries) {
    resultsEl.appendChild(
      entry.result.ok ? buildSuccessCard(entry.result, entry.bytes) : buildErrorCard(entry.result)
    );
  }
}

function buildSuccessCard(res: BrowserProcessSuccess, rawBytes: Uint8Array): HTMLElement {
  const card = document.createElement('article');
  card.className = 'card';

  const { summary, transactions } = res.parseResult;
  const format = optFormat.value;
  const bankLabel = res.detected.accountName || res.detected.bankId;
  const period = summary.statementDate || '-';
  const metricText =
    summary.accountType === 'checking'
      ? `Kapanış: ${fmtTl(summary.closingBalance ?? 0)}`
      : `Dönem Harcama: ${fmtTl(summary.totalSpending ?? 0)}`;
  const isMismatch = res.consistency.status === 'mismatch';
  const tagClass = isMismatch ? 'warn' : 'ok';
  const tagText = isMismatch ? 'Tutar Farkı' : 'Hazır';

  card.innerHTML = `
    <div class="card-header">
      <div>
        <div class="card-title">${escapeHtml(res.fileName)}</div>
        <div class="card-meta">${escapeHtml(bankLabel)} • Dönem: ${escapeHtml(period)} • ${transactions.length} işlem • ${metricText}</div>
      </div>
      <span class="tag ${tagClass}">${tagText}</span>
    </div>
    <div class="card-actions"></div>
  `;

  if (isMismatch) {
    const banner = document.createElement('div');
    banner.className = 'mismatch-banner';
    banner.textContent = `⚠️ ${res.consistency.note || 'Toplam tutar farkı tespit edildi.'} (Fark: ${fmtTl(res.consistency.diffAmount ?? 0)})`;
    card.appendChild(banner);
  }

  const actions = card.querySelector('.card-actions') as HTMLElement;

  if (format === 'ofx' || format === 'both') {
    const btnOfx = document.createElement('button');
    btnOfx.className = 'btn btn-primary';
    btnOfx.textContent = `⬇ ${res.baseName}.ofx`;
    btnOfx.onclick = () =>
      downloadBlob(new Blob([res.ofxContent], { type: 'application/x-ofx' }), `${res.baseName}.ofx`);
    actions.appendChild(btnOfx);
  }

  if (format === 'csv' || format === 'both') {
    const btnCsv = document.createElement('button');
    btnCsv.className = 'btn';
    btnCsv.textContent = `⬇ ${res.baseName}.csv`;
    btnCsv.onclick = () =>
      downloadBlob(
        new Blob([res.csvContent], { type: 'text/csv;charset=utf-8' }),
        `${res.baseName}.csv`
      );
    actions.appendChild(btnCsv);
  }

  const btnReport = document.createElement('button');
  btnReport.className = isMismatch ? 'btn btn-primary' : 'btn btn-ghost';
  btnReport.textContent = isMismatch ? '📨 Fark / Sorun Bildir' : '🐛 Sorun Bildir';
  btnReport.onclick = async () => {
    const layout =
      res.anonymizedLayout ??
      (await createAnonymizedLayoutFromBytes(rawBytes, res.detected.bankId));
    reportModal.open({
      fileName: res.fileName,
      failureType: isMismatch ? 'total_mismatch' : 'user_reported',
      detectedBankId: res.detected.bankId,
      accountType: res.detected.accountType,
      appVersion: APP_VERSION,
      anonymizedLayout: layout,
      telemetryUrl: TELEMETRY_URL,
      onDownloadJson: downloadAnonymizedJson,
    });
  };
  actions.appendChild(btnReport);

  card.appendChild(buildReportDetails(res));
  return card;
}

function buildReportDetails(res: BrowserProcessSuccess): HTMLElement {
  const { summary, transactions, eliminatedPairs } = res.parseResult;
  const details = document.createElement('details');
  details.className = 'report-details';
  details.open = true;

  const stats: Array<{ label: string; value: string }> = [];
  if (summary.accountType === 'checking') {
    if (summary.openingBalance !== undefined) {
      stats.push({ label: 'Açılış Bakiyesi', value: fmtTl(summary.openingBalance) });
    }
    if (summary.totalInflow !== undefined) {
      stats.push({ label: 'Toplam Giriş', value: `+${fmtTl(summary.totalInflow)}` });
    }
    if (summary.totalOutflow !== undefined) {
      stats.push({ label: 'Toplam Çıkış', value: `-${fmtTl(summary.totalOutflow)}` });
    }
    if (summary.closingBalance !== undefined) {
      stats.push({ label: 'Kapanış Bakiyesi', value: fmtTl(summary.closingBalance) });
    }
  } else {
    if (summary.dueDate) stats.push({ label: 'Son Ödeme', value: summary.dueDate });
    if (summary.periodDebt !== undefined) {
      stats.push({ label: 'Dönem Borcu', value: fmtTl(summary.periodDebt) });
    }
    if (summary.totalSpending !== undefined) {
      stats.push({ label: 'Dönem Harcama', value: fmtTl(summary.totalSpending) });
    }
    if (summary.totalPayments !== undefined) {
      stats.push({ label: 'Ödemeler', value: fmtTl(summary.totalPayments) });
    }
  }
  if (eliminatedPairs && eliminatedPairs.length > 0) {
    stats.push({ label: 'Elenen İade Çifti', value: `${eliminatedPairs.length} çift` });
  }

  const statsHtml = stats
    .map(
      (s) =>
        `<div class="stat-box"><div class="stat-label">${escapeHtml(s.label)}</div><div class="stat-value">${escapeHtml(s.value)}</div></div>`
    )
    .join('');

  const cardTotalsHtml =
    summary.cardTotals && Object.keys(summary.cardTotals).length > 0
      ? `<p class="card-meta"><strong>Kart Kırılımı:</strong> ${Object.entries(summary.cardTotals)
          .map(([c, v]) => `${escapeHtml(c)}: ${escapeHtml(fmtTl(v))}`)
          .join(' • ')}</p>`
      : '';

  const rowsHtml = transactions
    .map((tx) => {
      const cls = tx.amount < 0 ? 'amt-neg' : 'amt-pos';
      return `<tr><td>${escapeHtml(tx.date)}</td><td>${escapeHtml(tx.cleanPayee)}</td><td>${escapeHtml(tx.notes)}</td><td class="num ${cls}">${escapeHtml(fmtTl(tx.amount))}</td></tr>`;
    })
    .join('');

  details.innerHTML = `
    <summary>📊 Ekstre Raporu (${transactions.length} işlem)</summary>
    <div class="report-grid">${statsHtml}</div>
    ${cardTotalsHtml}
    <div class="tx-table-wrap">
      <table class="tx-table">
        <thead><tr><th>Tarih</th><th>Alacaklı / Açıklama</th><th>Notlar</th><th class="num">Tutar</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;

  return details;
}

function buildErrorCard(res: Extract<BrowserProcessResult, { ok: false }>): HTMLElement {
  const card = document.createElement('article');
  card.className = 'card error';

  const badgeText =
    res.failureType === 'unknown_bank'
      ? 'Yeni / Tanınmayan Banka'
      : res.failureType === 'empty_transactions'
      ? '0 İşlem (Format Değişmiş Olabilir)'
      : res.failureType === 'known_bank_parse_failed'
      ? 'Bilinen Banka Format Hatası'
      : 'Geçersiz Dosya';

  card.innerHTML = `
    <div class="card-header">
      <div>
        <div class="card-title">${escapeHtml(res.fileName)}</div>
        <div class="card-meta">${escapeHtml(res.message)}</div>
      </div>
      <span class="tag ${res.failureType === 'unknown_bank' ? 'warn' : 'err'}">${badgeText}</span>
    </div>
    <div class="card-actions"></div>
  `;

  const actions = card.querySelector('.card-actions') as HTMLElement;

  if (res.anonymizedLayout) {
    const layout = res.anonymizedLayout;
    const btnAnon = document.createElement('button');
    btnAnon.className = 'btn';
    btnAnon.textContent = '🛡️ Anonim Şablon İndir (.json)';
    btnAnon.onclick = () => downloadAnonymizedJson(layout, res.fileName);
    actions.appendChild(btnAnon);

    const btnSend = document.createElement('button');
    btnSend.className = 'btn btn-primary';
    btnSend.textContent = '📨 Geliştiriciye Gönder';
    btnSend.onclick = () => {
      reportModal.open({
        fileName: res.fileName,
        failureType: res.failureType === 'invalid_file' ? 'user_reported' : res.failureType,
        detectedBankId: res.detected?.bankId ?? 'unknown',
        accountType: res.detected?.accountType,
        appVersion: APP_VERSION,
        anonymizedLayout: layout,
        telemetryUrl: TELEMETRY_URL,
        onDownloadJson: downloadAnonymizedJson,
      });
    };
    actions.appendChild(btnSend);
  }

  return card;
}

function downloadAnonymizedJson(layout: AnonymizedLayoutExport, fileName: string): void {
  const jsonStr = JSON.stringify(layout, null, 2);
  const base = fileName.replace(/\.pdf$/i, '');
  downloadBlob(new Blob([jsonStr], { type: 'application/json' }), `${base}.anonim-sablon.json`);
}

function fmtTl(val: number): string {
  return `${val.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TL`;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
