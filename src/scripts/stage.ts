// Scroll engine: builds the timeline, places the HTML pages, and swaps each page
// between live HTML (lying flat) and its picture copy (moving).
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';
import { applyLayout, coverPose, cssMatrix, measure, move, readPose, turnY, viewProjection, type Layout } from './camera';
import { paint } from './painter';
import { S, canvas, pause, world, type Box } from './world';

gsap.registerPlugin(ScrollTrigger, SplitText);

const root = document.documentElement;
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const $$ = <T extends HTMLElement>(s: string) => [...document.querySelectorAll<T>(s)];

/** One turn of the page, in timeline units. The sheet moves between OPEN and LAND. */
const OPEN = 0.08, LAND = 0.6;
const MID = (OPEN + LAND) / 2;
const TURN_SCREENS = { wide: 1.15, single: 0.85 }; // scroll length of one transition, in screen heights

let L: Layout;
let stage: HTMLElement;
let tl: gsap.core.Timeline;
let lenis: Lenis;
let stops: { id: string; pages: string[] }[] = [];
let seg = 1;
let split: SplitText | null = null;
let trigger: ScrollTrigger | null = null;
let dirty = true;
let tick: (time: number) => void = () => {};

const pages: Record<string, HTMLElement> = {};
const pageEl = (name: string) => (pages[name] ??= $(`[data-page="${name}"]`));

/** Writes a style only when it changes, so an idle frame costs nothing. */
const written = new WeakMap<HTMLElement, Record<string, string>>();
function put(el: HTMLElement, prop: string, value: string) {
  let seen = written.get(el);
  if (!seen) written.set(el, (seen = {}));
  if (seen[prop] === value) return;
  seen[prop] = value;
  el.style.setProperty(prop, value);
}
let ui: { cover: HTMLElement; lamp: HTMLElement; desk: HTMLElement; art: HTMLElement; masthead: HTMLElement; bio: HTMLElement; tabs: HTMLElement[]; goto: HTMLElement[] };

/* ---------- mechanical counters ---------- */
interface Reel { strip: HTMLElement; unit: number; from: number; to: number }
let reels: { total: number; reels: Reel[] }[] = [];

