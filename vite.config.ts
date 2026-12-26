import { defineConfig } from 'vitest/config';
import { multiplayerVitePlugin } from './server/wsRelay';
import { sharedRigAssets } from './scripts/sharedRigAssets';

export default defineConfig({
  base: './',
  plugins: [multiplayerVitePlugin(), sharedRigAssets()],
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
