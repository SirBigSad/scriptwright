import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

// One web build, used as it is by the Android shell (Capacitor) and the Windows shell (Tauri).
export default defineConfig({
  base: './',
  plugins: [react(), tailwind()],
  define: { __BUILD__: JSON.stringify(process.env.GITHUB_RUN_NUMBER ?? 'dev') },
  build: { outDir: 'dist', target: 'es2022', chunkSizeWarningLimit: 1500 },
  server: { port: 5173, strictPort: true },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
