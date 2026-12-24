import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

// The Windows app runs under a content security policy: a list of the only places the page may load
// anything from. `vite preview` sends the same one, so every browser test runs under it too.
const csp: Record<string, string> = JSON.parse(readFileSync(new URL('./src-tauri/tauri.conf.json', import.meta.url), 'utf8')).app.security.csp;
const policy = Object.entries(csp).map(([k, v]) => `${k} ${v}`).join('; ');

// One web build, used as it is by the Android shell (Capacitor) and the Windows shell (Tauri).
export default defineConfig({
  base: './',
  plugins: [react(), tailwind()],
  define: { __BUILD__: JSON.stringify(process.env.GITHUB_RUN_NUMBER ?? 'dev') },
  build: { outDir: 'dist', target: 'es2022', chunkSizeWarningLimit: 1500 },
  preview: { headers: { 'Content-Security-Policy': policy } },
  server: { port: 5173, strictPort: true },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
