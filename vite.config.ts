import { defineConfig } from 'vitest/config';
import { multiplayerVitePlugin } from './server/wsRelay';

export default defineConfig({
  base: './',
  plugins: [multiplayerVitePlugin()],
  server: {
    host: true,
    allowedHosts: true,
  },
  preview: {
    host: true,
    allowedHosts: true,
  },
  build: {
    target: 'esnext',
    chunkSizeWarningLimit: 4000,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
