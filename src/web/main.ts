import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { zipSync, strToU8 } from 'fflate';
import { Ekstre2OfxConfig } from '../core/types.js';
import {
  BrowserProcessResult,
  BrowserProcessSuccess,
  processStatementBytes,
} from '../core/browser-pipeline.js';

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const dropZone = document.getElementById('drop-zone') as HTMLElement;
const fileInput = document.getElementById('file-input') as HTMLInputElement;
const optFormat = document.getElementById('opt-format') as HTMLSelectElement;
const optSkipPayments = document.getElementById('opt-skip-payments') as HTMLInputElement;
const optKeepRefunds = document.getElementById('opt-keep-refunds') as HTMLInputElement;
const optConfigFile = document.getElementById('opt-config-file') as HTMLInputElement;
const bulkActions = document.getElementById('bulk-actions') as HTMLElement;
const bulkSummary = document.getElementById('bulk-summary') as HTMLElement;
const btnDownloadZip = document.getElementById('btn-download-zip') as HTMLButtonElement;
const btnClear = document.getElementById('btn-clear') as HTMLButtonElement;
const resultsEl = document.getElementById('results') as HTMLElement;

let loadedConfig: Ekstre2OfxConfig = {};
let currentResults: BrowserProcessResult[] = [];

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
  currentResults = [];
  renderResults();
});

btnDownloadZip.addEventListener('click', () => {
  const format = optFormat.value;
  const successes = currentResults.filter((r): r is BrowserProcessSuccess => r.ok);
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
    currentResults.push(result);
  }
  renderResults();
}

function renderResults(): void {
  resultsEl.innerHTML = '';
  const successes = currentResults.filter((r): r is BrowserProcessSuccess => r.ok);

  if (currentResults.length === 0) {
    bulkActions.classList.add('hidden');
    return;
  }

  bulkActions.classList.remove('hidden');
  bulkSummary.textContent = `${successes.length} / ${currentResults.length} ekstre dönüştürüldü`;
  btnDownloadZip.disabled = successes.length === 0;

  for (const res of currentResults) {
    resultsEl.appendChild(res.ok ? buildSuccessCard(res) : buildErrorCard(res));
  }
}

function buildSuccessCard(res: BrowserProcessSuccess): HTMLElement {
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

  card.innerHTML = `
    <div class="card-header">
      <div>
        <div class="card-title">${escapeHtml(res.fileName)}</div>
        <div class="card-meta">${escapeHtml(bankLabel)} • Dönem: ${escapeHtml(period)} • ${transactions.length} işlem • ${metricText}</div>
      </div>
      <span class="tag ok">Hazır</span>
    </div>
    <div class="card-actions"></div>
  `;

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
    const btnAnon = document.createElement('button');
    btnAnon.className = 'btn btn-primary';
    btnAnon.textContent = '🛡️ Anonim Şablon İndir (.json)';
    btnAnon.onclick = () => {
      const jsonStr = JSON.stringify(res.anonymizedLayout, null, 2);
      const base = res.fileName.replace(/\.pdf$/i, '');
      downloadBlob(new Blob([jsonStr], { type: 'application/json' }), `${base}.anonim-sablon.json`);
    };
    actions.appendChild(btnAnon);

    const btnSoon = document.createElement('button');
    btnSoon.className = 'btn btn-ghost';
    btnSoon.disabled = true;
    btnSoon.textContent = '📨 Geliştiriciye Gönder (Faz 3)';
    actions.appendChild(btnSoon);
  }

  return card;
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