function buildCounters() {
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
function* takePictures() {
  const scale = Math.min(Math.max(devicePixelRatio, 1.25), 1.75);
  world.pictures = {};
  for (const n of ['cover', ...stops.flatMap((s) => s.pages)]) yield (world.pictures[n] = paint(pageEl(n), L.W, L.H, scale, n === 'cover' ? '#6B1A24' : '#F2E8D8'));
}

/** Where a pop-up sits on its page, read from the HTML layout. */
function boxOf(el: HTMLElement, page: string, left: number): Box {
  const p = pageEl(page);
  p.classList.add('flat');
  const a = el.getBoundingClientRect(), b = p.getBoundingClientRect();
  p.classList.remove('flat');
  return { x: left + (a.left - b.left) / L.ppu, y: L.h / 2 - (a.bottom - b.top) / L.ppu, w: a.width / L.ppu, h: a.height / L.ppu };
}

const TOO_SMALL = 'this window is too small for the 3D pages';
/** Everything must fit its page. If it doesn't (tiny window, huge text), use the static magazine. */
function fits() {
  return stops.flatMap((s) => s.pages).every((n) => {
    const p = pageEl(n), edge = p.getBoundingClientRect();
    return [...p.querySelectorAll<HTMLElement>('p, li, h2, h3')].every((c) => {
      const r = c.getBoundingClientRect();
      return !r.width || (r.bottom <= edge.bottom + 1 && r.top >= edge.top - 1 && r.right <= edge.right + 1);
    }) && overlapFree(p);
  });
}
function overlapFree(p: HTMLElement) {
  const blocks = [...p.querySelectorAll<HTMLElement>('h2, .ea-side blockquote, .edu, .avail, .bio, .certs, .stats')].map((b) => b.getBoundingClientRect()).filter((r) => r.width);
  return blocks.every((a, i) => blocks.every((b, j) => i >= j || a.bottom <= b.top + 1 || b.bottom <= a.top + 1 || a.right <= b.left + 1 || b.right <= a.left + 1));
}

/* ---------- timeline ---------- */
function buildTimeline() {
  const cover = coverPose(L), read = readPose(L);
  Object.assign(S.pose, cover);
  S.depth = 1; S.desk = 1; S.photo = 0; S.count = 0; S.ink = 0; S.glint = 0; S.tabs.fill(0);
  S.turn = stops.slice(1).map(() => 0);
  tl?.kill();
  tl = gsap.timeline({ paused: true, defaults: { ease: 'none' } });

  // Cover opens.
  tl.to(S, { desk: 0, duration: 0.14 }, 0)
    .to(S, { depth: 0, duration: OPEN, ease: 'power1.inOut' }, 0)
    .to(S, { glint: 1, duration: LAND - 0.1 }, 0)
    .to(S.pose, { yaw: 0, px: 0, py: read.py, tx: read.tx, duration: 0.5, ease: 'power2.inOut' }, 0.02)
    .to(S.pose, { zoom: L.single ? 1.3 : 1.52, duration: 0.3, ease: 'sine.inOut' }, 0)
    .to(S.pose, { zoom: 1.1, duration: 0.3, ease: 'sine.inOut' }, 0.32)
    .to(S.pose, { pitch: L.single ? 19 : 27, duration: 0.5, ease: 'sine.inOut' }, 0)
    .to(S.pose, { pitch: 0, zoom: 1, duration: 0.34, ease: 'power2.inOut' }, 0.63)
    .to(S.turn, { 0: 1, duration: LAND - OPEN, ease: 'sine.inOut' }, OPEN)
    .to(S, { photo: 1, duration: 0.3, ease: 'back.out(1.4)' }, 0.58);

  const inkAt = L.single ? 1.62 : 0.64;
  tl.to(S, { ink: 1, duration: 0.3 }, inkAt);
  const tabsAt = L.single ? 2.6 : 0.66;
  S.tabs.forEach((_, i) => tl.to(S.tabs, { [i]: 1, duration: 0.17, ease: 'back.out(1.6)' }, tabsAt + i * 0.022));
  tl.to(S, { count: 1, duration: 0.27, ease: 'power2.out' }, tabsAt + 0.05);

  // Following single pages: fold flat, turn, land.
  for (let i = 1; i < stops.length - 1; i++) {
    tl.to(S.pose, { pitch: 14, zoom: 1.05, duration: 0.3, ease: 'sine.inOut' }, i)
      .to(S.pose, { pitch: 0, zoom: 1, duration: 0.32, ease: 'sine.inOut' }, i + 0.52)
      .to(S.turn, { [i]: 1, duration: LAND - OPEN, ease: 'sine.inOut' }, i + OPEN);
    if (i === 1) tl.to(S, { photo: 0, duration: OPEN, ease: 'power1.in' }, 1);
  }
  tl.set({}, {}, stops.length - 1);
}

/* ---------- each frame ---------- */
const still = { x: 0, y: 0 };
function sync() {
  const t = tl.time();
  const face = 1 - Math.min(1, Math.max(0, t / 0.5)); // cursor tilt fades out as the cover opens
  const tilt = { x: S.tilt.x * face, y: S.tilt.y * face };
  world.tilt = t > 0.97 ? still : tilt;
  const vp = viewProjection(L, S.pose, world.tilt);
  const live = world.live;
  live.clear();

  const show = (name: string, on: boolean, x0: number, z: number, model = move(0, 0, 0)) => {
    const el = pageEl(name);
    el.classList.toggle('off', !on);
    if (on) { el.style.transform = cssMatrix(L, vp, model, x0, L.h / 2, z); live.add(name); }
  };

  const gl = !!canvas.render;
  if (gl) {
    show('cover', t < OPEN, 0, 0.02);
    if (L.single) stops.slice(1).forEach((s, i) => show(s.pages[0], t > i + (i ? LAND + 0.01 : 0.97) && t < i + 1 + (i ? OPEN : 0.02), 0, 0));
    else { show('A', t > 0.985, -L.w, 0); show('R', t > 0.5, 0, 0); }
  } else {
    // Until the canvas is ready the HTML pages turn as flat boards.
    const a = (i: number) => (S.turn[i] ?? 0) * Math.PI;
    show('cover', a(0) < Math.PI / 2, 0, 0.02, turnY(-a(0)));
    if (L.single) stops.slice(1).forEach((s, i) => show(s.pages[0], a(i) > 0.02 && (i + 1 >= S.turn.length || a(i + 1) < Math.PI / 2), 0, 0, turnY(-(i + 1 < S.turn.length ? a(i + 1) : 0))));
    else { show('R', a(0) > 0.02, 0, 0); show('A', a(0) > Math.PI / 2, -L.w, 0, turnY(Math.PI - a(0))); }
  }

  if (t < LAND) {
    put(ui.cover, '--depth', S.depth.toFixed(3));
    put(ui.art, '--px', (-S.tilt.x * 0.11 * S.depth).toFixed(3));
    put(ui.art, '--py', (S.tilt.y * 0.11 * S.depth).toFixed(3));
    put(ui.masthead, '--glint', `${(42 + S.tilt.x * 5 + S.glint * 40).toFixed(1)}%`);
  }
  put(ui.lamp, 'opacity', (1 - 0.62 * Math.min(1, Math.max(0, (t - 0.55) / 0.4))).toFixed(3));
  put(ui.desk, 'opacity', S.desk.toFixed(3));
  put(ui.desk, 'visibility', S.desk < 0.01 ? 'hidden' : 'visible');

  const lines = split?.lines as HTMLElement[] | undefined;
  if (lines) {
    lines.forEach((l, i) => put(l, '--p', Math.min(1, Math.max(0, S.ink * (lines.length + 3) - i) / 4).toFixed(3)));
    ui.bio.classList.toggle('inked', S.ink >= 1);
  }
  ui.tabs.forEach((el, i) => put(el, '--up', S.tabs[i].toFixed(3)));
  setCounters(S.count);

  const where = t >= MID ? 'about' : 'home';
  if (document.body.dataset.at !== where) ui.goto.forEach((a) => (t >= MID && a.dataset.goto === 'about' ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current')));
  document.body.dataset.at = where;
  if (root.dataset.hold === 'picture') live.clear(); // tests compare the picture copy with the live page
  canvas.render?.();
}

/* ---------- scroll ---------- */
let lastMove = 0, touching = false, busyUntil = 0;
const yOf = (stop: number) => Math.round(stop * seg);
const nearest = (t: number) => Math.min(stops.length - 1, Math.floor(t) + (t % 1 >= MID ? 1 : 0));

function goTo(stop: number, duration = 1.3) {
  busyUntil = performance.now() + duration * 1000 + 80;
  lenis.scrollTo(yOf(stop), { duration, easing: (x) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2), force: true });
}

function settle(now: number) {
  if (touching || now < busyUntil || now - lastMove < 170 || root.dataset.hold) return; // data-hold: screenshots freeze mid-turn
  const t = scrollY / seg;
  if (Math.abs(t - Math.round(t)) * seg < 1.5) return;
  const to = nearest(t);
  goTo(to, 0.55 + 0.6 * Math.abs(to - t));
}

/* ---------- set-up ---------- */
function setup(keep = 0) {
  L = measure(stage);
  applyLayout(L);
  stops = L.single
    ? [{ id: 'home', pages: [] }, { id: 'about', pages: ['A'] }, { id: 'about', pages: ['B'] }, { id: 'about', pages: ['C'] }]
    : [{ id: 'home', pages: [] }, { id: 'about', pages: ['A', 'R'] }];

  split?.revert();
  split = new SplitText('[data-ink]', { type: 'lines', linesClass: 'ink-line', aria: 'none' });

  $$('.page, .sub').forEach((p) => (p.style.transform = 'none'));
  if (!fits()) return false;

  seg = Math.round(innerHeight * (L.single ? TURN_SCREENS.single : TURN_SCREENS.wide));
  const total = (stops.length - 1) * seg;
  $('#track').style.height = total + innerHeight + 'px';

  buildTimeline();
  setCounters(0);
  const statsPage = L.single ? 'C' : 'R';
  world.L = L;
  world.sheets = L.single ? [{ front: 'cover', back: null }, { front: 'A', back: null }, { front: 'B', back: null }] : [{ front: 'cover', back: 'A' }];
  world.base = L.single ? 'C' : 'R';
  world.photo = { page: 'A', box: boxOf($('[data-photo]'), 'A', L.single ? 0 : -L.w), img: $<HTMLImageElement>('[data-photo]') as HTMLImageElement };
  world.tabs = { page: statsPage, boxes: $$('[data-tab]').map((e) => boxOf(e, statsPage, 0)) };
  if (canvas.rebuild) { for (const _ of takePictures()); world.version++; canvas.rebuild(); }

  trigger?.kill();
  trigger = ScrollTrigger.create({ start: 0, end: total, animation: tl, scrub: true, onUpdate: () => (dirty = true) });
  scrollTo(0, yOf(keep));
  ScrollTrigger.update();
  tl.time(keep);
  dirty = true;
  return true;
}

function goStatic(why: unknown = 'WebGL is not available') {
  if (!root.classList.contains('is-3d')) return;
  console.warn('Showing the static magazine:', why); // otherwise a fault here looks like a design choice
  const at = document.body.dataset.at;
  canvas.render = null;
  gsap.ticker.remove(tick);
  root.classList.remove('is-3d', 'gl', 'single', 'short', 'tall');
  split?.revert(); trigger?.kill(); lenis?.destroy();
  $$('.page, .sub').forEach((p) => { p.classList.remove('off'); p.style.transform = ''; });
  $$('[data-num]').forEach((n) => (n.textContent = n.dataset.num!));
  $('#track').style.height = '';
  root.style.cssText = '';
  $('.desk-copy').style.cssText = '';
  if (at === 'about') $('#about').scrollIntoView();
}

export async function start(el: HTMLElement) {
  stage = el;
  const photo = $<HTMLImageElement>('[data-photo]') as HTMLImageElement;
  photo.loading = 'eager';
  await Promise.all([
    document.fonts.load('900 60px Playfair'), document.fonts.load('800 20px Playfair'), document.fonts.load('italic 600 30px Playfair'), document.fonts.load('400 18px "Source Serif"'), document.fonts.load('600 18px "Source Serif"'),
    ...$$<HTMLImageElement>('#stage img').map((i) => (i as HTMLImageElement).decode().catch(() => {})),
  ]);
  history.scrollRestoration = 'manual';
  buildCounters();
  ui = { cover: $('.cover'), lamp: $('#lamp'), desk: $('.desk-copy'), art: $('.cv-photo img'), masthead: $('.masthead'), bio: $('.bio'), tabs: $$('[data-tab]'), goto: $$('[data-goto]') };
  const startAt = location.hash === '#about' ? 1 : 0;
  if (!setup(startAt)) return goStatic(TOO_SMALL);

  lenis = new Lenis({ autoRaf: false, lerp: 0.12, anchors: false });
  const moved = () => { lastMove = performance.now(); dirty = true; ScrollTrigger.update(); };
  lenis.on('scroll', moved);
  addEventListener('touchstart', () => { touching = true; busyUntil = 0; }, { passive: true });
  addEventListener('touchend', () => { touching = false; lastMove = performance.now(); }, { passive: true });
  addEventListener('touchcancel', () => { touching = false; lastMove = performance.now(); }, { passive: true });
  addEventListener('wheel', () => { busyUntil = 0; }, { passive: true });

  // Section links jump; keys turn one page at a time.
  document.addEventListener('click', (e) => {
    if (!root.classList.contains('is-3d')) return;
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!a) return;
    e.preventDefault();
    const i = stops.findIndex((s) => '#' + s.id === a.getAttribute('href'));
    if (i >= 0) { goTo(i); history.replaceState(null, '', a.getAttribute('href')); }
  });
  addEventListener('keydown', (e) => {
    if (!root.classList.contains('is-3d') || e.altKey || e.ctrlKey || e.metaKey || (e.target as Element).closest('input, textarea, select, details[open]')) return;
    const onControl = (e.target as Element).closest('a, button, summary');
    const now = Math.round(scrollY / seg);
    const step: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, PageDown: 1, ArrowUp: -1, ArrowLeft: -1, PageUp: -1 };
    let to = step[e.key] ? now + step[e.key] : e.key === ' ' && !onControl ? now + (e.shiftKey ? -1 : 1) : e.key === 'Home' ? 0 : e.key === 'End' ? stops.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    goTo(Math.max(0, Math.min(stops.length - 1, to)), 1);
  });
  // Tabbing or a screen reader moving to a page brings that page up.
  document.addEventListener('focusin', (e) => {
    if (!root.classList.contains('is-3d')) return;
    const p = (e.target as Element).closest<HTMLElement>('[data-page]');
    const i = p ? stops.findIndex((s) => s.pages.includes(p.dataset.page!)) : -1;
    if (i > 0 && i !== Math.round(scrollY / seg)) goTo(i);
  });

  const want = { x: 0, y: 0 };
  if (matchMedia('(pointer: fine)').matches) {
    addEventListener('pointermove', (e) => { want.x = (e.clientX / innerWidth - 0.5) * 13; want.y = (e.clientY / innerHeight - 0.5) * -9; }, { passive: true });
    document.addEventListener('pointerleave', () => { want.x = want.y = 0; });
  }

  let resizing = 0, lastW = innerWidth, lastH = innerHeight;
  addEventListener('resize', () => {
    if (!root.classList.contains('is-3d')) return;
    if (innerWidth === lastW && Math.abs(innerHeight - lastH) < 130 && L.single) return; // phone address bar
    clearTimeout(resizing);
    resizing = window.setTimeout(() => {
      lastW = innerWidth; lastH = innerHeight;
      const at = nearest(scrollY / seg), wasAbout = at > 0;
      const ok = setup(0) && (scrollTo(0, yOf(wasAbout ? 1 : 0)), true);
      ok ? moved() : goStatic(TOO_SMALL);
    }, 180);
  });

  const auto = matchMedia('(pointer: coarse)').matches;
  let swayFrom = 0;
  if (auto) addEventListener('touchend', () => { if (scrollY < 2) swayFrom = 0; }, { passive: true });
  gsap.ticker.lagSmoothing(0);
  tick = (time) => {
    lenis.raf(time * 1000);
    if (auto && canvas.render) {
      // Phones have no cursor: the cover sways once, then rests until it is touched again.
      swayFrom ||= time;
      const k = (time - swayFrom) / 5, on = k < 1 && scrollY < seg * 0.5;
      want.x = on ? Math.sin(k * Math.PI * 2) * 4 : 0;
      want.y = on ? Math.sin(k * Math.PI) * -2 : 0;
    }
    const dx = want.x - S.tilt.x, dy = want.y - S.tilt.y;
    if (Math.abs(dx) + Math.abs(dy) > 0.01 && scrollY < seg) { S.tilt.x += dx * 0.07; S.tilt.y += dy * 0.07; dirty = true; }
    settle(performance.now());
    if (dirty) { dirty = false; sync(); }
  };
  gsap.ticker.add(tick);
  sync();

  // The canvas loads last and never blocks reading.
  const load = async () => {
    for (const _ of takePictures()) await pause();
    // `npm run dev` only: React files refuse to load until this has run. Astro adds it just for React islands.
    if (import.meta.env.DEV) await import('@vitejs/plugin-react/preamble');
    return import('../three/mount').then((m) => m.mount(document.getElementById('canvas')!, () => { root.classList.add('gl'); dirty = true; }, goStatic));
  };
  let begun = false;
  const begin = () => { if (!begun) { begun = true; load().catch(goStatic); } };
  if (auto) {
    // Phones: the HTML cover is already complete, so 3D waits for the first touch or a quiet moment.
    for (const e of ['touchstart', 'scroll', 'keydown']) addEventListener(e, begin, { once: true, passive: true });
    setTimeout(begin, 2500);
    return;
  }
  'requestIdleCallback' in window ? requestIdleCallback(begin, { timeout: 1200 }) : setTimeout(begin, 200);
}
