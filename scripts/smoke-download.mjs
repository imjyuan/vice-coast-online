import { strict as assert } from 'node:assert';
import { readdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { preview } from 'vite';

// Cut one request short on all automatic attempts. Only the missing part
// should be requested again when the user resumes from the loading screen.
const files = readdirSync('dist/models/stream').filter(n => n.endsWith('.bin'));
const missing = files.find(n => n.startsWith('atelier-'));
assert(missing);
const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
let browser;
try {
  browser = await chromium.launch({
    headless: true, channel: 'chromium', executablePath: process.env.CHROME_PATH,
    args: ['--ignore-gpu-blocklist', '--enable-webgl', '--enable-unsafe-swiftshader', '--mute-audio'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [], hits = new Map();
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
  page.on('console', m => {
    if (m.type() === 'error' || m.text().includes('[ModelAssets]')) {
      errors.push(m.text()); console.error(m.text());
    }
  });
  let broken = true;
  await page.route('**/models/stream/*.bin', route => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1);
    hits.set(name, (hits.get(name) ?? 0) + 1);
    if (broken && name === missing) {
      return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: 'cut' });
    }
    return route.continue();
  });
  await page.goto(server.resolvedUrls.local[0]);
  const button = page.locator('#loading button').filter({ hasText: '继续下载' });
  await button.waitFor({ timeout: 30000 });
  assert.equal(hits.size, files.length);
  assert.equal(hits.get(missing), 3);
  const fraction = await page.locator('#loading progress').evaluate(el => el.position);
  assert(fraction > 0 && fraction < 1);
  console.log('Retained ' + (fraction * 100).toFixed(1) + '% of ' + files.length + ' model parts');
  for (const [width, height] of [[390, 844], [1280, 720]]) {
    await page.setViewportSize({ width, height });
    const rect = await button.boundingBox();
    assert(rect.x >= 0 && rect.y > 0 && rect.x + rect.width <= width && rect.y + rect.height < height);
    if (process.env.LOADING_SHOTS) {
      await page.screenshot({ path: process.env.LOADING_SHOTS + '-' + width + '.png' });
    }
  }
  broken = false;
  await button.click();
  await page.waitForFunction(() => window.__GAME_READY__ && !document.getElementById('loading'), null, { timeout: 90000 });
  for (const file of files) assert.equal(hits.get(file), file === missing ? 4 : 1, file);
  await page.locator('.title .menu-button').filter({ hasText: '自由漫游' }).click();
  await page.waitForFunction(() => !window.__game.input.isBlocked);
  const result = await page.evaluate(() => [window.__game.world.city.places.length, window.__game.debug.errors]);
  assert.deepEqual(result, [177, []]);
  assert.deepEqual(errors, []);
  console.log('Resume OK. Fetched only the interrupted piece. Loaded 177 addresses.');
} finally {
  await browser?.close();
  await server.close();
}
