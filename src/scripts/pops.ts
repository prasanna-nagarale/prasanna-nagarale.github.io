// Everything that leaves the page: clippings, the paper network, the accordion and the letter.
// Each piece has one world matrix, used for its HTML and for its shadow in the canvas.
import gsap from 'gsap';
import { move, mul, turnX, turnY, type Layout, type Mat } from './camera';
import { S, world, type Box, type Link, type Pop } from './world';

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const inOut = (v: number) => v * v * (3 - 2 * v);
const out = (v: number) => 1 - (1 - v) ** 3;

interface Clip { pop: Pop; stop: number; start: number; span: number; flip: number; hover: number; dx: number; dy: number; bw: number; bh: number }
interface Chain { leaves: Pop[]; stop: number; down: boolean }
interface Net { stop: number; items: { pop: Pop; depth: number; group: number }[] }

let L: Layout;
let clips: Clip[] = [], chains: Chain[] = [], nets: Net[] = [], letter: { pop: Pop; stop: number } | null = null;
const spin = { x: 0, y: 0 };
let touch = () => {};

const css = (p: Pop) => {
  const m = p.m, k = L.ppu, o = m.slice();
  o[1] = -m[1]; o[4] = -m[4]; o[6] = -m[6]; o[9] = -m[9];
  o[12] = (m[12] - p.box.x - p.box.w / 2) * k; o[13] = -(m[13] - p.box.y - p.box.h / 2) * k; o[14] = m[14] * k;
  return `matrix3d(${o.map((v) => +v.toFixed(5)).join(',')})`;
};
const mid = (p: Pop): [number, number] => [p.box.x + p.box.w / 2, p.box.y + p.box.h / 2];

/** Reads where every piece lies on its page. Call after the layout is set. */
export function build(layout: Layout, stops: { pages: string[] }[], pageEl: (n: string) => HTMLElement) {
  L = layout;
  world.pops = []; world.links = []; world.lit = -1;
  clips = []; chains = []; nets = []; letter = null;
  spin.x = spin.y = 0;
  stops.forEach((s, stop) => s.pages.forEach((page) => {
    const root = pageEl(page), left = L.single || root.dataset.page === 'R' ? 0 : -L.w;
    root.classList.add('flat');
    const o = root.getBoundingClientRect();
    const add = (el: HTMLElement): Pop => {
      const r = el.getBoundingClientRect();
      const box: Box = { x: left + (r.left - o.left) / L.ppu, y: L.h / 2 - (r.bottom - o.top) / L.ppu, w: r.width / L.ppu, h: r.height / L.ppu };
      const pop: Pop = { el, page, box, m: move(box.x + box.w / 2, box.y + box.h / 2, 0), sx: 1, sy: 1 };
      world.pops.push(pop);
      return pop;
    };
    const all = (q: string) => [...root.querySelectorAll<HTMLElement>(q)];
    const x0 = left, x1 = L.single ? L.w : L.w;

    all('.clip').forEach((el, i) => {
      const pop = add(el), b = el.querySelector<HTMLElement>('.clip-b')!;
      const bw = b.offsetWidth / L.ppu, bh = b.offsetHeight / L.ppu, [cx, cy] = mid(pop);
      const inset = 0.08;
      const dx = Math.max(0, x0 + inset - (cx - bw / 2)) - Math.max(0, cx + bw / 2 - (x1 - inset));
      const dy = Math.max(0, -L.h / 2 + inset - (cy - bh / 2)) - Math.max(0, cy + bh / 2 - (L.h / 2 - inset));
      const start = L.single ? i * 0.22 : Math.floor(i / 3) * 0.2 + (i % 3) * 0.06, span = 0.46;
      el.classList.remove('open');
      clips.push({ pop, stop, start, span, flip: 0, hover: 0, dx, dy, bw: bw / pop.box.w, bh: bh / pop.box.h });
    });

    const leaves = all('.job').map((j) => [...j.querySelectorAll<HTMLElement>('.leaf')].map(add));
    if (leaves.length) chains.push(...(L.single ? leaves.map((l) => ({ leaves: l, stop, down: true })) : [{ leaves: leaves.flat(), stop, down: false }]));

    const groups = all('.grp');
    if (groups.length) {
      const items: Net['items'] = [], hubs: { pop: Pop; right: boolean }[] = [];
      for (const g of groups) {
        const group = +g.dataset.grp!, hub = add(g.querySelector<HTMLElement>('.hub')!), right = mid(hub)[0] > 0 && !L.single;
        items.push({ pop: hub, depth: 0.34, group }); hubs.push({ pop: hub, right });
        g.querySelectorAll<HTMLElement>('.tags li').forEach((li, i) => {
          const tag = add(li);
          items.push({ pop: tag, depth: 0.1 + 0.05 * ((i * 2) % 3), group });
          world.links.push(L.single ? { a: hub, b: tag, ax: -0.6, bx: 0, group } : { a: hub, b: tag, ax: right ? 1 : -1, bx: right ? -1 : 1, group });
        });
      }
      for (const a of hubs) for (const b of hubs) if (!a.right && b.right) world.links.push({ a: a.pop, b: b.pop, ax: 1, bx: -1, group: -1 });
      nets.push({ stop, items });
    }
    const form = root.querySelector<HTMLElement>('.letter');
    if (form) letter = { pop: add(form), stop };
    root.classList.remove('flat');
  }));
}

