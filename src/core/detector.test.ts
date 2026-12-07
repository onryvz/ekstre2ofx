import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { detectDocument } from './detector.js';

describe('detector module', () => {
  const dir = path.resolve(__dirname, '../../ekstre örnekleri');
  const fileExists = (name: string) => fs.existsSync(path.join(dir, name));

  it.skipIf(!fileExists('00158007301313194.pdf'))('should detect VakifBank Checking Account PDF', async () => {
    const doc = await detectDocument(path.join(dir, '00158007301313194.pdf'));
    expect(doc.bankId).toBe('vakifbank');
    expect(doc.accountType).toBe('checking');
    expect(doc.identifier).toBe('00158007301313194');
    expect(doc.confidence).toBeGreaterThan(0.9);
  });

  it.skipIf(!fileExists('00158007301313194.xlsx'))('should detect VakifBank Checking Account XLSX', async () => {
    const doc = await detectDocument(path.join(dir, '00158007301313194.xlsx'));
    expect(doc.bankId).toBe('vakifbank');
    expect(doc.accountType).toBe('checking');
    expect(doc.identifier).toBe('00158007301313194');
  });

  it.skipIf(!fileExists('VakifBankKrediKartiHesapOzeti.pdf'))('should detect VakifBank Credit Card PDF', async () => {
    const doc = await detectDocument(path.join(dir, 'VakifBankKrediKartiHesapOzeti.pdf'));
    expect(doc.bankId).toBe('vakifbank');
    expect(doc.accountType).toBe('credit_card');
    expect(doc.identifier).toMatch(/^\d{4}$/);
    expect(doc.confidence).toBeGreaterThan(0.9);
  });

  it.skipIf(!fileExists('02-Recycle.pdf'))('should detect VakifBank Credit Card (02-Recycle.pdf)', async () => {
    const doc = await detectDocument(path.join(dir, '02-Recycle.pdf'));
    expect(doc.bankId).toBe('vakifbank');
    expect(doc.accountType).toBe('credit_card');
    expect(doc.identifier).toBe('2201');
  });

  it.skipIf(!fileExists('Z261105CBKKMCP161289.pdf'))('should detect Ziraat Bankkart PDF', async () => {
    const doc = await detectDocument(path.join(dir, 'Z261105CBKKMCP161289.pdf'));
    expect(doc.bankId).toBe('ziraat');
    expect(doc.accountType).toBe('credit_card');
    expect(doc.identifier).toBe('1040');
    expect(doc.confidence).toBeGreaterThan(0.9);
  });

  it.skipIf(!fileExists('02-ZiraatKart.pdf'))('should detect Ziraat Bankkart (02-ZiraatKart.pdf)', async () => {
    const doc = await detectDocument(path.join(dir, '02-ZiraatKart.pdf'));
    expect(doc.bankId).toBe('ziraat');
    expect(doc.accountType).toBe('credit_card');
    expect(doc.identifier).toBe('3012');
  });

  it.skipIf(!fileExists('Kredi Kartı Hesap Özeti.pdf'))('should detect Burgan Bank ON Dijital PDF', async () => {
    const doc = await detectDocument(path.join(dir, 'Kredi Kartı Hesap Özeti.pdf'));
    expect(doc.bankId).toBe('on_dijital');
    expect(doc.accountType).toBe('credit_card');
    expect(doc.identifier).toBe('3055');
    expect(doc.confidence).toBeGreaterThan(0.9);
  });

  it.skipIf(!fileExists('BKK_20261006_H_TL_19978639.PDF'))('should detect CEPTETEB Digital Credit Card PDF', async () => {
    const doc = await detectDocument(path.join(dir, 'BKK_20261006_H_TL_19978639.PDF'));
    expect(doc.bankId).toBe('teb');
    expect(doc.accountType).toBe('credit_card');
    expect(doc.identifier).toBe('7433');
    expect(doc.confidence).toBeGreaterThan(0.9);
  });

  it.skipIf(!fileExists('MoneyPay Hesap Dökümü.pdf'))('should detect MoneyPay Hesap Dökümü PDF', async () => {
    const doc = await detectDocument(path.join(dir, 'MoneyPay Hesap Dökümü.pdf'));
    expect(doc.bankId).toBe('moneypay');
    expect(doc.accountType).toBe('checking');
    expect(doc.identifier).toBe('7437480');
    expect(doc.statementDate).toBe('01.11.2026 - 06.12.2026');
    expect(doc.confidence).toBeGreaterThan(0.9);
  });

  it.skipIf(!fileExists('02-KuveytSağlam.pdf'))('should detect Kuveyt Türk Sağlam Kart PDF', async () => {
    const doc = await detectDocument(path.join(dir, '02-KuveytSağlam.pdf'));
    expect(doc.bankId).toBe('kuveyt');
    expect(doc.accountType).toBe('credit_card');
    expect(doc.identifier).toMatch(/^\d{4}$/);
    expect(doc.confidence).toBeGreaterThan(0.9);
  });

  it.skipIf(!fileExists('7946662318217569278Belge.pdf'))('should detect Garanti BBVA Bonus Card PDF', async () => {
    const doc = await detectDocument(path.join(dir, '7946662318217569278Belge.pdf'));
    expect(doc.bankId).toBe('garanti');
    expect(doc.accountType).toBe('credit_card');
    expect(doc.identifier).toMatch(/^\d{4}$/);
    expect(doc.confidence).toBeGreaterThan(0.9);
  });

  const isbankSample = fs.existsSync(dir)
    ? fs
        .readdirSync(dir)
        .find((f) => /Kredi Kart[ıi] Hesap [ÖO]zeti - TL.*\.pdf$/i.test(f.normalize('NFC')))
    : undefined;

  it.skipIf(!isbankSample)('should detect İş Bankası Credit Card PDF', async () => {
    const doc = await detectDocument(path.join(dir, isbankSample!));
    expect(doc.bankId).toBe('isbank');
    expect(doc.accountType).toBe('credit_card');
    expect(doc.identifier).toMatch(/^\d{4}$/);
    expect(doc.confidence).toBeGreaterThan(0.9);
  });

  it('should throw error for non-existent file', async () => {
    await expect(detectDocument('/non/existent/file.pdf')).rejects.toThrow('Dosya bulunamadı');
  });
});
