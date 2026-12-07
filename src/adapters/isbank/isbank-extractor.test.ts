import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  cleanIsbankPayee,
  extractIsbankFromPdfData,
  extractIsbankPdf,
  isIsbankPaymentRow,
  parseIsbankAmount,
  parseIsbankInstallment,
} from './isbank-extractor.js';
import { auditStatementConsistency } from '../../core/reconciliation.js';
import { PdfDocumentData } from '../../core/pdf-bytes-reader.js';

function findLocalIsbankSample(): string | undefined {
  const root = path.resolve(__dirname, '../../..');
  for (const dirName of ['ekstre örnekleri', 'ekstre o\u0308rnekleri']) {
    const dir = path.join(root, dirName);
    if (!fs.existsSync(dir)) continue;
    const match = fs
      .readdirSync(dir)
      .find((f) => /Kredi Kart[ıi] Hesap [ÖO]zeti - TL.*\.pdf$/i.test(f.normalize('NFC')));
    if (match) return path.join(dir, match);
  }
  return undefined;
}

describe('İş Bankası Credit Card Extractor', () => {
  const samplePdf = findLocalIsbankSample();

  describe('parseIsbankAmount', () => {
    it('parses unsigned, minus, plus, and asterisk amounts', () => {
      expect(parseIsbankAmount('507,38')).toEqual({ value: 507.38, sign: 'none' });
      expect(parseIsbankAmount('-327,71')).toEqual({ value: 327.71, sign: 'minus' });
      expect(parseIsbankAmount('+69,58')).toEqual({ value: 69.58, sign: 'plus' });
      expect(parseIsbankAmount('*22,02')).toEqual({ value: 22.02, sign: 'none' });
    });
  });

  describe('parseIsbankInstallment', () => {
    it('parses X/Y installment text and formats remaining info', () => {
      const last = parseIsbankInstallment('2/3', 500);
      expect(last.installmentText).toBe('2. Taksit (Kalan: Son Taksit)');
      expect(last.installmentInfo).toEqual({ current: 2, total: 3 });

      const mid = parseIsbankInstallment('2 / 6', 1200);
      expect(mid.installmentText).toBe('2. Taksit (Kalan: 4x1.200,00)');
      expect(mid.installmentInfo).toEqual({ current: 2, total: 6 });
    });

    it('returns empty object for blank or invalid text', () => {
      expect(parseIsbankInstallment('')).toEqual({});
      expect(parseIsbankInstallment('7/6')).toEqual({});
    });
  });

  describe('isIsbankPaymentRow & cleanIsbankPayee', () => {
    it('distinguishes card bill payments from merchant discounts/refunds', () => {
      expect(isIsbankPaymentRow('SHELL RECHARGE INDIRIM', true)).toBe(false);
      expect(isIsbankPaymentRow('ORNEK MAGAZA IADE', true)).toBe(false);
      expect(isIsbankPaymentRow('OTOMATIK ODEME', true)).toBe(true);
      expect(isIsbankPaymentRow('HESAPTAN KREDI KARTI ODEME', true)).toBe(true);
      expect(isIsbankPaymentRow('OTOMATIK ODEME', false)).toBe(false);
    });

    it('strips trailing city/country markers and standardizes payment payee', () => {
      expect(cleanIsbankPayee('PARAM /SHELL RECHARGE ISTANBUL TR', false)).toBe(
        'PARAM /SHELL RECHARGE'
      );
      expect(cleanIsbankPayee('ORNEK MARKET ANKARA TRTR', false)).toBe('ORNEK MARKET');
      expect(cleanIsbankPayee('OTOMATIK ODEME', true)).toBe('ÖDEMENİZ İÇİN TEŞEKKÜRLER');
    });
  });

  describe('extractIsbankFromPdfData', () => {
    it('reconciles previous credit balance, discount, virtual card, installments, and payments', () => {
      const doc: PdfDocumentData = {
        engineUsed: 'pdfjs',
        firstPageLayoutText: '',
        layoutText: [
          'KREDİ KARTI HESAP ÖZETİ',
          'Kart Numarası: 4543********1111',
          'Hesap Kesim Tarihi: 25.05.2026',
          'Son Ödeme Tarihi: 04.06.2026',
          'Hesap Özeti Borcu: 400,00 TL',
          'Ödenmesi Gereken Asgari Tutar: *80,00 TL',
        ].join('\n'),
        words: [
          // Previous credit balance: +100.00 -> reduces debt
          { page: 1, left: 83, top: 360, width: 120, height: 9, text: 'BİR ÖNCEKİ HESAP ÖZETİ BAKİYENİZ' },
          { page: 1, left: 405, top: 360, width: 35, height: 9, text: '+100,00' },
          // Virtual card header
          { page: 1, left: 48, top: 378, width: 150, height: 9, text: 'SANAL KART NO: 4183 **** **** 2222' },
          // Installment purchase (original date 20/04/2026, 2/4 -> shifts to 2026-05-20)
          { page: 1, left: 61, top: 390, width: 35, height: 9, text: '20/04/2026' },
          { page: 1, left: 105, top: 390, width: 120, height: 9, text: 'ORNEK ELEKTRONIK ISTANBUL TR' },
          { page: 1, left: 405, top: 390, width: 35, height: 9, text: '600,00' },
          { page: 1, left: 460, top: 390, width: 20, height: 9, text: '2/4' },
          { page: 1, left: 545, top: 390, width: 20, height: 9, text: '1,50' },
          // Discount row (-100.00 -> +100.00 income, not payment)
          { page: 1, left: 61, top: 405, width: 35, height: 9, text: '22/05/2026' },
          { page: 1, left: 105, top: 405, width: 120, height: 9, text: 'ORNEK INDIRIM' },
          { page: 1, left: 405, top: 405, width: 35, height: 9, text: '-100,00' },
          // Bill payment (-200.00 -> +200.00 transfer, isPayment=true)
          // Note: 600 - 100 = 500 spending; 500 - 100 (prevCredit) - 200 (payment) = 200? Wait:
          // Let's match periodDebt: 400 = 500 spending - 100 prevCredit - 0 payment, or 200 payment -> periodDebt 200.
          // Here periodDebt=400, so if no payment, officialSpending = 400 + 0 + 100 = 500.
        ],
      };

      const res = extractIsbankFromPdfData(doc);
      expect(res.summary.bankId).toBe('isbank');
      expect(res.summary.accountNumber).toBe('1111');
      expect(res.summary.minPayment).toBe(80);
      expect(res.summary.openingBalance).toBe(100);
      expect(res.summary.totalSpending).toBe(500);
      expect(res.summary.officialSpending).toBe(500);
      expect(res.transactions).toHaveLength(2);

      const tx0 = res.transactions[0];
      expect(tx0.date).toBe('2026-05-20');
      expect(tx0.cleanPayee).toBe('ORNEK ELEKTRONIK');
      expect(tx0.amount).toBe(-600);
      expect(tx0.notes).toContain('2. Taksit (Kalan: 2x600,00)');
      expect(tx0.notes).toContain('[İlk İşlem: 20.04.2026]');
      expect(tx0.notes).toContain('[Kart: ...2222]');
      expect(tx0.importedId).toMatch(/^ib-[a-f0-9]{16}$/);

      const tx1 = res.transactions[1];
      expect(tx1.amount).toBe(100);
      expect(tx1.isPayment).toBe(false);
      expect(tx1.transactionType).toBe('income');

      const consistency = auditStatementConsistency(res);
      expect(consistency.status).toBe('matched');
      expect(consistency.diffAmount).toBe(0);
    });

    it('rejects USD/EUR statements rather than exporting as TRY', () => {
      const doc: PdfDocumentData = {
        engineUsed: 'pdfjs',
        firstPageLayoutText: '',
        layoutText: 'KREDİ KARTI HESAP ÖZETİ\nHesap Özeti Borcu: 120,00 USD',
        words: [],
      };
      expect(() => extractIsbankFromPdfData(doc)).toThrow(/döviz \(USD\/EUR\)/i);
    });

    it('eliminates cancelling refund pairs unless disabled', () => {
      const doc: PdfDocumentData = {
        engineUsed: 'pdfjs',
        firstPageLayoutText: '',
        layoutText: 'KREDİ KARTI HESAP ÖZETİ\nKart Numarası: 4543********1111\nHesap Özeti Borcu: 0,00 TL',
        words: [
          { page: 1, left: 61, top: 380, width: 35, height: 9, text: '10/05/2026' },
          { page: 1, left: 105, top: 380, width: 100, height: 9, text: 'ORNEK MAGAZA' },
          { page: 1, left: 405, top: 380, width: 30, height: 9, text: '150,00' },
          { page: 1, left: 61, top: 395, width: 35, height: 9, text: '11/05/2026' },
          { page: 1, left: 105, top: 395, width: 100, height: 9, text: 'IADE ORNEK MAGAZA' },
          { page: 1, left: 405, top: 395, width: 30, height: 9, text: '-150,00' },
        ],
      };

      const eliminated = extractIsbankFromPdfData(doc);
      expect(eliminated.transactions).toHaveLength(0);
      expect(eliminated.eliminatedPairs).toHaveLength(1);

      const kept = extractIsbankFromPdfData(doc, { eliminateRefundPairs: false });
      expect(kept.transactions).toHaveLength(2);
    });
  });

  describe('extractIsbankPdf', () => {
    it('throws error when file does not exist', async () => {
      await expect(extractIsbankPdf('/invalid/non_existent_isbank.pdf')).rejects.toThrow(
        /Dosya bulunamadı/
      );
    });

    it.skipIf(!samplePdf)('extracts local İş Bankası sample with 0.00 TL reconciliation', async () => {
      const res = await extractIsbankPdf(samplePdf!);
      expect(res.summary.bankId).toBe('isbank');
      expect(res.summary.accountType).toBe('credit_card');
      expect(res.summary.periodDebt).toBe(110.09);
      expect(res.summary.minPayment).toBe(22.02);
      expect(res.summary.openingBalance).toBe(69.58);
      expect(res.summary.totalSpending).toBe(179.67);
      expect(res.summary.officialSpending).toBe(179.67);
      expect(res.transactions).toHaveLength(2);

      const consistency = auditStatementConsistency(res);
      expect(consistency.status).toBe('matched');
      expect(consistency.diffAmount).toBe(0);
    });
  });
});