/** Prints the network's strips on the page's picture copy, under the tags. */
export function printLinks(page: string, ctx: CanvasRenderingContext2D, left: number) {
  ctx.lineCap = 'butt';
  for (const k of world.links) if (k.a.page === page) {
    const at = (p: Pop, side: number): [number, number] => { const [x, y] = mid(p); return [(x + (side * p.box.w) / 2 - left) * L.ppu, (L.h / 2 - y) * L.ppu]; };
    ctx.strokeStyle = k.group < 0 ? '#8E6F55' : '#BFA98A'; ctx.lineWidth = STRIP * L.ppu;
    ctx.beginPath(); ctx.moveTo(...at(k.a, k.ax)); ctx.lineTo(...at(k.b, k.bx)); ctx.stroke();
  }
}
export const STRIP = 0.02;

/** Places every piece that belongs to a live page. */
export function frame(put: (el: HTMLElement, prop: string, value: string) => void) {
  const show = (p: Pop, m: Mat) => { p.m = m; put(p.el, 'transform', css(p)); };
  const on = (p: Pop) => { if (world.live.has(p.page)) return true; put(p.el, 'transform', 'none'); return false; };

  for (const c of clips) if (on(c.pop)) {
    const p = inOut(clamp((S.pop[c.stop] - c.start) / c.span)), f = c.flip, up = Math.sin(Math.PI * p), [x, y] = mid(c.pop);
    const z = 0.13 * p + 0.34 * up + 0.1 * c.hover + 0.42 * f + 0.8 * Math.sin(Math.PI * f), big = clamp(f * 2 - 0.5);
    c.pop.sx = 1 + (c.bw - 1) * big; c.pop.sy = 1 + (c.bh - 1) * big;
    show(c.pop, mul(mul(move(x + c.dx * f, y + c.dy * f, z), turnX(0.55 * up - 0.03 * c.hover)), turnY(Math.PI * f)));
  }

  for (const { leaves, stop, down } of chains) if (leaves.map(on)[0]) {
    // The printed strip gathers itself into tight folds, then stretches open.
    const v = S.pop[stop], bend = v < 0.36 ? 1.12 * inOut(v / 0.36) : 0.085 + 1.035 * (1 - out((v - 0.36) / 0.64));
    const len = leaves.map((l) => (down ? l.box.h : l.box.w));
    const tilt = len.map((l, i) => { const mate = len[i ^ 1], rise = Math.min(l, mate) * Math.sin(bend); return Math.asin(rise / l); });
    const total = len.reduce((n, l, i) => n + l * Math.cos(tilt[i]), 0);
    const first = leaves[0].box, last = leaves[leaves.length - 1].box;
    let at = down ? first.y + first.h : (first.x + last.x + last.w) / 2 - total / 2, z = 0.02 * clamp(v * 6);
    leaves.forEach((leaf, i) => {
      const a = tilt[i] * (i % 2 ? -1 : 1), l = len[i], [cx, cy] = mid(leaf);
      show(leaf, down ? mul(mul(move(cx, at, z), turnX(-a)), move(0, -l / 2, 0)) : mul(mul(move(at, cy, z), turnY(-a)), move(l / 2, 0, 0)));
      put(leaf.el, '--sh', (i % 2 ? 0.38 * Math.sin(tilt[i]) : 0.1 * Math.sin(tilt[i])).toFixed(3));
      at += (down ? -1 : 1) * l * Math.cos(a); z += l * Math.sin(a);
    });
  }

  for (const n of nets) if (n.items.map((i) => on(i.pop))[0]) {
    const v = S.pop[n.stop], px = L.single ? L.w / 2 : 0, turn = Math.abs(Math.sin(spin.y)) + Math.abs(Math.sin(spin.x)) * 0.5;
    const k = 1 - 0.42 * turn, raise = L.w * (L.single ? 0.5 : 1) * turn * k;
    const base = mul(mul(mul(move(px, 0, raise), turnX(spin.x)), turnY(spin.y)), [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1]);
    n.items.forEach(({ pop, depth, group }, i) => {
      const [x, y] = mid(pop), p = clamp((v - (i % 7) * 0.05) / 0.6), pull = group === world.lit ? 0.12 : 0;
      show(pop, mul(base, move(x - px, y, (depth + pull) * inOut(p) + 0.5 * Math.sin(Math.PI * p) * (depth > 0.3 ? 1 : 0.5))));
    });
  }

  if (letter && on(letter.pop)) {
    const v = S.pop[letter.stop], [x, y] = mid(letter.pop);
    show(letter.pop, mul(move(x, y, 0.06 * v + 0.3 * Math.sin(Math.PI * v)), turnX(0.22 * Math.sin(Math.PI * v))));
  }
}

