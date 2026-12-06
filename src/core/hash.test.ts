import { describe, it, expect } from 'vitest';
import { createHash } from 'crypto';
import { sha256Hex } from './hash.js';

describe('pure-TS sha256Hex', () => {
  it('matches Node crypto sha256 for ASCII, Turkish UTF-8, and multi-block strings', () => {
    const samples = [
      '',
      'abc',
      '2026-10-13:-1867.5:4775:IKEA ANKARA MAPA MOB 6. Taksit:1',
      'ŞĞÜÖÇİ şğüöçı — ÖDEMENİZ İÇİN TEŞEKKÜRLER',
      'x'.repeat(200),
    ];

    for (const s of samples) {
      const expected = createHash('sha256').update(s).digest('hex');
      expect(sha256Hex(s)).toBe(expected);
    }
  });
});
