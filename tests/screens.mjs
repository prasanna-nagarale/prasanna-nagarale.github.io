// Every kind of screen: does 3D run, does all text fit its page, and is it large enough to read?
// Usage: npm run screens [-- http://localhost:4321/ [390x664,1512x779]]
import { chromium } from 'playwright';
const [url = 'http://127.0.0.1:4321/', only] = process.argv.slice(2);
const sizes = (only ?? [
  '344x882', '360x560', '360x640', '360x740', '360x780', '375x553', '375x667', '375x812', '384x700', '390x664', '390x844', '393x786', '412x732', '412x785', '412x915', '430x740', '430x932', // phones, with and without the browser's own bars
  '540x720', '673x841', '720x884', '768x954', '800x1180', '820x1106', '884x1000', '1024x1292', // foldables and tablets, upright
  '1024x698', '1133x670', '1180x746', '1194x760', '1366x954', // tablets, on their side
  '1280x585', '1280x720', '1366x607', '1366x657', '1440x760', '1440x900', '1512x779', '1536x730', '1680x920', // laptops
  '1920x950', '1920x1080', '2560x1300', '3440x1300', '3840x2000', // monitors
].join(',')).split(',');
const flat = only ? [] : ['320x568', '320x480', '667x320', '844x340', '932x380', '1180x500']; // too small or too low for a page: the flat magazine
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
let failed = 0; const lines = [], jobs = [...sizes.map((s) => [s, true]), ...flat.map((s) => [s, false])];
await Promise.all([1, 2, 3, 4].map(async () => { for (let j; (j = jobs.shift()); ) {
  const [size, want] = j, [width, height] = size.split('x').map(Number), c = await b.newContext({ viewport: { width, height }, isMobile: width < 1200 && height < 1300, hasTouch: width < 1200 }), p = await c.newPage(), notes = [];
  p.on('console', (m) => m.text().startsWith('Showing') && notes.push(m.text().slice(29))); p.on('pageerror', (e) => notes.push('ERROR ' + e.message));
  await p.goto(url); await p.waitForSelector('html.set', { state: 'attached', timeout: 15000 }); await p.waitForTimeout(250);
  const r = await p.evaluate((w) => {
    const root = document.documentElement, on = root.classList.contains('is-3d'), css = getComputedStyle(root), k = +css.getPropertyValue('--k') || 1, bad = [];
    const text = 'p, li, h2, h3, h4, a, button, label, textarea', seen = (e) => e.checkVisibility({ visibilityProperty: true }) && !e.closest('.sr, .used, .folio');
    if (!on) { if (root.scrollWidth > w) bad.push('scrolls sideways ' + (root.scrollWidth - w) + 'px'); }
    else for (const page of document.querySelectorAll('[data-page]:not([data-page="cover"])')) {
      if (getComputedStyle(page).display === 'contents' || !page.offsetWidth) continue;
      page.classList.add('flat'); const edge = page.getBoundingClientRect(), name = page.dataset.page;
      for (const e of page.querySelectorAll(text)) {
        if (!seen(e) || e.closest('.clip-b')) continue;
        const q = e.getBoundingClientRect(), box = e.closest('.clip-f, .job, .letter')?.getBoundingClientRect() ?? edge, out = Math.max(q.bottom - box.bottom, box.top - q.top, q.right - box.right, box.left - q.left);
        if (out > 1) bad.push(`${name} "${e.textContent.trim().slice(0, 18)}" spills ${Math.round(out)}px`);
        const small = parseFloat(getComputedStyle(e).fontSize) * k; if (small < 13.9) bad.push(`${name} "${e.textContent.trim().slice(0, 18)}" is ${small.toFixed(1)}px`);
      }
      for (const f of page.querySelectorAll('.clip-f')) { const t = f.querySelector('.clip-text').getBoundingClientRect().bottom - f.querySelector('.clip-row').getBoundingClientRect().top; if (t > 1) bad.push(`${name} words on links ${Math.round(t)}px`); const a = f.querySelector('.clip-art').getBoundingClientRect(); if (Math.min(a.width, a.height) < 60) bad.push(`${name} picture only ${Math.round(a.width)}x${Math.round(a.height)}`); }
      for (const back of page.querySelectorAll('.clip-b')) if (back.offsetHeight > edge.height - 8) bad.push(`${name} back taller than its page by ${Math.round(back.offsetHeight - edge.height)}px`);
      page.classList.remove('flat');
    }
    return { on, bad, info: on ? `${css.getPropertyValue('--pw')} x ${css.getPropertyValue('--ph')}, x${k.toFixed(2)}, fit ${css.getPropertyValue('--fit')}, ${root.className.replace(/\b(js|is-3d|set|lenis|gl|gl-in)\b/g, '').replace(/ +/g, ' ').trim()}` : 'flat' };
  }, width);
  const ok = r.on === want && !r.bad.length && !notes.some((n) => n.startsWith('ERROR')); if (!ok) failed++;
  lines.push(`${ok ? 'PASS' : 'FAIL'}  ${size.padEnd(10)} ${r.info}${r.bad.length ? '  | ' + r.bad.slice(0, 6).join(' ; ') : ''}${want ? notes.map((n) => '  | ' + n).join('') : ''}`);
  await c.close();
} }));
await b.close();
console.log(lines.sort((x, y) => parseInt(x.slice(6)) - parseInt(y.slice(6))).join('\n')); process.exitCode = failed ? 1 : 0;
