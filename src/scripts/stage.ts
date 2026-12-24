// Scroll engine: builds the timeline, places the HTML pages, and swaps each page
// between live HTML (lying flat) and its picture copy (moving).
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';
import { applyLayout, coverPose, cssMatrix, measure, move, pagerFits, readPose, turnY, viewProjection, type Layout } from './camera';
import { closedGate, innerFlaps, pageArt } from './artwork';
import { paint, sketch } from './painter';
import * as pops from './pops';
import { S, canvas, pause, world, type Box, type Face } from './world';

gsap.registerPlugin(ScrollTrigger, SplitText);

const root = document.documentElement;
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const $$ = <T extends HTMLElement>(s: string) => [...document.querySelectorAll<T>(s)];

/* ---------- the magazine ---------- */
interface Stop { id: string; pages: string[] }
/** Pages that cover both halves of the open magazine. */
const WIDE = new Set(['G', 'K1', 'K2', 'K3', 'N', 'X', 'S']);
const wide = (page: string) => !L.single && WIDE.has(page);
const OPEN_MAGAZINE: Stop[] = [
  { id: 'home', pages: ['cover'] }, { id: 'about', pages: ['A', 'R'] }, { id: 'projects', pages: ['G'] }, 
  { id: 'projects', pages: ['K1'] }, { id: 'projects', pages: ['K2'] }, { id: 'projects', pages: ['K3'] },
  { id: 'skills', pages: ['N'] }, { id: 'experience', pages: ['X'] }, { id: 'contact', pages: ['S'] }, { id: 'back', pages: ['Z'] },
];
const ONE_PAGE: Stop[] = [
  ['home', 'cover'], ['about', 'A'], ['about', 'B'], ['about', 'C'], ['projects', 'G1'], ['projects', 'K1a'], ['projects', 'K1b'], ['projects', 'K2a'], ['projects', 'K2b'], ['projects', 'K3a'], ['projects', 'K3b'],
  ['skills', 'N1'], ['skills', 'N2'], ['experience', 'X1'], ['experience', 'X2'], ['experience', 'X3'], ['contact', 'S1'], ['contact', 'S2'], ['back', 'Z'],
].map(([id, page]) => ({ id, pages: [page] }));

/** One turn of the page, in timeline units. The sheet moves between openAt and landAt; pop-ups fold before it and rise after it. */
const OPEN = 0.08, TURN = 0.52;
const isGate = (i: number) => /^G/.test(stops[i]?.pages[0] ?? '');
const openAt = (i: number) => (isGate(i) ? 0.24 : OPEN); // the gatefold has to shut first
const landAt = (i: number) => openAt(i) + TURN;
const midAt = (i: number) => openAt(i) + TURN / 2;
const TURN_SCREENS = { wide: 0.9, single: 0.72 }; // scroll length of one transition, in screen heights
const PRINT = 0.004; // height of the printed surface: half a sheet's thickness

let L: Layout;
let stage: HTMLElement;
let tl: gsap.core.Timeline;
let lenis: Lenis;
let stops: Stop[] = [];
let seg = 1;
let split: SplitText | null = null;
let trigger: ScrollTrigger | null = null;
let dirty = true;
let tick: (time: number) => void = () => {};

const pages: Record<string, HTMLElement> = {};
const pageEl = (name: string) => (pages[name] ??= $(`[data-page="${name}"]`));
const last = () => stops.length - 1;
const stopOf = (page: string) => stops.findIndex((s) => s.pages.includes(page));
const active = () => root.classList.contains('is-3d');

/** Writes a style only when it changes, so an idle frame costs nothing. */
let written = new WeakMap<HTMLElement, Record<string, string>>();
function put(el: HTMLElement, prop: string, value: string) {
  let seen = written.get(el);
  if (!seen) written.set(el, (seen = {}));
  if (seen[prop] === value) return;
  seen[prop] = value;
  el.style.setProperty(prop, value);
}
let ui: { cover: HTMLElement; lamp: HTMLElement; gobo: HTMLElement; prev: HTMLElement; next: HTMLElement; count: HTMLElement; line: HTMLElement; desk: HTMLElement; art: HTMLElement; masthead: HTMLElement; bio: HTMLElement; tabs: HTMLElement[]; goto: HTMLElement[] };

/* ---------- mechanical counters ---------- */
interface Reel { strip: HTMLElement; unit: number; from: number; to: number }
let reels: { total: number; reels: Reel[] }[] = [];

