import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { MODEL_PATHS } from './src/gfx/manifest.ts';
import { multiplayerVitePlugin } from './server/wsRelay.ts';
import { modelDelivery } from './scripts/model-delivery.mjs';

function assetVersions(build: boolean) {
  const paths: string[] = build ? [] : Object.values(MODEL_PATHS);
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

export default defineConfig(async ({ command }) => {
  const build = command === 'build' && !process.env.VITEST;
  const assets = process.env.VITEST ? {} : assetVersions(build);
  const delivery = build ? await modelDelivery(MODEL_PATHS) : null;
  return {
    base: './',
    define: {
      __MODEL_VERSIONS__: JSON.stringify(assets),
      __COAST_PARTS__: JSON.stringify(delivery?.models ?? null),
    },
    plugins: [multiplayerVitePlugin(), {
      name: 'coast-live-assets',
      apply: 'build',
      generateBundle() {
        for (const path of Object.keys(assets)) {
          this.emitFile({ type: 'asset', fileName: path.slice(2), source: readFileSync('public/' + path) });
        }
        if (delivery) {
          for (const [fileName, source] of delivery.files) this.emitFile({ type: 'asset', fileName, source });
        }
        this.emitFile({ type: 'asset', fileName: '.nojekyll', source: '' });
      },
    }],
    server: { host: true, allowedHosts: true },
    preview: { host: true, allowedHosts: true },
    build: {
      target: 'esnext',
      copyPublicDir: false,
      // All systems start together. Avoid a waterfall of tiny dynamic imports
      // after the model download, particularly on high-latency connections.
      cssCodeSplit: false,
      rolldownOptions: { output: { codeSplitting: false } },
      chunkSizeWarningLimit: 5500,
    },
    test: { include: ['tests/**/*.test.ts'], environment: 'node' },
  };
});
