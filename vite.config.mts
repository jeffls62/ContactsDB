import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { devApi } from './vite.devApi.mts';

export default defineConfig({
  root: path.join(import.meta.dirname, 'src/renderer'),
  base: './',
  plugins: [react(), devApi()],
  build: { outDir: path.join(import.meta.dirname, 'dist/renderer'), emptyOutDir: true },
  server: { port: Number(process.env.PORT) || 5180, strictPort: true },
});
