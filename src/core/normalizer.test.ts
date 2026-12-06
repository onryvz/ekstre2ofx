import { describe, it, expect } from 'vitest';
import { normalizeStatement, calculateInstallmentDate } from './normalizer.js';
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
    it('should correctly normalize transactions with proper signs and shifted installment dates', () => {
      const result = normalizeStatement(sampleRows, {
        statementDate: '06.11.2026',
        accountNumber: '4775',
      });

      expect(result.transactions).toHaveLength(5);

      // 1. Regular expense (should be negative and shifted to current cycle)
      const ikea = result.transactions[0];
      expect(ikea.cleanPayee).toBe('IKEA ANKARA MAPA MOB');
      expect(ikea.amount).toBe(-1867.5);
      // 13.05.2026 + 6. Taksit -> 13.10.2026
      expect(ikea.date).toBe('2026-10-13');
      expect(ikea.notes).toContain('6. Taksit (Kalan: Son Taksit)');
      expect(ikea.notes).toContain('[İlk İşlem: 13.05.2026]');
      // Primary card 4775 should NOT have card tag in notes
      expect(ikea.notes).not.toContain('[Kart:');
      expect(ikea.isPayment).toBe(false);

      // 2. Refund (should be positive and shifted)
      const refund = result.transactions[1];
      expect(refund.cleanPayee).toBe('HEPSIPAY /HEPSIBU');
      expect(refund.amount).toBe(3916.5);
      // 08.09.2026 + 2. İade -> 08.10.2026
      expect(refund.date).toBe('2026-10-08');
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

  describe('calculateInstallmentDate', () => {
    it('should shift installment dates accurately by (N - 1) months', () => {
      // 13 May 2026 + 6. Taksit in Nov statement -> 13 Oct 2026
      expect(calculateInstallmentDate('2026-05-13', 6, '06.11.2026')).toBe('2026-10-13');

      // 05 Aug 2026 + 4. Taksit in Nov statement -> 05 Nov 2026
      expect(calculateInstallmentDate('2026-08-05', 4, '06.11.2026')).toBe('2026-11-05');

      // 1. Taksit stays as original purchase date
      expect(calculateInstallmentDate('2026-10-06', 1, '06.11.2026')).toBe('2026-10-06');

      // Transactions already in current statement month should not be shifted into future
      expect(calculateInstallmentDate('2026-10-15', 5, '06.11.2026')).toBe('2026-10-15');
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

      const result = normalizeStatement([simpleRow], { accountNumber: '4775' });
      const tx = result.transactions[0];
      expect(tx.cleanPayee).toBe('MELODİ RESTORANT/ANKARA');
      expect(tx.amount).toBe(-220.0);
      expect(tx.notes).toBe('');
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

  describe('eliminateCancellingRefundPairs', () => {
    it('should eliminate matching debit and credit pairs within the same statement', () => {
      const rowsWithPairs: RawParsedRow[] = [
        {
          page: 1,
          top: 100,
          date: '23.06.2026',
          card: '2300',
          desc: 'MEDIA MARKT SANAL 5. Taksit',
          tutar: '6.066,50',
          kalan: '4x6.066,50',
          puan: '',
        },
        {
          page: 1,
          top: 110,
          date: '26.06.2026',
          card: '2300',
          desc: 'MEDIA MARKT SANAL 5. İade',
          tutar: '+6.066,50',
          kalan: '4x6.066,50',
          puan: '',
        },
        {
          page: 1,
          top: 120,
          date: '10.10.2026',
          card: '2300',
          desc: 'MİGROS TİCARET A.Ş.',
          tutar: '500,00',
          kalan: '',
          puan: '',
        },
      ];

      const result = normalizeStatement(rowsWithPairs, { statementDate: '06.11.2026' });

      // Only Migros should remain in transactions
      expect(result.transactions).toHaveLength(1);
      expect(result.transactions[0].cleanPayee).toBe('MİGROS TİCARET A.Ş.');
      expect(result.transactions[0].amount).toBe(-500.0);

      // Eliminated pairs should record the eliminated debit & credit
      expect(result.eliminatedPairs).toHaveLength(1);
      expect(result.eliminatedPairs![0].debit.cleanPayee).toBe('MEDIA MARKT SANAL');
      expect(result.eliminatedPairs![0].credit.cleanPayee).toBe('MEDIA MARKT SANAL');

      // Net total spending should remain 500.00 TL
      expect(result.summary.totalSpending).toBe(500.0);
      expect(result.summary.transactionCount).toBe(1);
    });

    it('should eliminate only 1 debit when there are multiple identical debits and only 1 credit', () => {
      const rowsWithPartialRefund: RawParsedRow[] = [
        {
          page: 1,
          top: 100,
          date: '23.07.2026',
          card: '2300',
          desc: 'MEDIA MARKT SANAL 4. Taksit',
          tutar: '5.916,50',
          kalan: '5x5.916,50',
          puan: '',
        },
        {
          page: 1,
          top: 110,
          date: '25.07.2026',
          card: '2300',
          desc: 'MEDIA MARKT SANAL 4. Taksit',
          tutar: '5.916,50',
          kalan: '5x5.916,50',
          puan: '',
        },
        {
          page: 1,
          top: 120,
          date: '01.08.2026',
          card: '2300',
          desc: 'MEDIA MARKT SANAL 4. İade',
          tutar: '+5.916,50',
          kalan: '5x5.916,50',
          puan: '',
        },
      ];

      const result = normalizeStatement(rowsWithPartialRefund, { statementDate: '06.11.2026' });

      // Exactly 1 debit should remain
      expect(result.transactions).toHaveLength(1);
      expect(result.transactions[0].amount).toBe(-5916.5);
      expect(result.eliminatedPairs).toHaveLength(1);
      expect(result.summary.totalSpending).toBe(5916.5);
    });

    it('should retain all transactions when eliminateRefundPairs is set to false', () => {
      const rowsWithPairs: RawParsedRow[] = [
        {
          page: 1,
          top: 100,
          date: '23.06.2026',
          card: '2300',
          desc: 'MEDIA MARKT SANAL 5. Taksit',
          tutar: '6.066,50',
          kalan: '4x6.066,50',
          puan: '',
        },
        {
          page: 1,
          top: 110,
          date: '26.06.2026',
          card: '2300',
          desc: 'MEDIA MARKT SANAL 5. İade',
          tutar: '+6.066,50',
          kalan: '4x6.066,50',
          puan: '',
        },
      ];

      const result = normalizeStatement(
        rowsWithPairs,
        { statementDate: '06.11.2026' },
        { eliminateRefundPairs: false }
      );

      expect(result.transactions).toHaveLength(2);
      expect(result.eliminatedPairs).toBeUndefined();
    });

    it('should not eliminate transactions if cards, amounts, or installments differ', () => {
      const nonMatchingRows: RawParsedRow[] = [
        {
          page: 1,
          top: 100,
          date: '23.06.2026',
          card: '4775', // Card differs from 2300
          desc: 'MEDIA MARKT SANAL 5. Taksit',
          tutar: '6.066,50',
          kalan: '',
          puan: '',
        },
        {
          page: 1,
          top: 110,
          date: '26.06.2026',
          card: '2300',
          desc: 'MEDIA MARKT SANAL 5. İade',
          tutar: '+6.066,50',
          kalan: '',
          puan: '',
        },
      ];

      const result = normalizeStatement(nonMatchingRows, { statementDate: '06.11.2026' });
      expect(result.transactions).toHaveLength(2);
      expect(result.eliminatedPairs).toHaveLength(0);
    });
  });
});
