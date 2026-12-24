// Screenshots at exact points of the scroll, including mid-turn.
// Usage: node tests/shots.mjs [url] [outDir] [times, e.g. 0,.35,1] [sizes, e.g. 1440x900,390x844]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const [url = 'http://127.0.0.1:4321/', out = '.shots', times = '0,.22,.34,.46,.7,1', sizes = '1440x900,390x844'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
await Promise.all(sizes.split(',').map(async (size) => {
  const [width, height] = size.split('x').map(Number);
  const phone = width < 700;
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone });
  const page = await ctx.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(`[${width}] ${m.type()}: ${m.text().slice(0, 300)}`));
  page.on('pageerror', (e) => console.log(`[${width}] pageerror: ${e.message}`));
  await page.goto(url);
  const mode = await page.waitForFunction(() => document.documentElement.classList.contains('gl') ? '3d' : !document.documentElement.classList.contains('is-3d') ? 'static' : null, null, { timeout: 15000 }).then((h) => h.jsonValue());
  if (mode !== '3d') console.log(`[${width}] fell back to the static layout`);
  await page.evaluate(() => (document.documentElement.dataset.hold = '1'));
  await page.waitForTimeout(700);
  for (const t of times.split(',').map(Number)) {
    await page.evaluate((t) => { const n = document.documentElement.classList.contains('single') ? 15 : 7; const max = document.documentElement.scrollHeight - innerHeight; scrollTo(0, Math.round((max * t) / n)); }, t);
    await page.waitForTimeout(260);
    await page.screenshot({ path: `${out}/${width}-${t.toFixed(2)}.png` });
  }
  await ctx.close();
}));
await browser.close();
