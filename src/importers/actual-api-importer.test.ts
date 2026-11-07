import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as api from '@actual-app/api';
import {
  resolveTargetAccount,
  importToActual,
  loadActualCredentials,
} from './actual-api-importer.js';
import { ParsedTransaction } from '../core/types.js';

// Mock @actual-app/api
vi.mock('@actual-app/api', () => ({
  init: vi.fn(),
  getBudgets: vi.fn(),
  downloadBudget: vi.fn(),
  getAccounts: vi.fn(),
  importTransactions: vi.fn(),
  shutdown: vi.fn(),
  utils: {
    amountToInteger: (val: number) => Math.round(val * 100),
  },
}));

describe('actual-api-importer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const sampleTransactions: ParsedTransaction[] = [
    {
      date: '2026-10-04',
      rawDescription: 'MELODİ RESTORANT',
      cleanPayee: 'MELODİ RESTORANT',
      amount: -220.0,
      cardNumber: '4775',
      notes: '[Kart: ...4775]',
      importedId: 'vb-1',
      isPayment: false,
    },
    {
      date: '2026-10-15',
      rawDescription: 'ÖDEMENİZ İÇİN TEŞEKKÜRLER',
      cleanPayee: 'ÖDEMENİZ İÇİN TEŞEKKÜRLER',
      amount: 159280.11,
      cardNumber: '4775',
      notes: '[Kart: ...4775]',
      importedId: 'vb-2',
      isPayment: true,
    },
  ];

  describe('resolveTargetAccount', () => {
    it('should return specified account ID directly if provided', async () => {
      const id = await resolveTargetAccount('custom-account-id');
      expect(id).toBe('custom-account-id');
    });

    it('should detect account matching "4775" in its name', async () => {
      vi.mocked(api.getAccounts).mockResolvedValue([
        { id: 'acc-1', name: 'Ziraat Vadesiz', closed: false },
        { id: 'acc-2', name: 'VakıfBank Reserve (4775)', closed: false },
      ] as any);

      const id = await resolveTargetAccount();
      expect(id).toBe('acc-2');
    });

    it('should detect account matching "Vakif" when 4775 is not in name', async () => {
      vi.mocked(api.getAccounts).mockResolvedValue([
        { id: 'acc-1', name: 'Ziraat Vadesiz', closed: false },
        { id: 'acc-3', name: 'VakıfBank Kredi Kartı', closed: false },
      ] as any);

      const id = await resolveTargetAccount();
      expect(id).toBe('acc-3');
    });

    it('should throw clear error when no matching account found among multiple choices', async () => {
      vi.mocked(api.getAccounts).mockResolvedValue([
        { id: 'acc-1', name: 'Ziraat Vadesiz', closed: false },
        { id: 'acc-2', name: 'Garanti Bonus', closed: false },
      ] as any);

      await expect(resolveTargetAccount()).rejects.toThrow(/Hedef Actual Budget hesabı otomatik tespit edilemedi/);
    });
  });

  describe('importToActual', () => {
    beforeEach(() => {
      process.env.ACTUAL_SERVER_URL = 'http://localhost:5006';
      process.env.ACTUAL_PASSWORD = 'password';
      process.env.ACTUAL_BUDGET_SYNC_ID = 'sync-id-123';

      vi.mocked(api.getBudgets).mockResolvedValue([{ id: 'sync-id-123' }] as any);
      vi.mocked(api.getAccounts).mockResolvedValue([
        { id: 'vakif-acc', name: 'VakıfBank 4775', closed: false },
      ] as any);
      vi.mocked(api.importTransactions).mockResolvedValue({
        added: ['tx-1'],
        updated: [],
        errors: [],
      } as any);
    });

    it('should connect, convert amounts to cents, import and shutdown API', async () => {
      const result = await importToActual(sampleTransactions, { dryRun: false });

      expect(api.init).toHaveBeenCalled();
      expect(api.downloadBudget).toHaveBeenCalledWith('sync-id-123', undefined);
      expect(api.importTransactions).toHaveBeenCalledWith(
        'vakif-acc',
        expect.arrayContaining([
          expect.objectContaining({
            account: 'vakif-acc',
            amount: -22000,
            date: '2026-10-04',
            imported_id: 'vb-1',
          }),
        ]),
        { defaultCleared: true, dryRun: false }
      );
      expect(api.shutdown).toHaveBeenCalled();
      expect(result.added).toBe(1);
    });

    it('should respect skipPayments option during API import', async () => {
      await importToActual(sampleTransactions, { skipPayments: true });

      expect(api.importTransactions).toHaveBeenCalledWith(
        'vakif-acc',
        expect.not.arrayContaining([
          expect.objectContaining({
            imported_id: 'vb-2',
          }),
        ]),
        expect.any(Object)
      );
    });
  });
});
