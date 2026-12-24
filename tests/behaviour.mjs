// Run it on both servers: `npm test` with the built site, and `npm test -- http://localhost:4321/` with `npm run dev`.
// Behaviour checks: settling, jumps, keys, skip, fallbacks, links. Each case runs in its own page, in parallel.
import { chromium } from 'playwright';
import { AsyncLocalStorage } from 'node:async_hooks';
const own = new AsyncLocalStorage();
const url = process.argv[2] ?? 'http://127.0.0.1:4321/';
const gpu = ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ channel: 'chrome', args: gpu });
const results = [];
const check = (name, ok, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? '  (' + detail + ')' : ''}`);
const at = (p) => p.evaluate(() => { const n = document.documentElement.classList.contains('single') ? 18 : 9; return +((scrollY / (document.documentElement.scrollHeight - innerHeight)) * n).toFixed(3); });
// Waits for a glide that is still finishing, which would otherwise pull the page back.
const to = async (p, t) => { await p.waitForFunction(() => !document.documentElement.classList.contains('lenis-scrolling'), null, { timeout: 5000 }).catch(() => {}); return jump(p, t); };
const jump = (p, t) => p.evaluate((t) => { const n = document.documentElement.classList.contains('single') ? 18 : 9; scrollTo(0, ((document.documentElement.scrollHeight - innerHeight) * t) / n); }, t);
const open = async (opts = {}, hash = '') => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  own.getStore()?.push(ctx);
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && p.errors.push(m.text()));
  await p.goto(url + hash);
  return p;
};
const ready = (p) => p.waitForFunction(() => document.documentElement.classList.contains('gl'), null, { timeout: 15000 });

const until = async (p, t, ms = 6000) => { const end = Date.now() + ms; let v; do { v = await at(p); if (Math.abs(v - t) < 0.004) { await p.waitForTimeout(250); v = await at(p); if (Math.abs(v - t) < 0.004) return true; } await p.waitForTimeout(80); } while (Date.now() < end); return false; };

const cases = {
  async settle() {
    const p = await open(); await ready(p);
    await to(p, 0.27); check('stop early in the turn: settles back on the cover', await until(p, 0), await at(p));
    await to(p, 0.45); check('stop late in the turn: settles on The Engineer', await until(p, 1), await at(p));
    check('no script errors', !p.errors.length, p.errors.join(' | '));
  },
  async wheel() {
    const p = await open(); await ready(p); await p.mouse.move(700, 500);
    let n = 0; while ((await at(p)) < 0.36 && n < 40) { await p.mouse.wheel(0, 100); await p.waitForTimeout(40); n++; }
    check('mouse wheel opens the magazine', await until(p, 1), n + ' notches');
  },
  async keysAndIndex() {
    const p = await open(); await ready(p);
    await p.keyboard.press('ArrowRight'); check('arrow key turns the page', await until(p, 1));
    await p.keyboard.press('ArrowLeft'); check('arrow key turns back', await until(p, 0));
    await p.click('.bar-index a[href="#about"]'); check('index link reaches The Engineer', await until(p, 1));
    const stats = await p.$$eval('.tab .sr', (e) => e.map((x) => x.textContent).join(' ')); check('stats keep their real values', stats === '14+ 500+ 99.3% 75% 2+ 3', stats);
    const reels = await p.$$eval('.tab', (tabs) => tabs.map((t) => [...t.querySelectorAll('.reel i')].map((i) => Math.round(-new DOMMatrix(getComputedStyle(i).transform).f / parseFloat(getComputedStyle(i).height) * 100) / 100).join('')).join(' '));
    check('counters stop on the right digits', reels === '14 500 993 75 2 3', reels);
    const thin = await p.$$eval('.tab .reel', (r) => r.filter((x) => { const q = x.getBoundingClientRect(); return q.width < 8 || q.height < 16; }).length); check('every counter digit can really be seen', !thin, thin + ' hidden');
  },
  async deepLink() { const p = await open({}, '#about'); await ready(p); check('link to #about opens there', await until(p, 1)); },
  async skip() {
    const p = await open(); await ready(p); await p.click('#skip'); await p.waitForLoadState('load'); await p.waitForTimeout(400);
    check('"Skip animation" shows the static magazine', await p.evaluate(() => !document.documentElement.classList.contains('is-3d') && document.body.innerText.includes('Certifications')));
    await p.click('#skip'); await ready(p); check('"Play animation" brings 3D back', true);
  },
  async reduced() { const p = await open({ reducedMotion: 'reduce' }); await p.waitForTimeout(600); check('reduced motion: static layout, no canvas', await p.evaluate(() => !document.querySelector('canvas') && document.body.innerText.includes('99.3%'))); },
  async noJs() { const p = await open({ javaScriptEnabled: false }); const t = await p.locator('main').innerText(); check('no JavaScript: all text and stats readable', ['Vijayapura', '500+', '99.3%', 'Infosys Springboard', 'Basaveshwar'].every((s) => t.includes(s))); },
  async noWebgl() {
    const b = await chromium.launch({ channel: 'chrome', args: ['--disable-gpu', '--disable-3d-apis'] });
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); await p.goto(url); check('WebGL blocked: static layout', await p.waitForFunction(() => !document.documentElement.classList.contains('is-3d'), null, { timeout: 9000 }).then(() => true, () => false)); await b.close();
  },
  async resize() {
    const p = await open(); await ready(p); await to(p, 1); await p.waitForTimeout(300); await p.setViewportSize({ width: 1366, height: 641 }); await p.waitForTimeout(1500);
    check('resizing keeps the page and stays 3D', (await at(p)) > 0.99 && (await p.evaluate(() => document.documentElement.classList.contains('gl'))), await at(p));
    await p.setViewportSize({ width: 800, height: 380 }); await p.waitForTimeout(1200); check('tiny window falls back to static', await p.evaluate(() => !document.documentElement.classList.contains('is-3d')));
  },
  async focus() {
    const p = await open(); await ready(p); await p.keyboard.press('Tab'); await p.keyboard.press('Tab');
    check('keyboard focus is visible on the bar', await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle !== 'none' && !!document.activeElement.closest('.bar')));
    const r = await p.request.get(new URL('/resume.pdf', url).href); check('/resume.pdf downloads', r.ok() && r.headers()['content-type'] === 'application/pdf', (await r.body()).length + ' bytes');
    for (const f of ['robots.txt', 'sitemap.xml', 'og-image.jpg', 'google09f71bb6a0220951.html']) check('/' + f, (await p.request.get(new URL('/' + f, url).href)).ok());
  },
};
// Stat labels must stay inside their cards, in the flat version at every width.
cases.cards = async () => {
  const p = await open({ reducedMotion: 'reduce' }), bad = [];
  for (const width of [390, 899, 900, 1024, 1300, 1439, 1440, 1512, 1920]) {
    await p.setViewportSize({ width, height: 800 });
    if (await p.$$eval('.tab', (t) => t.some((c) => { const q = c.getBoundingClientRect(), g = document.createRange(); return [...c.children].some((e) => { g.selectNodeContents(e); const r = g.getBoundingClientRect(); return r.left < q.left + 1 || r.right > q.right - 1; }); }))) bad.push(width);
  }
  check('stat labels fit their cards', !bad.length, bad.join(' '));
};
// Every index entry is a real link that opens its page.
cases.index = async () => {
  const p = await open(); await ready(p); const names = [];
  for (const [id, stop] of [['projects', 2], ['skills', 6], ['experience', 7], ['contact', 8], ['about', 1]]) {
    await p.click(`.bar-index a[href="#${id}"]`);
    if (!(await until(p, stop)) || (await p.getAttribute(`.bar-index a[href="#${id}"]`, 'aria-current')) !== 'location') names.push(id);
  }
  check('every index entry opens its page', !names.length, names.join(' '));
  await p.keyboard.press('Home'); await until(p, 0); await p.click('text=Explore the Work'); check('"Explore the Work" opens The Work', await until(p, 2));
};
cases.clippings = async () => {
  const p = await open({}, '#projects'); await ready(p); await to(p, 3); await until(p, 3);
  const links = await p.$$eval('.clip-f a', (a) => a.filter((x) => /^https:/.test(x.href)).length); check('nine clippings, each with its link on the front', links === 9, links);
  await p.click('.clip >> nth=0 >> text=Turn over'); await p.waitForTimeout(1000);
  check('a clipping turns over', await p.locator('.clip.open .clip-b').getByText('Llama 3.3 70B').isVisible());
  await p.click('.clip.open >> text=Turn back'); await p.waitForTimeout(1000); check('and turns back', !(await p.$('.clip.open')));
};
cases.stack = async () => {
  const p = await open({}, '#skills'); await ready(p); await until(p, 6); await p.waitForTimeout(500);
  const seen = () => p.$$eval('.tags li, .hub', (e) => e.filter((x) => { const r = x.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 52 && r.bottom <= innerHeight; }).length);
  check('all 35 skills and 6 groups on screen without dragging', (await seen()) === 41, await seen());
  await p.click('.grp-3 .hub button'); check('choosing a group lights it and names its projects', (await p.$('.grp-3.lit')) && (await p.locator('.grp-3 .used').innerText()).includes('Crop Recommendation'));
  await p.mouse.move(700, 480); await p.mouse.down(); await p.mouse.move(1000, 480, { steps: 5 }); await p.waitForTimeout(100);
  const turned = await p.$eval('.hub', (h) => h.style.transform); await p.mouse.up(); await p.waitForTimeout(1800);
  check('dragging turns the network and it springs back', turned !== (await p.$eval('.hub', (h) => h.style.transform)) && (await seen()) === 41);
};
// Formspree is intercepted, so nothing is really sent.
cases.form = async () => {
  const p = await open({}, '#contact'); let answer = 500, sent = '';
  await p.route('https://formspree.io/**', (r) => { sent = r.request().postData(); return r.fulfill({ status: answer, contentType: 'application/json', body: '{}' }); });
  await ready(p); await until(p, 8);
  await p.click('.send'); check('an empty form is not sent', !sent);
  await p.fill('#fn', 'Test'); await p.fill('#fe', 'test@example.com'); await p.fill('#fm', 'Hello');
  await p.click('.send'); await p.waitForTimeout(500);
  check('a failed send says so and keeps the message', (await p.innerText('.l-status')).startsWith('Your message was not sent') && (await p.inputValue('#fm')) === 'Hello');
  answer = 200; await p.click('.send');
  check('a confirmed send flies the envelope and closes the magazine', (await p.waitForSelector('.m-env', { timeout: 3000 }).then(() => true, () => false)) && (await until(p, 9, 9000)) && ['name', 'email', 'message'].every((f) => sent.includes(`name="${f}"`)));
};
// Every card, on every spread and on phones: its back must stay on the screen, with its last line showing.
// Resolves once a card has begun to turn and then stopped moving.
const still = (card) => card.evaluate((c) => new Promise((done) => { const t0 = performance.now(); let last = '', since = t0; (function f(t) { const m = c.style.transform; if (m !== last) { last = m; since = t; } t - since > 250 && t - t0 > 500 ? done() : requestAnimationFrame(f); })(t0); }));
const backs = (label, opts, pages) => async () => {
  const p = await open(opts, '#projects'), lost = [], blank = []; await ready(p);
  for (const [page, stop] of pages) {
    await to(p, stop); await until(p, stop);
    for (const card of await p.locator(`[data-page="${page}"] .clip`).all()) {
      const name = await card.locator('h4').innerText();
      if (!(await card.locator('.clip-art').evaluate((i) => i.complete && i.naturalWidth > 0))) blank.push(name);
      await card.locator('.clip-f .turn').click(); await still(card);
      if (!(await card.locator('.clip-b').evaluate((b) => { const r = b.getBoundingClientRect(), l = b.lastElementChild.getBoundingClientRect(); return r.top >= 48 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1 && l.bottom <= r.bottom + 1; }))) lost.push(name);
      await card.locator('.clip-b .turn').click(); await still(card);
    }
  }
  check(`${label}: every back fits on the screen`, !lost.length, lost.join(', ')); check(`${label}: every picture loads`, !blank.length, blank.join(', '));
};
const small = { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true };
for (const n of [1, 2, 3]) {
  cases['backs' + n] = backs(`clippings ${n} of 3`, {}, [['K' + n, 2 + n]]);
  cases['phoneBacks' + n] = backs(`phone clippings ${n} of 3`, small, [[`K${n}a`, 3 + 2 * n], [`K${n}b`, 4 + 2 * n]]);
}
// Nothing may push the scene: not focus, not find-in-page.
cases.still = async () => {
  const p = await open({}, '#projects'); await ready(p); await to(p, 3); await until(p, 3);
  await p.evaluate(() => { for (const e of document.querySelectorAll('#stage a, #stage button')) { e.focus(); e.scrollIntoView(); } }); await p.waitForTimeout(400);
  check('the scene itself never scrolls', (await p.$eval('#stage', (s) => s.scrollTop + s.scrollLeft)) === 0);
};
cases.arrows = async () => {
  const p = await open(); await ready(p); await p.setViewportSize({ width: 1600, height: 800 }); await p.waitForTimeout(900); await p.click('.turner-next'); check('the arrow beside the page turns it', await until(p, 1));
  await p.click('.turner-prev'); check('and the other arrow turns it back', await until(p, 0));
  await to(p, 9); await until(p, 9); await p.click('text=Back to the cover'); check('"Back to the cover" closes the loop', await until(p, 0, 12000));
};
cases.shrink = async () => {
  const p = await open(); await ready(p); await to(p, 4); await until(p, 4);
  await p.setViewportSize({ width: 700, height: 350 }); await p.waitForTimeout(700);
  check('flat version never scrolls sideways', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(900);
  check('3D comes back when the window grows, on the same page', (await p.evaluate(() => document.documentElement.classList.contains('gl'))) && (await until(p, 4)), await at(p));
};
cases.phone = async () => {
  const p = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); await p.tap('.bar-menu summary'); await p.tap('.bar-menu a[href="#skills"]');
  check('phone: index menu opens The Stack', await until(p, 11, 9000), await at(p)); await ready(p); await to(p, 5); await until(p, 5);
  await p.tap('.clip >> nth=0 >> text=Turn over'); await p.waitForTimeout(1000); check('phone: tapping turns a clipping', !!(await p.$('.clip.open')));
};
// Real touches, sent through the browser: a flick to the side turns the page, a slow drag or a tap does not.
cases.swipe = async () => {
  const p = await open({ viewport: { width: 412, height: 785 }, isMobile: true, hasTouch: true }); await ready(p); const cdp = await p.context().newCDPSession(p);
  const flick = async (x0, x1, y, step = 0) => { const send = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }); const all = [send('touchStart', x0)]; for (let i = 1; i <= 4; i++) { all.push(send('touchMove', x0 + ((x1 - x0) * i) / 4)); if (step) await p.waitForTimeout(step); } await Promise.all([...all, send('touchEnd')]); };
  await flick(330, 90, 300); check('phone: a flick to the left turns the page', await until(p, 1), await at(p));
  await flick(330, 90, 500); check('phone: and again', await until(p, 2), await at(p));
  await flick(90, 330, 400); check('phone: a flick to the right turns back', await until(p, 1), await at(p));
  await flick(330, 90, 400, 200); await p.waitForTimeout(1300); check('phone: a slow drag does not', (await at(p)) === 1, await at(p));
  check('phone: the counter shows the page', (await p.innerText('#count')) === '2 / 19', await p.innerText('#count'));
  await p.tap('.turner-next'); check('phone: the arrow under the page turns it', await until(p, 2), await at(p));
};
// The browser's own bar slides away on a phone: the page must stay, and the counter gains its place.
cases.addressBar = async () => {
  const p = await open({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true }); await ready(p); await to(p, 5); await until(p, 5);
  const size = () => p.evaluate(() => document.documentElement.style.getPropertyValue('--ph')), before = await size();
  await p.setViewportSize({ width: 390, height: 745 }); await p.waitForTimeout(700);
  check('phone: hiding the address bar keeps the page and shows the counter', (await size()) === before && (await p.isVisible('#count')) && (await p.evaluate(() => document.documentElement.classList.contains('gl'))));
};
// A page that rests must stop drawing, or it drains the battery.
cases.rests = async () => {
  const p = await open(); await ready(p); const busy = [];
  await p.evaluate(() => { window.__d = 0; const P = WebGL2RenderingContext.prototype, o = P.drawElements; P.drawElements = function (...a) { window.__d++; return o.apply(this, a); }; });
  for (const n of [1, 3, 6, 7, 9]) { await to(p, n); await p.waitForTimeout(3200); const a = await p.evaluate(() => window.__d); await p.waitForTimeout(400); if ((await p.evaluate(() => window.__d)) !== a) busy.push(n); }
  check('nothing is drawn while a page rests', !busy.length, busy.join(' '));
};
const long = ['arrows', 'rests', 'form', 'index', 'skip', 'swipe']; // these start first
const queue = Object.entries(cases).sort((a, b) => long.includes(b[0]) - long.includes(a[0])).filter(([n]) => !process.argv[3] || process.argv[3].split(',').includes(n)); // e.g. npm test -- http://localhost:4330/ swipe,form
// Each case closes its own pages, so later cases do not compete with a crowd of open ones.
// `npm run dev` sends hundreds of small files, so it gets fewer pages at a time.
const dev = (await (await fetch(url)).text()).includes('/@vite/client');
await Promise.all((dev ? [1, 2, 3] : [1, 2, 3, 4, 5, 6]).map(async () => {
  for (let c; (c = queue.shift()); ) {
    const mine = [], began = Date.now();
    await own.run(mine, () => c[1]().catch((e) => check(c[0], false, e.message.split('\n')[0])));
    await Promise.all(mine.map((x) => x.close()));
    if (process.env.TIMES) console.log(c[0], Math.round((Date.now() - began) / 1000) + 's');
  }
}));
await browser.close();
console.log(results.sort().join('\n'));
process.exitCode = results.some((r) => r.startsWith('FAIL')) ? 1 : 0;
