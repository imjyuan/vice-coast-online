import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { MODEL_PATHS } from './src/gfx/manifest.ts';
import { multiplayerVitePlugin } from './server/wsRelay.ts';

// Only ship files referenced by the game. Keep the source art in public/
// available in development without copying abandoned models into Pages.
function assetVersions() {
  const paths: string[] = Object.values(MODEL_PATHS);
  for (const name of ['cast', 'atelier']) {
    const dir = './models/' + name + '/';
    for (const file of readdirSync('public/' + dir)) {
      if (file.endsWith('.webp')) paths.push(dir + file);
    }
  }
  return Object.fromEntries(paths.map(file => [file,
    createHash('sha256').update(readFileSync('public/' + file)).digest('hex').slice(0, 12),
  ]));
}

const assets = process.env.VITEST ? {} : assetVersions();

export default defineConfig({
  base: './',
  define: { __MODEL_VERSIONS__: JSON.stringify(assets) },
  plugins: [multiplayerVitePlugin(), {
    name: 'coast-live-assets',
    apply: 'build',
    generateBundle() {
      for (const path of Object.keys(assets)) {
        this.emitFile({ type: 'asset', fileName: path.slice(2), source: readFileSync('public/' + path) });
      }
      this.emitFile({ type: 'asset', fileName: '.nojekyll', source: '' });
    },
  }],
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
    copyPublicDir: false,
    chunkSizeWarningLimit: 4000,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
