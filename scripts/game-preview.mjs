import { chromium } from 'playwright';
import { preview } from 'vite';

/** Test the production build on a loopback-only port. Always release both the
 * browser and HTTP server, including on an assertion or WebGL startup failure. */
export async function withGame(run, { width = 1280, height = 720, startStory = true } = {}) {
  const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
  let browser;
  try {
    browser = await chromium.launch({
      headless: true, channel: 'chromium', executablePath: process.env.CHROME_PATH,
      args: ['--ignore-gpu-blocklist', '--enable-webgl', '--enable-unsafe-swiftshader', '--mute-audio'],
    });
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
    await page.goto(server.resolvedUrls.local[0]);
    await page.waitForFunction(() => window.__GAME_READY__ && !document.getElementById('loading'), null, { timeout: 120000 });
    if (startStory) {
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => window.__game.debug.run('cutscene.playing') === 'm1_gate');
      await page.evaluate(() => window.__game.debug.run('cutscene.skip'));
      await page.waitForFunction(() => !window.__game.input.isBlocked);
    }
    await run(page, errors);
    if (errors.length) throw new Error('Browser errors\n' + errors.join('\n'));
  } finally {
    await browser?.close();
    await server.close();
  }
}