/** Puts clippings face up and the network face on, e.g. when their page is turned. */
export function rest() {
  let any = false;
  for (const c of clips) if (c.pop.el.classList.contains('open')) { turnOver(c, false); any = true; }
  if (world.lit >= 0) light(-1);
  return any;
}

function turnOver(c: Clip, open: boolean) {
  const el = c.pop.el;
  el.querySelector('.clip-f .turn')!.setAttribute('aria-expanded', String(open));
  (el.querySelector('.clip-f') as HTMLElement).inert = open;
  if (open) el.classList.add('open');
  gsap.to(c, { flip: open ? 1 : 0, duration: 0.75, ease: 'power2.inOut', overwrite: true, onUpdate: () => touch(), onComplete: () => { if (!open) el.classList.remove('open'); } });
}

function light(group: number) {
  world.lit = group;
  document.querySelectorAll<HTMLElement>('.grp').forEach((g) => {
    const on = +g.dataset.grp! === group;
    g.classList.toggle('lit', on);
    g.querySelector('.hub button')!.setAttribute('aria-pressed', String(on));
  });
  touch();
}

/** Clicks, hover and dragging. Added once. */
export function listen(changed: () => void, active: () => boolean) {
  touch = changed;
  const of = (e: Event) => clips.find((c) => c.pop.el === (e.target as Element).closest?.('.clip'));
  document.addEventListener('click', (e) => {
    if (!active()) return;
    const t = e.target as Element, c = of(e);
    if (c && !t.closest('a') && !getSelection()?.toString()) {
      const open = !c.pop.el.classList.contains('open');
      for (const o of clips) if (o !== c && o.pop.el.classList.contains('open')) turnOver(o, false);
      turnOver(c, open);
      const next = c.pop.el.querySelector<HTMLElement>(open ? '.clip-b .turn' : '.clip-f .turn')!;
      if (t.closest('.turn')) next.focus({ preventScroll: true });
      return;
    }
    if (!c) for (const o of clips) if (o.pop.el.classList.contains('open')) turnOver(o, false);
    const hub = t.closest('.hub button');
    if (hub) { const g = +(hub.closest('.grp') as HTMLElement).dataset.grp!; light(pinned === g ? -1 : g); pinned = world.lit; }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && active()) rest(); });

  let pinned = -1;
  if (matchMedia('(hover: hover)').matches) {
    document.addEventListener('pointerover', (e) => {
      if (!active() || from) return;
      const c = of(e);
      for (const o of clips) { const to = o === c && !o.pop.el.classList.contains('open') ? 1 : 0; if (o.hover !== to) gsap.to(o, { hover: to, duration: 0.25, overwrite: 'auto', onUpdate: () => touch() }); }
      const g = (e.target as Element).closest?.<HTMLElement>('.hub, .tags li')?.closest<HTMLElement>('.grp');
      const want = g ? +g.dataset.grp! : pinned;
      if (want !== world.lit) light(want);
    });
  }
  document.addEventListener('focusin', (e) => {
    const g = (e.target as Element).closest?.<HTMLElement>('.hub button:focus-visible')?.closest<HTMLElement>('.grp');
    if (active() && g) light(+g.dataset.grp!);
  });

  // Drag the network. It springs back, so every name stays readable.
  let from: { x: number; y: number; el: HTMLElement } | null = null;
  document.addEventListener('pointerdown', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('[data-page="N"], [data-page="N1"], [data-page="N2"]');
    if (!active() || !el || e.button) return;
    from = { x: e.clientX, y: e.clientY, el }; gsap.killTweensOf(spin);
  });
  document.addEventListener('pointermove', (e) => {
    if (!from) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y;
    if (Math.hypot(dx, dy) < 5) return;
    from.el.classList.add('dragging');
    const soft = (v: number, max: number) => max * Math.tanh(v / max);
    spin.y = soft(dx / (L.single ? 340 : 760), 0.5);
    if (e.pointerType === 'mouse') spin.x = soft(dy / 760, 0.24);
    touch();
  });
  const drop = () => {
    if (!from) return;
    from.el.classList.remove('dragging'); from = null;
    gsap.to(spin, { x: 0, y: 0, duration: 1.3, ease: 'elastic.out(1, .55)', onUpdate: () => touch() });
  };
  document.addEventListener('pointerup', drop);
  document.addEventListener('pointercancel', drop);
}

/** For the flat version: undo what the 3D version did to the elements. */
export function reset() {
  for (const p of world.pops) { p.el.style.transform = ''; p.el.style.removeProperty('--sh'); p.el.classList.remove('open'); }
  document.querySelectorAll<HTMLElement>('.clip-f').forEach((f) => (f.inert = false));
  document.querySelectorAll('.lit').forEach((g) => g.classList.remove('lit'));
}
