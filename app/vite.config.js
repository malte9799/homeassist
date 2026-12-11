import { fileURLToPath } from 'node:url';
import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

const local = (file) => fileURLToPath(new URL(file, import.meta.url));

export default defineConfig(({ mode }) => ({
  root: 'web',
  publicDir: '../public',
  plugins: [preact()],
  define: { 'import.meta.env.VITE_STATIC_DEMO': JSON.stringify(mode === 'pages' ? '1' : '') },
  // Für die Online-Demo (pnpm build:pages) läuft der Server-Kern im Browser: Node-Module durch Browser-Versionen ersetzen.
  resolve: { alias: { 'node:events': local('web/demo/events.js'), 'node:crypto': local('web/demo/crypto.js') } },
  build: { outDir: mode === 'pages' ? '../dist-pages' : '../dist', emptyOutDir: true },
  server: {
    host: true,
    proxy: {
      '/api': 'http://localhost:3000',
      '/ws': { target: 'ws://localhost:3000', ws: true },
    },
  },
}));
