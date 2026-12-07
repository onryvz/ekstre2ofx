import { defineConfig } from 'vite';
import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';

const stubPath = path.resolve(__dirname, 'src/web/node-stub.ts');
const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf-8'));

function resolveBuildSha(): string {
  if (process.env.GITHUB_SHA) {
    return process.env.GITHUB_SHA.slice(0, 7);
  }
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return '';
  }
}

export default defineConfig({
  root: 'src/web',
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version || '1.1.0'),
    __BUILD_SHA__: JSON.stringify(resolveBuildSha()),
  },
  resolve: {
    alias: {
      fs: stubPath,
      path: stubPath,
      os: stubPath,
      child_process: stubPath,
    },
  },
  build: {
    outDir: '../../dist/web',
    emptyOutDir: true,
    target: 'es2022',
  },
});
