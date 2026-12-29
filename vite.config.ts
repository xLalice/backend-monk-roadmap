import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { agyBridgePlugin } from './server/agyBridgePlugin';

export default defineConfig({
  base: './',
  plugins: [react(), agyBridgePlugin()],
  optimizeDeps: {
    exclude: ['@electric-sql/pglite'],
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsDir: 'assets',
  },
  test: {
    environment: 'jsdom',
    globals: true,
    testTimeout: 30000,
  },
});