function buildCounters() {
  root.classList.add('set'); // the digits are measured here, so their page has to be laid out
  reels = $$('[data-num]').map((el) => {
    const value = el.dataset.num!;
    el.innerHTML = `<span class="sr">${value}</span>`;
    const shown = document.createElement('span');
    shown.setAttribute('aria-hidden', 'true');
    const digits = value.replace(/\D/g, '');
    let unit = 10 ** (digits.length - 1);
    const list: Reel[] = [];
    for (const ch of value) {
      if (/\d/.test(ch)) {
        const reel = document.createElement('span');
        reel.className = 'reel';
        reel.innerHTML = '<i>' + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => `<b>${n}</b>`).join('') + '</i>';
        shown.append(reel);
        list.push({ strip: reel.firstElementChild as HTMLElement, unit, from: 0, to: 0 });
        unit /= 10;
      } else shown.append(ch);
    }
    el.append(shown);
    // Each window goes from the width of its 0 to the width of the digit it stops on.
    list.forEach((r, i) => {
      const range = document.createRange(), em = parseFloat(getComputedStyle(r.strip).fontSize);
      const wide = (n: number) => { range.selectNodeContents(r.strip.children[n]); return range.getBoundingClientRect().width / em; };
      r.from = wide(0); r.to = wide(+digits[i]);
    });
    return { total: +digits, reels: list };
  });
}
function setCounters(p: number) {
  for (const n of reels) {
    const v = n.total * p;
    for (const r of n.reels) {
      const x = v / r.unit;
      const roll = r.unit === 1 ? x % 10 : (Math.floor(x) % 10) + Math.max(0, (v % r.unit) - (r.unit - 1));
      put(r.strip, 'transform', `translateY(${(-roll * 1.1).toFixed(3)}em)`);
      put(r.strip.parentElement!, 'width', `${(r.from + (r.to - r.from) * p).toFixed(3)}em`);
    }
  }
}

/* ---------- picture copies ---------- */
const OXBLOOD = '#6B1A24', PAPER = '#F2E8D8';
const paperOf = (page: string) => (/^(cover|G|Z)/.test(page) ? OXBLOOD : PAPER);
const widthOf = (page: string) => (wide(page) ? L.W * 2 : L.W);
const leftOf = (page: string) => (L.single || !(wide(page) || page === 'A' || page === 'Z') ? 0 : -L.w);
const counts = (page: string) => page === 'R' || page === 'B' || page === 'C';

