// Run it on both servers: `npm test` with the built site, and `npm test -- http://localhost:4321/` with `npm run dev`.
// Behaviour checks: settling, jumps, keys, skip, fallbacks, links. Each case runs in its own page, in parallel.
import { chromium } from 'playwright';
const url = process.argv[2] ?? 'http://127.0.0.1:4321/';
const gpu = ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ channel: 'chrome', args: gpu });
const results = [];
const check = (name, ok, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? '  (' + detail + ')' : ''}`);
const at = (p) => p.evaluate(() => { const n = document.documentElement.classList.contains('single') ? 15 : 7; return +((scrollY / (document.documentElement.scrollHeight - innerHeight)) * n).toFixed(3); });
const to = (p, t) => p.evaluate((t) => { const n = document.documentElement.classList.contains('single') ? 15 : 7; scrollTo(0, ((document.documentElement.scrollHeight - innerHeight) * t) / n); }, t);
const open = async (opts = {}, hash = '') => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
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
  for (const [id, stop] of [['projects', 2], ['skills', 4], ['experience', 5], ['contact', 6], ['about', 1]]) {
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
  const p = await open({}, '#skills'); await ready(p); await until(p, 4); await p.waitForTimeout(500);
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
  await ready(p); await until(p, 6);
  await p.click('.send'); check('an empty form is not sent', !sent);
  await p.fill('#fn', 'Test'); await p.fill('#fe', 'test@example.com'); await p.fill('#fm', 'Hello');
  await p.click('.send'); await p.waitForTimeout(500);
  check('a failed send says so and keeps the message', (await p.innerText('.l-status')).startsWith('Your message was not sent') && (await p.inputValue('#fm')) === 'Hello');
  answer = 200; await p.click('.send');
  check('a confirmed send flies the envelope and closes the magazine', (await p.waitForSelector('.m-env', { timeout: 3000 }).then(() => true, () => false)) && (await until(p, 7, 9000)) && ['name', 'email', 'message'].every((f) => sent.includes(`name="${f}"`)));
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
  check('phone: index menu opens The Stack', await until(p, 8, 9000), await at(p)); await ready(p); await to(p, 5); await until(p, 5);
  await p.tap('.clip >> nth=0 >> text=Turn over'); await p.waitForTimeout(1000); check('phone: tapping turns a clipping', !!(await p.$('.clip.open')));
};
const queue = Object.entries(cases);
await Promise.all([1, 2, 3, 4].map(async () => { for (let c; (c = queue.shift()); ) await c[1]().catch((e) => check(c[0], false, e.message.split('\n')[0])); }));
await browser.close();
console.log(results.sort().join('\n'));
process.exitCode = results.some((r) => r.startsWith('FAIL')) ? 1 : 0;
