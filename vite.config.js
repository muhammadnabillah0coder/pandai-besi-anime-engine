import fs from 'node:fs';
import { defineConfig } from 'vite';

export default defineConfig({
  root: fs.realpathSync(process.cwd()),
  base: './',
  publicDir: 'assets',
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0,
    sourcemap: false,
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