/** Every picture the magazine needs, nearest pages first. */
function keysFrom(stop: number) {
  const near = stops.map((s, i) => ({ s, d: Math.abs(i - stop) })).sort((a, b) => a.d - b.d).flatMap((x) => x.s.pages);
  return near.flatMap((p) => (p === world.gate.page ? [p, p + '#', p + '~', 'G='] : p === 'A' ? ['A', 'A^', 'A~'] : p === 'Z' ? ['Z', 'Z~'] : counts(p) ? [p, p + '+'] : [p]));
}
function takePicture(key: string) {
  const near = Math.min(Math.max(devicePixelRatio, 1.25), 1.75);
  let scale = Math.min(2.1, (key === 'cover' || /^[ARBC]/.test(key) ? near : Math.min(near, 1.5)) * L.k);
  if (L.single) scale = Math.min(scale, Math.sqrt(1.6e6 / (L.W * L.H))); // large tablets: keep the pictures' memory in bounds
  const page = key.replace(/[+#~=^]$/, ''), W = widthOf(page), left = leftOf(page), art = pageArt(page, L, left);
  world.pictures[key] =
    key === 'G=' ? sketch(L.single ? L.W : L.W * 2, L.H, 1, (c) => innerFlaps(c, L))
    : key.endsWith('#') ? sketch(W, L.H, 1.25, (c) => closedGate(c, W, L.H))
    : key.endsWith('~') ? sketch(W, L.H, page === 'A' ? 1.25 : 1, (c) => { c.fillStyle = paperOf(page); c.fillRect(0, 0, W, L.H); art!(c); })
    : paint(pageEl(page), W, L.H, scale, {
      paper: paperOf(page), done: key.endsWith('+') || !counts(page), skip: key.endsWith('^') ? '[data-photo]' : undefined,
      under: art ?? (/^N/.test(page) ? (c) => pops.printLinks(page, c, left) : undefined),
    });
  canvas.attach?.(key);
}
/** Waits for the images on one page. They load after the cover, page by page. */
const loaded = (key: string) => {
  const page = key.replace(/[+#~=^]$/, '');
  return Promise.all((pages[page] || key !== 'G=' ? [...pageEl(page).querySelectorAll('img')] : []).map((i) => { i.loading = 'eager'; return i.decode().catch(() => {}); }));
};
let batch = 0;
/** Takes the remaining pictures while the reader is idle, or at once when a page is about to be needed. */
async function takeRest() {
  const mine = ++batch;
  for (const key of keysFrom(Math.round(tl.time()))) {
    if (world.pictures[key]) continue;
    await new Promise<void>((done) => ('requestIdleCallback' in window ? requestIdleCallback(() => done(), { timeout: 250 }) : setTimeout(done, 60)));
    if (mine !== batch || !active()) return;
    await loaded(key);
    if (mine !== batch || !active()) return;
    if (!world.pictures[key]) takePicture(key);
    dirty = true;
  }
}
/** Which picture a page shows at this moment, or null while its HTML is live. */
world.pick = (page) => {
  const t = tl.time(), i = stopOf(page);
  if (page === world.gate.page) {
    const arriving = S.turn[i - 1], leaving = S.turn[i];
    return world.live.has(page) ? page + '~' : leaving > 0 || arriving < 1 ? page + '#' : page;
  }
  if (world.live.has(page)) return page === 'A' || page === 'Z' ? page + '~' : null;
  if (page === 'A' && S.photo > 0.002) return 'A^';
  return counts(page) && t > i - 0.02 ? page + '+' : page;
};

/** Where a pop-up sits on its page, read from the HTML layout. */
function boxOf(el: HTMLElement, page: string, left: number): Box {
  const p = pageEl(page);
  p.classList.add('flat');
  const a = el.getBoundingClientRect(), b = p.getBoundingClientRect();
  p.classList.remove('flat');
  return { x: left + (a.left - b.left) / L.ppu, y: L.h / 2 - (a.bottom - b.top) / L.ppu, w: a.width / L.ppu, h: a.height / L.ppu };
}

/** Everything must fit its page. If it doesn't (tiny window, huge text), use the static magazine. Returns what doesn't fit. */
function misfit(): string | null {
  for (const n of stops.flatMap((s) => s.pages)) {
    const p = pageEl(n);
    p.classList.add('flat');
    const edge = p.getBoundingClientRect();
    const bad = [...p.querySelectorAll<HTMLElement>('p, li, h2, h3, h4, a, button, label, textarea')].find((c) => {
      if (c.closest('.clip-b, .sr, .used, .folio')) return false;
      const r = c.getBoundingClientRect(), row = c.matches('.clip-f .clip-text') && c.nextElementSibling!.getBoundingClientRect();
      if (row && r.bottom > row.top + 2) return true;
      const box = c.closest('.clip-f, .job, .letter')?.getBoundingClientRect() ?? edge;
      return r.width && (r.bottom > Math.min(edge.bottom, box.bottom) + 1 || r.top < edge.top - 1 || r.right > Math.min(edge.right, box.right) + 1 || r.left < edge.left - 1);
    }) ?? overlap(p);
    p.classList.remove('flat');
    if (bad) return `page ${n}: "${bad.textContent!.trim().slice(0, 40)}"`;
  }
  return null;
}
function overlap(p: HTMLElement) {
  const blocks = [...p.querySelectorAll<HTMLElement>('h2, .ea-side blockquote, .edu, .avail, .bio, .certs, .stats, .lede, .hub, .tags, .g-hl, .job, .k-top, .clip')].map((b) => ({ b, r: b.getBoundingClientRect() })).filter((x) => x.r.width);
  return blocks.find(({ r: a }, i) => blocks.some(({ r: b }, j) => i < j && !(a.bottom <= b.top + 1 || b.bottom <= a.top + 1 || a.right <= b.left + 1 || b.right <= a.left + 1)))?.b;
}

/* ---------- timeline ---------- */
function buildTimeline() {
  const cover = coverPose(L), read = readPose(L), statsAt = L.single ? 3 : 1;
  Object.assign(S.pose, cover);
  S.depth = 1; S.desk = 1; S.photo = 0; S.count = 0; S.ink = 0; S.glint = 0; S.tabs.fill(0);
  S.turn = stops.slice(1).map(() => 0);
  S.pop = stops.map(() => 0);
  tl?.kill();
  tl = gsap.timeline({ paused: true, defaults: { ease: 'none' } });

  // Cover opens.
  const LAND = landAt(0);
  tl.to(S, { desk: 0, duration: 0.14 }, 0)
    .to(S, { depth: 0, duration: OPEN, ease: 'power1.inOut' }, 0)
    .to(S, { glint: 1, duration: LAND - 0.1 }, 0)
    .to(S.pose, { yaw: 0, px: 0, py: read.py, tx: read.tx, duration: 0.5, ease: 'power2.inOut' }, 0.02)
    .to(S.pose, { zoom: L.single ? 1.3 : 1.52, duration: 0.3, ease: 'sine.inOut' }, 0)
    .to(S.pose, { zoom: 1.1, duration: 0.3, ease: 'sine.inOut' }, 0.32)
    .to(S.pose, { pitch: L.single ? 19 : 27, duration: 0.5, ease: 'sine.inOut' }, 0)
    .to(S.pose, { pitch: 0, zoom: 1, duration: 0.34, ease: 'power2.inOut' }, 0.63)
    .to(S.turn, { 0: 1, duration: LAND - OPEN, ease: 'sine.inOut' }, OPEN)
    .to(S, { photo: 1, duration: 0.27, ease: 'power2.out' }, 0.72) // the page lands first, then the photo stands up
    .to(S, { photo: 0, duration: OPEN * 0.9, ease: 'power1.in' }, 1);

  tl.to(S, { ink: 1, duration: 0.3 }, L.single ? 1.62 : 0.64);
  const tabsAt = L.single ? 2.6 : 0.66;
  S.tabs.forEach((_, i) => tl.to(S.tabs, { [i]: 1, duration: 0.17, ease: 'back.out(1.6)' }, tabsAt + i * 0.022).to(S.tabs, { [i]: 0, duration: OPEN * 0.9 }, statsAt));
  tl.to(S, { count: 1, duration: 0.27, ease: 'power2.out' }, tabsAt + 0.05);

  // Every later page: fold the pop-ups, turn, land, let the next ones rise.
  for (let i = 1; i < last(); i++) {
    const open = openAt(i), land = landAt(i), closing = i === last() - 1;
    tl.to(S.pose, { pitch: L.single ? 13 : 17, zoom: L.single ? 1.05 : 1.1, duration: 0.3, ease: 'sine.inOut' }, i + open * 0.6)
      .to(S.pose, { pitch: 0, zoom: 1, duration: 0.34, ease: 'sine.inOut' }, i + land - 0.1)
      .to(S.turn, { [i]: 1, duration: land - open, ease: 'sine.inOut' }, i + open);
    if (closing && !L.single) tl.to(S.pose, { tx: -L.w / 2, duration: 0.6, ease: 'sine.inOut' }, i + open);
  }
  for (let i = 1; i <= last(); i++) {
    tl.to(S.pop, { [i]: 1, duration: 1.0 - landAt(i - 1), ease: 'none' }, i - 1 + landAt(i - 1) - 0.02);
    if (i < last()) tl.to(S.pop, { [i]: 0, duration: openAt(i) - 0.01, ease: isGate(i) ? 'none' : 'power1.in' }, i);
  }
  tl.set({}, {}, last());
}

/* ---------- each frame ---------- */
let shownAt = 0, counted = -1;
function sync() {
  const t = tl.time();
  // Cursor tilt: strong on the cover, gone while a page turns, gentle on an open page so its pop-ups show their depth.
  const face = Math.max(1 - Math.min(1, t / 0.5), t > 0.6 ? 0.34 * Math.max(0, 1 - S.pose.pitch / 9) : 0);
  const tilt = { x: S.tilt.x * face, y: S.tilt.y * face };
  world.tilt = tilt;
  const vp = viewProjection(L, S.pose, world.tilt);
  const live = world.live;
  live.clear();
  // A new page: put the last one's pop-ups to rest, before this page starts its own.
  const at = nearest(t), where = stops[at].id;
  if (at !== shownAt) { shownAt = at; pops.rest(); }

  const show = (name: string, on: boolean, x0: number, z: number, model = move(0, 0, 0)) => {
    const el = pageEl(name);
    el.classList.toggle('off', !on);
    if (on) { el.style.transform = cssMatrix(L, vp, model, x0, L.h / 2, z); live.add(name); }
  };

  if (canvas.render) {
    // Fading the canvas in is only safe while the cover rests; once it moves, the canvas has to be there.
    if (t > 0.002 && root.classList.contains('gl-in')) canvasShown();
    stops.forEach((s, i) => s.pages.forEach((p) => {
      let from = i - 1 + (i ? landAt(i - 1) : 0) + 0.01, to = i + openAt(i);
      if (!i) from = -1;
      if (p === 'A') from = L.single ? 0.97 : 0.985; // the standing photo is on the canvas, so the words around it swap last
      if (p === 'R') from = 0.5;
      if (i === last()) to = 1e9;
      const on = isGate(i) ? t > i - 1 && t <= i + 0.004 && S.pop[i] > 0.6 : t > from && t < to;
      show(p, on, leftOf(p), PRINT);
    }));
    pops.frame(put);
  } else {
    // Until the canvas is ready the cover turns as a flat board; later pages just appear.
    const a = S.turn[0] * Math.PI, now = nearest(t);
    show('cover', a < Math.PI / 2, 0, 0.02, turnY(-a));
    stops.forEach((s, i) => { if (i > 1) s.pages.forEach((p) => show(p, now === i, leftOf(p), 0)); });
    if (L.single) show('A', a > 0.02 && now <= 1, 0, 0);
    else { show('R', a > 0.02 && now <= 1, 0, 0); show('A', a > Math.PI / 2 && now <= 1, -L.w, 0, turnY(Math.PI - a)); }
  }

  if (t < landAt(0)) {
    put(ui.cover, '--depth', S.depth.toFixed(3));
    put(ui.art, '--px', (-S.tilt.x * 0.11 * S.depth).toFixed(3));
    put(ui.art, '--py', (S.tilt.y * 0.11 * S.depth).toFixed(3));
    put(ui.masthead, '--glint', `${(42 + S.tilt.x * 5 + S.glint * 40).toFixed(1)}%`);
  }
  put(ui.lamp, 'opacity', (1 - 0.86 * Math.min(1, Math.max(0, (t - 0.55) / 0.4))).toFixed(3));
  put(ui.gobo, '--on', S.desk.toFixed(3));
  put(ui.gobo, 'visibility', S.desk < 0.01 ? 'hidden' : 'visible'); // its slow sway would keep every later page repainting
  put(ui.desk, 'opacity', S.desk.toFixed(3));
  put(ui.desk, 'visibility', S.desk < 0.01 ? 'hidden' : 'visible');

  const lines = split?.lines as HTMLElement[] | undefined;
  if (lines) {
    lines.forEach((l, i) => put(l, '--p', Math.min(1, Math.max(0, S.ink * (lines.length + 3) - i) / 4).toFixed(3)));
    ui.bio.classList.toggle('inked', S.ink >= 1);
  }
  ui.tabs.forEach((el, i) => put(el, '--up', S.tabs[i].toFixed(3)));
  setCounters(S.count);

  put(ui.prev, 'visibility', at ? 'visible' : 'hidden'); put(ui.next, 'visibility', at < last() && (at || !L.single) ? 'visible' : 'hidden');
  if (at !== counted) { counted = at; ui.count.textContent = at ? `${at + 1} / ${stops.length}` : ''; }
  put(ui.line, 'transform', `scaleX(${(t / last()).toFixed(4)})`);
  if (document.body.dataset.at !== where) ui.goto.forEach((a) => (a.dataset.goto === where ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current')));
  document.body.dataset.at = where;
  if (root.dataset.hold === 'picture') live.clear(); // tests compare the picture copy with the live page
  canvas.render?.();
}

/* ---------- scroll ---------- */
let lastMove = 0, touching = false, busyUntil = 0;
const yOf = (stop: number) => Math.round(stop * seg);
const nearest = (t: number) => Math.min(last(), Math.floor(t) + (t % 1 >= midAt(Math.floor(t)) ? 1 : 0));

function goTo(stop: number, duration = Math.min(2.6, 1 + 0.3 * Math.abs(stop - scrollY / seg))) {
  busyUntil = performance.now() + duration * 1000 + 80;
  lenis.scrollTo(yOf(stop), { duration, easing: (x) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2), force: true });
}
/** Takes the letter page's picture again, after the letter has left or come back. */
export function retakeLetter() { const p = L.single ? 'S2' : 'S'; if (world.pictures[p]) takePicture(p); dirty = true; }
/** Closes the magazine, after a message has been sent. */
export const closeMagazine = () => goTo(last(), 1.6);

function settle(now: number) {
  if (touching || now < busyUntil || now - lastMove < 170 || root.dataset.hold) return; // data-hold: screenshots freeze mid-turn
  const t = scrollY / seg;
  if (Math.abs(t - Math.round(t)) * seg < 1.5) return;
  const to = nearest(t);
  goTo(to, 0.55 + 0.6 * Math.abs(to - t));
}

/* ---------- set-up ---------- */
const half = (page: string, side: 'L' | 'R'): Face => ({ page, half: wide(page) ? side : null });
function setup(keep = 0): string | null {
  root.classList.add('set');

  split?.revert(); split = null;
  $$('.page, .sub').forEach((p) => { p.style.transform = 'none'; p.classList.remove('off'); });
  pops.reset();
  written = new WeakMap();
  // Text that is too long for this screen steps down a little: first to the smallest reading size, then the whole page with it.
  let bad: string | null = '';
  for (const ease of [1, 0.95, 0.9]) {
    L = measure(stage, ease);
    applyLayout(L);
    stops = L.single ? ONE_PAGE : OPEN_MAGAZINE;
    for (const fit of [1, 0.95, 0.9, 0.84, 0.76]) {
      root.style.setProperty('--fit', String(fit));
      if (!(bad = misfit())) break;
    }
    if (!bad) break;
  }
  if (bad) return bad;
  split = new SplitText('[data-ink]', { type: 'lines', linesClass: 'ink-line', aria: 'none' });

  seg = Math.round(innerHeight * (L.single ? TURN_SCREENS.single : TURN_SCREENS.wide));
  const total = last() * seg;
  $('#track').style.height = total + innerHeight + 'px';
  lenis?.resize(); // it would only notice the new height after a moment, and ignore jumps until then

  buildTimeline();
  setCounters(0);
  const statsPage = L.single ? 'C' : 'R', gate = L.single ? 'G1' : 'G';
  world.L = L;
  world.sheets = stops.slice(0, -1).map((s, i) => ({ front: half(s.pages[s.pages.length - 1], 'R'), back: L.single ? null : half(stops[i + 1].pages[0], 'L') }));
  world.base = L.single ? 'Z' : null;
  world.gate = { page: gate, stop: stopOf(gate) };
  world.photo = { page: 'A', box: boxOf($('[data-photo]'), 'A', leftOf('A')), img: $<HTMLImageElement>('[data-photo]') as HTMLImageElement };
  world.dial = L.single ? null : { page: 'S', stop: stopOf('S'), box: boxOf($('.s-dial'), 'S', leftOf('S')) };
  world.tabs = { page: statsPage, boxes: $$('[data-tab]').map((e) => boxOf(e, statsPage, 0)) };
  pops.build(L, stops, pageEl);
  world.pictures = {};
  batch++;
  if (canvas.rebuild) { for (const p of new Set(['cover', ...stops[keep].pages])) takePicture(p); world.version++; canvas.rebuild(); takeRest(); }

  trigger?.kill();
  trigger = ScrollTrigger.create({ start: 0, end: total, animation: tl, scrub: true, onUpdate: () => (dirty = true) });
  scrollTo(0, yOf(keep));
  ScrollTrigger.update();
  tl.time(keep);
  shownAt = keep; counted = -1; laid = L.single;
  dirty = true;
  return null;
}

/** The canvas is ready: fade it in under the still-solid HTML page, then let it take over the paper. */
let fading = 0;
function canvasReady() { root.classList.add('gl-in'); fading = window.setTimeout(canvasShown, 420); dirty = true; }
function canvasShown() { clearTimeout(fading); root.classList.add('gl'); root.classList.remove('gl-in'); }

/* Flat version. `small` can be undone when the window grows again; anything else is final. */
let asleep = false, laid = false, left = { stop: 0, at: '' as string | undefined, single: false };
function goStatic(why: unknown = 'WebGL is not available', small = false) {
  if (!active()) return;
  console.warn('Showing the static magazine:', why); // otherwise a fault here looks like a design choice
  const at = document.body.dataset.at;
  asleep = small;
  left = { stop: shownAt, at, single: laid };
  root.classList.remove('is-3d', 'gl', 'gl-in', 'single', 'short', 'tall', 'tight', 'tiny', 'pager', 'margins');
  if (!small) { canvas.render = null; gsap.ticker.remove(tick); lenis?.destroy(); } else lenis?.stop();
  split?.revert(); split = null; trigger?.kill(); pops.reset();
  $$('.page, .sub').forEach((p) => { p.classList.remove('off'); p.style.transform = ''; });
  $$('[data-num]').forEach((n) => (n.textContent = n.dataset.num!));
  $('#track').style.height = '';
  root.style.cssText = '';
  $('.desk-copy').style.cssText = '';
  written = new WeakMap();
  if (at && at !== 'home') document.getElementById(at)?.scrollIntoView();
}
function wake() {
  const at = document.body.dataset.at;
  root.classList.add('is-3d');
  if (canvas.render) root.classList.add('gl');
  buildCounters();
  L = measure(stage);
  // Same section, same layout: back to the very page that was open.
  const keep = left.at === at && left.single === L.single ? left.stop : Math.max(0, (L.single ? ONE_PAGE : OPEN_MAGAZINE).findIndex((s) => s.id === at));
  const bad = setup(keep);
  if (bad) return goStatic(`this window is too small for the 3D pages (${bad})`, true);
  asleep = false;
  lenis?.start();
}

export async function start(el: HTMLElement) {
  stage = el;
  await Promise.all([
    document.fonts.load('900 60px Playfair'), document.fonts.load('800 20px Playfair'), document.fonts.load('italic 600 30px Playfair'), document.fonts.load('400 18px "Source Serif"'), document.fonts.load('600 18px "Source Serif"'),
    ...$$<HTMLImageElement>('.cover img').map((i) => (i as HTMLImageElement).decode().catch(() => {})),
  ]);
  history.scrollRestoration = 'manual';
  buildCounters();
  ui = { cover: $('.cover'), lamp: $('#lamp'), gobo: $('#gobo'), prev: $('.turner-prev'), next: $('.turner-next'), count: $('#count'), line: $('.bar-line'), desk: $('.desk-copy'), art: $('.cv-photo img'), masthead: $('.masthead'), bio: $('.bio'), tabs: $$('[data-tab]'), goto: $$('[data-goto]') };
  lenis = new Lenis({ autoRaf: false, lerp: 0.12, anchors: false });

  // A window that is too small shows the flat version, and comes back to 3D when it grows (docked DevTools, split screen).
  let resizing = 0, lastW = innerWidth, lastH = innerHeight;
  addEventListener('resize', () => {
    if (!active() && !asleep) return;
    if (document.activeElement?.matches('input, textarea') && matchMedia('(pointer: coarse)').matches) return; // phone keyboard
    if (active() && innerWidth === lastW && Math.abs(innerHeight - lastH) < 130 && L.single) { root.classList.toggle('pager', pagerFits(L)); return; } // phone address bar
    clearTimeout(resizing);
    resizing = window.setTimeout(() => {
      lastW = innerWidth; lastH = innerHeight;
      if (asleep) return wake();
      const id = stops[nearest(scrollY / seg)].id, was = L.single, at = nearest(scrollY / seg);
      const nowSingle = measure(stage).single, list = nowSingle ? ONE_PAGE : OPEN_MAGAZINE;
      const bad = setup(was === nowSingle ? at : Math.max(0, list.findIndex((s) => s.id === id)));
      bad ? goStatic(`this window is too small for the 3D pages (${bad})`, true) : moved();
    }, 180);
  });

  const moved = () => { lastMove = performance.now(); dirty = true; ScrollTrigger.update(); };
  lenis.on('scroll', () => active() && moved());
  addEventListener('touchstart', () => { touching = true; busyUntil = 0; }, { passive: true });
  addEventListener('touchend', () => { touching = false; lastMove = performance.now(); }, { passive: true });
  addEventListener('touchcancel', () => { touching = false; lastMove = performance.now(); }, { passive: true });
  // A flick to the side turns the page, as in a real magazine. (A slow drag still turns the network.)
  let flick: { x: number; y: number; at: number; stop: number } | null = null;
  addEventListener('touchstart', (e) => {
    const f = e.touches[0];
    flick = active() && e.touches.length === 1 && !(e.target as Element).closest?.('input, textarea, .bar') ? { x: f.clientX, y: f.clientY, at: e.timeStamp, stop: Math.round(scrollY / seg) } : null;
  }, { passive: true });
  addEventListener('touchend', (e) => {
    const from = flick, f = e.changedTouches[0];
    flick = null;
    if (!from || e.timeStamp - from.at > 420) return;
    const dx = f.clientX - from.x, dy = f.clientY - from.y;
    if (Math.abs(dx) < 44 || Math.abs(dx) < 1.6 * Math.abs(dy)) return;
    goTo(Math.max(0, Math.min(last(), from.stop + (dx < 0 ? 1 : -1))), 1);
  }, { passive: true });
  addEventListener('wheel', () => { busyUntil = 0; }, { passive: true });
  pops.listen(() => (dirty = true), active);

  // Section links jump; keys turn one page at a time.
  document.addEventListener('click', (e) => {
    if (!active()) return;
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!a) return;
    e.preventDefault();
    const i = stops.findIndex((s) => '#' + s.id === a.getAttribute('href'));
    if (i >= 0) { goTo(i); history.replaceState(null, '', a.getAttribute('href')); }
  });
  for (const b of [ui.prev, ui.next]) b.addEventListener('click', () => { if (active()) goTo(Math.max(0, Math.min(last(), Math.round(scrollY / seg) + Number(b.dataset.step))), 1.1); });
  addEventListener('keydown', (e) => {
    if (!active() || e.altKey || e.ctrlKey || e.metaKey || (e.target as Element).closest('input, textarea, select, details[open]')) return;
    const onControl = (e.target as Element).closest('a, button, summary');
    const now = Math.round(scrollY / seg);
    const step: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, PageDown: 1, ArrowUp: -1, ArrowLeft: -1, PageUp: -1 };
    const to = step[e.key] ? now + step[e.key] : e.key === ' ' && !onControl ? now + (e.shiftKey ? -1 : 1) : e.key === 'Home' ? 0 : e.key === 'End' ? last() : null;
    if (to === null) return;
    e.preventDefault();
    const stop = Math.max(0, Math.min(last(), to));
    goTo(stop, Math.abs(stop - now) > 1 ? undefined : 1);
  });
  // Focus and find-in-page must never push the scene itself.
  stage.addEventListener('scroll', () => stage.scrollTo(0, 0));
  // Tabbing or a screen reader moving to a page brings that page up.
  document.addEventListener('focusin', (e) => {
    if (!active()) return;
    const i = stops.findIndex((s) => s.pages.some((p) => pageEl(p).contains(e.target as Node)));
    if (i > 0 && i !== Math.round(scrollY / seg)) goTo(i);
  });

  const hash = location.hash.slice(1);
  L = measure(stage);
  const bad = setup(Math.max(0, (L.single ? ONE_PAGE : OPEN_MAGAZINE).findIndex((s) => s.id === hash)));
  if (bad) goStatic(`this window is too small for the 3D pages (${bad})`, true);

  const want = { x: 0, y: 0 };
  if (matchMedia('(pointer: fine)').matches) {
    addEventListener('pointermove', (e) => { want.x = (e.clientX / innerWidth - 0.5) * 13; want.y = (e.clientY / innerHeight - 0.5) * -9; }, { passive: true });
    document.addEventListener('pointerleave', () => { want.x = want.y = 0; });
  }

  const auto = matchMedia('(pointer: coarse)').matches;
  let swayFrom = 0;
  if (auto) addEventListener('touchend', () => { if (scrollY < 2) swayFrom = 0; }, { passive: true });
  gsap.ticker.lagSmoothing(0);
  tick = (time) => {
    if (!active()) return;
    lenis.raf(time * 1000);
    if (auto && canvas.render) {
      // Phones have no cursor: the cover sways once, then rests until it is touched again.
      swayFrom ||= time;
      const k = (time - swayFrom) / 5, on = k < 1 && scrollY < seg * 0.5;
      want.x = on ? Math.sin(k * Math.PI * 2) * 4 : 0;
      want.y = on ? Math.sin(k * Math.PI) * -2 : 0;
    }
    const dx = want.x - S.tilt.x, dy = want.y - S.tilt.y;
    if (Math.abs(dx) + Math.abs(dy) > 0.01 && (!auto || scrollY < seg)) { S.tilt.x += dx * 0.07; S.tilt.y += dy * 0.07; dirty = true; }
    settle(performance.now());
    if (dirty) { dirty = false; sync(); }
  };
  gsap.ticker.add(tick);
  if (active()) sync();

  // The canvas loads last and never blocks reading.
  const load = async () => {
    if (!active()) return; // starts when the window grows
    for (const key of keysFrom(Math.round(tl.time())).slice(0, L.single ? 3 : 5)) { await loaded(key); if (!active()) return; if (!world.pictures[key]) takePicture(key); await pause(); }
    await loaded('A'); // the standing portrait
    // `npm run dev` only: React files refuse to load until this has run. Astro adds it just for React islands.
    if (import.meta.env.DEV) await import('@vitejs/plugin-react/preamble');
    const m = await import('../three/mount');
    await m.mount(document.getElementById('canvas')!, () => { if (active()) canvasReady(); takeRest(); }, goStatic);
  };
  let begun = false;
  const begin = () => { if (!begun && active()) { begun = true; load().catch(goStatic); } };
  addEventListener('resize', () => setTimeout(begin, 400));
  if (auto) {
    // Phones: the HTML cover is already complete, so 3D waits for the first touch or a quiet moment.
    for (const e of ['touchstart', 'scroll', 'keydown']) addEventListener(e, begin, { once: true, passive: true });
    setTimeout(begin, 2500);
    return;
  }
  'requestIdleCallback' in window ? requestIdleCallback(begin, { timeout: 1200 }) : setTimeout(begin, 200);
}
