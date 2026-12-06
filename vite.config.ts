import { defineConfig } from 'vite';
import * as path from 'path';

const stubPath = path.resolve(__dirname, 'src/web/node-stub.ts');

export default defineConfig({
  root: 'src/web',
  base: './',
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
