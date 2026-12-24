// Frame times while scrolling through the whole magazine, with a short stop on every page. Run on its own, with nothing else busy.
import { chromium } from 'playwright';
const url = process.argv[2] ?? 'http://127.0.0.1:4321/';
const run = async (label, args, opts, cpu) => {
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--window-position=0,0', ...args] });
  const ctx = await b.newContext(opts); const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  await p.goto(url); await p.waitForFunction(() => document.documentElement.classList.contains('gl'), null, { timeout: 30000 });
  const gpu = await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); const e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e.UNMASKED_RENDERER_WEBGL); });
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  await p.waitForTimeout(3500);
  const r = await p.evaluate(() => new Promise((done) => {
    const root = document.documentElement, stops = root.classList.contains('single') ? 15 : 7;
    root.dataset.hold = '1';
    const max = root.scrollHeight - innerHeight, turn = stops > 7 ? 700 : 1100, rest = 250, t0 = performance.now(), dt = []; let last = t0;
    requestAnimationFrame(function f(n) {
      const e = n - t0, i = Math.floor(e / (turn + rest)), k = Math.min(1, (e - i * (turn + rest)) / turn), at = Math.min(stops, i + (1 - Math.cos(k * Math.PI)) / 2);
      dt.push([n - last, at]); last = n; scrollTo(0, (max * at) / stops); i < stops ? requestAnimationFrame(f) : done(dt.slice(3));
    });
  }));
  const ms = r.map((x) => x[0]).sort((a, b) => a - b), avg = ms.reduce((a, b) => a + b) / ms.length;
  const slow = r.filter((x) => x[0] > 50).sort((a, b) => b[0] - a[0]).slice(0, 6).map(([m, at]) => `${m.toFixed(0)}ms@${at.toFixed(2)}`).join(' ');
  console.log(`${label}: ${(1000 / avg).toFixed(0)} fps average, 95% of frames under ${ms[Math.floor(ms.length * 0.95)].toFixed(1)}ms, slowest: ${slow || 'none over 50ms'}  [${gpu.slice(0, 40)}]`);
  await b.close();
};
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, laptop = { viewport: { width: 1512, height: 779 }, deviceScaleFactor: 1.25 };
const cases = [['Laptop 1512x779 at 125% scaling', [], laptop, 1], ['The same, CPU 4x slower', [], laptop, 4], ['Phone 390x844, CPU 4x slower', [], phone, 4]];
for (const c of cases) if (!process.argv[3] || c[0].startsWith(process.argv[3])) await run(...c);
