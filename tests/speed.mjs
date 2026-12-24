// Frame times while scrolling through the cover opening. Run on its own, with nothing else busy.
import { chromium } from 'playwright';
const url = process.argv[2] ?? 'http://127.0.0.1:4321/';
const run = async (label, args, opts, cpu) => {
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--window-position=0,0', ...args] });
  const ctx = await b.newContext(opts); const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  await p.goto(url); await p.waitForFunction(() => document.documentElement.classList.contains('gl'), null, { timeout: 30000 });
  const gpu = await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); const e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e.UNMASKED_RENDERER_WEBGL); });
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  await p.waitForTimeout(1200);
  const r = await p.evaluate(() => new Promise((done) => {
    document.documentElement.dataset.hold = '1';
    const max = document.documentElement.scrollHeight - innerHeight, t0 = performance.now(), dt = []; let last = t0;
    requestAnimationFrame(function f(n) { dt.push(n - last); last = n; const k = (n - t0) / 5000; scrollTo(0, max * (0.5 - 0.5 * Math.cos(k * Math.PI * 2))); k < 1 ? requestAnimationFrame(f) : done(dt.slice(3)); });
  }));
  r.sort((a, b) => a - b);
  const avg = r.reduce((a, b) => a + b) / r.length;
  console.log(`${label}: ${(1000 / avg).toFixed(0)} fps average, 95% of frames under ${r[Math.floor(r.length * 0.95)].toFixed(1)}ms, worst ${r.at(-1).toFixed(0)}ms  [${gpu.slice(0, 70)}]`);
  await b.close();
};
await run('Laptop 1440x900', [], { viewport: { width: 1440, height: 900 } }, 1);
await run('Laptop 1440x900 at 150% scaling', [], { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 }, 1);
await run('Laptop 1440x900, CPU 4x slower', [], { viewport: { width: 1440, height: 900 } }, 4);
await run('Phone 390x844, CPU 4x slower', [], { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, 4);
