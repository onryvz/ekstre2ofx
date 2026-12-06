import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { loadConfig, matchPayeeRule } from './config.js';

describe('config module', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ekstre2ofx-config-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns empty config when no config file exists', () => {
    const cfg = loadConfig();
    expect(cfg).toEqual({});
  });

  it('loads explicit config file path', () => {
    const cfgPath = path.join(tmpDir, 'custom.json');
    fs.writeFileSync(
      cfgPath,
      JSON.stringify({
        primaryCards: ['1234'],
        defaultAccountId: 'acc-99',
        payeeRules: [{ pattern: 'ORNEK SIRKET', payee: 'Örnek Maaş' }],
      })
    );

    const cfg = loadConfig(cfgPath);
    expect(cfg.primaryCards).toEqual(['1234']);
    expect(cfg.defaultAccountId).toBe('acc-99');
    expect(cfg.payeeRules).toHaveLength(1);
  });

  it('throws clear error when explicit config path does not exist', () => {
    expect(() => loadConfig(path.join(tmpDir, 'missing.json'))).toThrow(
      /Konfigürasyon dosyası bulunamadı/
    );
  });

  it('matches substring and regex payee rules case-insensitively', () => {
    const rules = [
      { pattern: 'ACME CORP', payee: 'Acme Salary' },
      { pattern: '/kira\\s+odemesi/i', payee: 'Ev Kirası', isTransfer: false },
    ];

    expect(matchPayeeRule('Gelen Havale acme corp maaş', rules)?.payee).toBe('Acme Salary');
    expect(matchPayeeRule('Aylık Kira Odemesi', rules)?.payee).toBe('Ev Kirası');
    expect(matchPayeeRule('Market Alışverişi', rules)).toBeUndefined();
  });
});
