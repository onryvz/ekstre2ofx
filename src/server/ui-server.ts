import * as fs from 'fs';
import * as http from 'http';
import * as path from 'path';
import { fileURLToPath } from 'url';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

export interface UiServerHandle {
  server: http.Server;
  port: number;
  url: string;
  close: () => Promise<void>;
}

/**
 * Resolves the compiled static Web UI directory (dist/web).
 */
export function resolveWebDistDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, '../../dist/web'),
    path.resolve(process.cwd(), 'dist/web'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  throw new Error(
    'Web UI derlenmemiş (dist/web/index.html bulunamadı). Lütfen önce `npm run build:web` çalıştırın.'
  );
}

/**
 * Resolves a request URL path to a safe file path and MIME type inside webDir.
 */
export function resolveStaticAsset(
  webDir: string,
  requestUrl: string
): { filePath: string; contentType: string } {
  const reqUrl = new URL(requestUrl || '/', 'http://127.0.0.1');
  let relPath = decodeURIComponent(reqUrl.pathname);
  if (relPath === '/') relPath = '/index.html';

  const safePath = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
  let filePath = path.join(webDir, safePath);

  if (
    !filePath.startsWith(webDir) ||
    !fs.existsSync(filePath) ||
    fs.statSync(filePath).isDirectory()
  ) {
    filePath = path.join(webDir, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  return {
    filePath,
    contentType: MIME_TYPES[ext] || 'application/octet-stream',
  };
}

/**
 * Starts a local HTTP server serving the static Web UI on 127.0.0.1.
 */
export async function startUiServer(options: {
  port?: number;
  webDir?: string;
} = {}): Promise<UiServerHandle> {
  const webDir = options.webDir || resolveWebDistDir();
  const requestedPort = options.port ?? 4173;

  const server = http.createServer((req, res) => {
    const { filePath, contentType } = resolveStaticAsset(webDir, req.url || '/');
    res.writeHead(200, { 'Content-Type': contentType });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(requestedPort, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : requestedPort;
  const url = `http://localhost:${port}`;

  return {
    server,
    port,
    url,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
