import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { resolveStaticAsset } from './ui-server.js';

describe('ui-server module', () => {
  let tmpWebDir: string;

  beforeEach(() => {
    tmpWebDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ekstre2ofx-ui-'));
    fs.writeFileSync(path.join(tmpWebDir, 'index.html'), '<h1>ekstre2ofx</h1>');
    fs.writeFileSync(path.join(tmpWebDir, 'app.mjs'), 'console.log(1);');
    fs.writeFileSync(path.join(tmpWebDir, 'style.css'), 'body {}');
  });

  afterEach(() => {
    fs.rmSync(tmpWebDir, { recursive: true, force: true });
  });

  it('resolves index.html, JS, CSS, and falls back safely on traversal or missing routes', () => {
    const root = resolveStaticAsset(tmpWebDir, '/');
    expect(root.filePath).toBe(path.join(tmpWebDir, 'index.html'));
    expect(root.contentType).toContain('text/html');

    const mjs = resolveStaticAsset(tmpWebDir, '/app.mjs');
    expect(mjs.filePath).toBe(path.join(tmpWebDir, 'app.mjs'));
    expect(mjs.contentType).toContain('application/javascript');

    const css = resolveStaticAsset(tmpWebDir, '/style.css');
    expect(css.contentType).toContain('text/css');

    const traversal = resolveStaticAsset(tmpWebDir, '/../../etc/passwd');
    expect(traversal.filePath).toBe(path.join(tmpWebDir, 'index.html'));
  });
});
