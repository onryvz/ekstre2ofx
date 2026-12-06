import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Ekstre2OfxConfig, PayeeRule } from './types.js';

const DEFAULT_CONFIG_FILENAME = '.ekstre2ofx.json';

/**
 * Loads optional user configuration from explicit path, CWD, or home directory.
 */
export function loadConfig(explicitPath?: string): Ekstre2OfxConfig {
  if (explicitPath) {
    const resolved = path.resolve(process.cwd(), explicitPath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Konfigürasyon dosyası bulunamadı: ${resolved}`);
    }
    return parseConfigFile(resolved);
  }

  const candidates = [
    path.resolve(process.cwd(), DEFAULT_CONFIG_FILENAME),
    path.resolve(os.homedir(), DEFAULT_CONFIG_FILENAME),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return parseConfigFile(candidate);
    }
  }

  return {};
}

function parseConfigFile(filePath: string): Ekstre2OfxConfig {
  const raw = fs.readFileSync(filePath, 'utf-8');
  const parsed = JSON.parse(raw) as Ekstre2OfxConfig;
  return {
    primaryCards: Array.isArray(parsed.primaryCards) ? parsed.primaryCards.map(String) : undefined,
    payeeRules: Array.isArray(parsed.payeeRules) ? parsed.payeeRules : undefined,
    defaultAccountId:
      typeof parsed.defaultAccountId === 'string' ? parsed.defaultAccountId : undefined,
  };
}

/**
 * Matches a transaction description against user-configured payee rules.
 */
export function matchPayeeRule(text: string, rules?: PayeeRule[]): PayeeRule | undefined {
  if (!rules || rules.length === 0) {
    return undefined;
  }

  const lowerText = text.toLocaleLowerCase('tr-TR');
  for (const rule of rules) {
    if (!rule.pattern || !rule.payee) continue;

    // Support /regex/flags syntax or case-insensitive substring
    const regexLiteral = rule.pattern.match(/^\/(.+)\/([gimsuy]*)$/);
    if (regexLiteral) {
      const flags = regexLiteral[2].includes('i') ? regexLiteral[2] : `${regexLiteral[2]}i`;
      const re = new RegExp(regexLiteral[1], flags);
      if (re.test(text)) {
        return rule;
      }
    } else if (lowerText.includes(rule.pattern.toLocaleLowerCase('tr-TR'))) {
      return rule;
    }
  }

  return undefined;
}
