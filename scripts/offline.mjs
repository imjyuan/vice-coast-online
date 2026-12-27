// Build once with Vite. The local file uses the same game module and model
// pieces as Pages. Resolve assets lazily without a server or outside requests.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';

const out = process.argv[2] || 'vice-coast-offline.html';
const read = path => readFileSync('dist/' + path);
const files = readdirSync('dist/assets');
const one = extension => {
  const list = files.filter(f => f.endsWith(extension));
  assert.equal(list.length, 1, 'Expected a single ' + extension + ' bundle');
  return read('assets/' + list[0]).toString('utf8');
};
const js = one('.js').replace(/<\/script/ig, '<\\/script');
const css = one('.css').replace(/url\(["']?\.\/([\w.-]+\.webp)["']?\)/g,
  (_, name) => 'url(data:image/webp;base64,' + read('assets/' + name).toString('base64') + ')');
assert(!css.includes('url(./'));
const assets = {};
for (const path of readdirSync('dist/models', { recursive: true })) {
  if (!/\.(bin|webp)$/.test(path)) continue;
  const name = './models/' + path.replaceAll('\\', '/');
  assets[name] = read(name).toString('base64');
}
assert(Object.keys(assets).some(n => n.endsWith('.bin')));
const resolve = String.raw`
(() => {
  const data = document.getElementById('offline-assets');
  const assets = JSON.parse(data.textContent);
  data.remove();
  const urls = new Map();
  window.__COAST_FILE__ = path => {
    if (urls.has(path)) return urls.get(path);
    const text = assets[path];
    if (!text) throw new Error('Missing local asset ' + path);
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
    delete assets[path];
    const type = path.endsWith('.webp') ? 'image/webp' : 'application/octet-stream';
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    urls.set(path, url);
    return url;
  };
})();
`;
const html = read('index.html').toString('utf8')
  .replace(/<script type="module"[^>]*src="[^"]+"[^>]*><\/script>/, '')
  .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + css + '</style>')
  .replace('</title>', ' · 离线版</title>')
  .replace('</body>', () => '<script id="offline-assets" type="application/json">' + JSON.stringify(assets)
    + '</script><script>' + resolve + '</script><script type="module">' + js + '</script></body>');
assert(!html.includes('crossorigin src="./assets/'));
writeFileSync(out, html);
console.log('Offline build:', out, Buffer.byteLength(html), 'bytes');
