import { AnonymizedLayoutExport } from '../core/anonymizer.js';
import {
  DiagnosticReportPayload,
  submitDiagnosticReport,
} from '../core/telemetry-client.js';
import { AccountType, BankId } from '../core/types.js';

export interface ReportModalInput {
  fileName: string;
  failureType: DiagnosticReportPayload['failureType'];
  detectedBankId: BankId;
  accountType?: AccountType;
  appVersion: string;
  anonymizedLayout: AnonymizedLayoutExport;
  telemetryUrl?: string;
  onDownloadJson: (layout: AnonymizedLayoutExport, fileName: string) => void;
}

export class ReportModalController {
  private dialog: HTMLDialogElement;
  private bankInput: HTMLInputElement;
  private contactInput: HTMLInputElement;
  private noteInput: HTMLTextAreaElement;
  private previewPre: HTMLElement;
  private statusEl: HTMLElement;
  private btnSubmit: HTMLButtonElement;
  private btnDownload: HTMLButtonElement;
  private current: ReportModalInput | null = null;

  constructor() {
    this.dialog = document.getElementById('report-modal') as HTMLDialogElement;
    this.bankInput = document.getElementById('report-bank-guess') as HTMLInputElement;
    this.contactInput = document.getElementById('report-contact') as HTMLInputElement;
    this.noteInput = document.getElementById('report-note') as HTMLTextAreaElement;
    this.previewPre = document.getElementById('report-preview') as HTMLElement;
    this.statusEl = document.getElementById('report-status') as HTMLElement;
    this.btnSubmit = document.getElementById('btn-report-submit') as HTMLButtonElement;
    this.btnDownload = document.getElementById('btn-report-download') as HTMLButtonElement;

    const btnCancel = document.getElementById('btn-report-cancel') as HTMLButtonElement;
    btnCancel.addEventListener('click', () => this.dialog.close());

    const refreshPreview = () => this.updatePreview();
    this.bankInput.addEventListener('input', refreshPreview);
    this.contactInput.addEventListener('input', refreshPreview);
    this.noteInput.addEventListener('input', refreshPreview);

    this.btnDownload.addEventListener('click', () => {
      if (!this.current) return;
      this.current.onDownloadJson(this.current.anonymizedLayout, this.current.fileName);
    });

    this.btnSubmit.addEventListener('click', () => {
      void this.handleSubmit();
    });
  }

  open(input: ReportModalInput): void {
    this.current = input;
    this.bankInput.value = '';
    this.contactInput.value = '';
    this.noteInput.value = '';
    this.statusEl.className = 'report-status hidden';
    this.statusEl.textContent = '';
    this.btnSubmit.disabled = false;
    this.btnSubmit.textContent = '📨 Anonim Raporu Gönder';
    this.updatePreview();
    this.dialog.showModal();
  }

  private buildPayload(): DiagnosticReportPayload | null {
    if (!this.current) return null;
    const bankGuess = this.bankInput.value.trim();
    const contact = this.contactInput.value.trim();
    const note = this.noteInput.value.trim();

    return {
      failureType: this.current.failureType,
      detectedBankId: this.current.detectedBankId,
      accountType: this.current.accountType,
      userBankGuess: bankGuess || undefined,
      contactInfo: contact || undefined,
      userNote: note || undefined,
      appVersion: this.current.appVersion,
      anonymizedLayout: this.current.anonymizedLayout,
    };
  }

  private updatePreview(): void {
    const payload = this.buildPayload();
    if (!payload) return;
    const wordsCount = payload.anonymizedLayout.words.length;
    const previewObj = {
      ...payload,
      anonymizedLayout: {
        ...payload.anonymizedLayout,
        wordsCount,
        words: payload.anonymizedLayout.words.slice(0, 12),
      },
    };
    this.previewPre.textContent = JSON.stringify(previewObj, null, 2);
  }

  private async handleSubmit(): Promise<void> {
    const payload = this.buildPayload();
    if (!this.current || !payload) return;

    this.btnSubmit.disabled = true;
    this.btnSubmit.textContent = 'Gönderiliyor...';
    this.statusEl.className = 'report-status hidden';

    const res = await submitDiagnosticReport(this.current.telemetryUrl, payload);
    if (res.ok) {
      this.statusEl.className = 'report-status ok';
      this.statusEl.textContent = `Teşekkürler! Anonim rapor geliştiriciye iletildi (Rapor No: ${res.reportId}).`;
      this.btnSubmit.textContent = '✓ Gönderildi';
    } else {
      this.statusEl.className = 'report-status err';
      this.statusEl.textContent = res.error;
      this.btnSubmit.disabled = false;
      this.btnSubmit.textContent = '📨 Tekrar Dene';
    }
  }
}
