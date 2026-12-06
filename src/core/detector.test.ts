import { describe, it, expect } from 'vitest';
import * as path from 'path';
import { detectDocument } from './detector.js';

describe('detector module', () => {
  const dir = path.resolve(__dirname, '../../ekstre örnekleri');

  it('should detect VakifBank Checking Account PDF', () => {
    const doc = detectDocument(path.join(dir, '00158007301313194.pdf'));
    expect(doc.bankId).toBe('vakifbank');
    expect(doc.accountType).toBe('checking');
    expect(doc.identifier).toBe('00158007301313194');
    expect(doc.confidence).toBeGreaterThan(0.9);
  });

  it('should detect VakifBank Checking Account XLSX', () => {
    const doc = detectDocument(path.join(dir, '00158007301313194.xlsx'));
    expect(doc.bankId).toBe('vakifbank');
    expect(doc.accountType).toBe('checking');
    expect(doc.identifier).toBe('00158007301313194');
  });

  it('should detect VakifBank Credit Card (Card 4775)', () => {
    const doc = detectDocument(path.join(dir, 'VakifBankKrediKartiHesapOzeti 2.pdf'));
    expect(doc.bankId).toBe('vakifbank');
    expect(doc.accountType).toBe('credit_card');
    expect(doc.identifier).toBe('4775');
    expect(doc.confidence).toBeGreaterThan(0.9);
  });

  it('should detect VakifBank Credit Card (Card 2853 in 7.pdf)', () => {
    const doc = detectDocument(path.join(dir, 'VakifBankKrediKartiHesapOzeti 7.pdf'));
    expect(doc.bankId).toBe('vakifbank');
    expect(doc.accountType).toBe('credit_card');
    expect(doc.identifier).toBe('2853');
  });

  it('should detect VakifBank Credit Card (Troy Card 0187 in 8.pdf)', () => {
    const doc = detectDocument(path.join(dir, 'VakifBankKrediKartiHesapOzeti 8.pdf'));
    expect(doc.bankId).toBe('vakifbank');
    expect(doc.accountType).toBe('credit_card');
    expect(doc.identifier).toBe('0187');
  });

  it('should detect Ziraat Bankkart PDF', () => {
    const doc = detectDocument(path.join(dir, 'Z261105CBKKMCP161289.pdf'));
    expect(doc.bankId).toBe('ziraat');
    expect(doc.accountType).toBe('credit_card');
    expect(doc.identifier).toBe('1040');
    expect(doc.confidence).toBeGreaterThan(0.9);
  });

  it('should detect Burgan Bank ON Dijital PDF', () => {
    const doc = detectDocument(path.join(dir, 'Kredi Kartı Hesap Özeti.pdf'));
    expect(doc.bankId).toBe('on_dijital');
    expect(doc.accountType).toBe('credit_card');
    expect(doc.identifier).toBe('3055');
    expect(doc.confidence).toBeGreaterThan(0.9);
  });

  it('should detect CEPTETEB Digital Credit Card PDF', () => {
    const doc = detectDocument(path.join(dir, 'BKK_20261006_H_TL_19978639.PDF'));
    expect(doc.bankId).toBe('teb');
    expect(doc.accountType).toBe('credit_card');
    expect(doc.identifier).toBe('7433');
    expect(doc.confidence).toBeGreaterThan(0.9);
  });

  it('should detect MoneyPay Hesap Dökümü PDF', () => {
    const doc = detectDocument(path.join(dir, 'MoneyPay Hesap Dökümü.pdf'));
    expect(doc.bankId).toBe('moneypay');
    expect(doc.accountType).toBe('checking');
    expect(doc.identifier).toBe('7437480');
    expect(doc.statementDate).toBe('01.11.2026 - 06.12.2026');
    expect(doc.confidence).toBeGreaterThan(0.9);
  });

  it('should throw error for non-existent file', () => {
    expect(() => detectDocument('/non/existent/file.pdf')).toThrow('Dosya bulunamadı');
  });
});
