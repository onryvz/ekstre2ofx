import { describe, it, expect } from 'vitest';
import { normalizeStatement } from './normalizer.js';
import { RawParsedRow } from './types.js';

describe('normalizer', () => {
  const sampleRows: RawParsedRow[] = [
    {
      page: 1,
      top: 100,
      date: '13.05.2026',
      card: '4775',
      desc: 'IKEA ANKARA MAPA MOB 6. Taksit',
      tutar: '1.867,50',
      kalan: 'Son Taksit',
      puan: '',
    },
    {
      page: 1,
      top: 110,
      date: '08.09.2026',
      card: '4775',
      desc: 'HEPSIPAY /HEPSIBU 2. İade',
      tutar: '+3.916,50',
      kalan: '4x3.916,50',
      puan: '',
    },
    {
      page: 2,
      top: 200,
      date: '15.10.2026',
      card: '4775',
      desc: 'ÖDEMENİZ İÇİN TEŞEKKÜRLER',
      tutar: '+159.280,11',
      kalan: '',
      puan: '',
    },
    {
      page: 3,
      top: 300,
      date: '25.10.2026',
      card: '2300',
      desc: 'YEMEKPAY /YEMEKSE',
      tutar: '351,20',
      kalan: '',
      puan: '',
    },
    {
      page: 3,
      top: 310,
      date: '25.10.2026',
      card: '2300',
      desc: 'YEMEKPAY /YEMEKSE',
      tutar: '351,20',
      kalan: '',
      puan: '',
    },
  ];

  describe('normalizeStatement - Happy Path', () => {
    it('should correctly normalize transactions with proper signs and fields', () => {
      const result = normalizeStatement(sampleRows);

      expect(result.transactions).toHaveLength(5);

      // 1. Regular expense (should be negative)
      const ikea = result.transactions[0];
      expect(ikea.cleanPayee).toBe('IKEA ANKARA MAPA MOB');
      expect(ikea.amount).toBe(-1867.5);
      expect(ikea.date).toBe('2026-05-13');
      expect(ikea.notes).toContain('6. Taksit (Kalan: Son Taksit)');
      expect(ikea.notes).toContain('[Kart: ...4775]');
      expect(ikea.isPayment).toBe(false);

      // 2. Refund (should be positive)
      const refund = result.transactions[1];
      expect(refund.cleanPayee).toBe('HEPSIPAY /HEPSIBU');
      expect(refund.amount).toBe(3916.5);
      expect(refund.notes).toContain('2. İade');

      // 3. Payment
      const payment = result.transactions[2];
      expect(payment.amount).toBe(159280.11);
      expect(payment.isPayment).toBe(true);

      // 4. Ek card
      const ekCard = result.transactions[3];
      expect(ekCard.cardNumber).toBe('2300');
      expect(ekCard.notes).toContain('[Kart: ...2300]');
    });
  });

  describe('normalizeStatement - Edge Cases', () => {
    it('should generate distinct deterministic importedId for duplicate transactions on same day', () => {
      const result = normalizeStatement(sampleRows);

      const tx3 = result.transactions[3];
      const tx4 = result.transactions[4];

      expect(tx3.importedId).not.toBe(tx4.importedId);
      expect(tx3.importedId).toMatch(/^vb-[a-f0-9]{16}$/);
      expect(tx4.importedId).toMatch(/^vb-[a-f0-9]{16}$/);

      // Calling again should produce the exact same deterministic IDs
      const result2 = normalizeStatement(sampleRows);
      expect(result2.transactions[3].importedId).toBe(tx3.importedId);
      expect(result2.transactions[4].importedId).toBe(tx4.importedId);
    });

    it('should handle transactions without installments gracefully', () => {
      const simpleRow: RawParsedRow = {
        page: 1,
        top: 50,
        date: '04.10.2026',
        card: '4775',
        desc: 'MELODİ RESTORANT/ANKARA',
        tutar: '220,00',
        kalan: '',
        puan: '',
      };

      const result = normalizeStatement([simpleRow]);
      const tx = result.transactions[0];
      expect(tx.cleanPayee).toBe('MELODİ RESTORANT/ANKARA');
      expect(tx.amount).toBe(-220.0);
      expect(tx.notes).toBe('[Kart: ...4775]');
      expect(tx.installmentInfo).toBeUndefined();
    });
  });

  describe('normalizeStatement - Boundary Cases', () => {
    it('should return empty list and zero metrics when input rows are empty', () => {
      const result = normalizeStatement([]);
      expect(result.transactions).toHaveLength(0);
      expect(result.summary.totalSpending).toBe(0);
      expect(result.summary.totalPayments).toBe(0);
      expect(result.summary.transactionCount).toBe(0);
    });
  });
});
