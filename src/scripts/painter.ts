// Makes the "picture copy" of a page for the moving sheet: reads the live HTML
// layout and redraws it on a canvas, word by word, with the same fonts.

export interface Picture { art: HTMLCanvasElement; foil: HTMLCanvasElement | null }

export interface PaintOptions {
  paper: string;
  /** Bio inked in and counters finished, as the page looks when it is turned away. */
  done?: boolean;
  /** Elements to leave out. */
  skip?: string;
  /** Extra drawing between the paper and the text. Units are page pixels. */
  under?: (ctx: CanvasRenderingContext2D) => void;
}

/** Runs a drawing on a fresh canvas of W × H page pixels. */
export function sketch(W: number, H: number, scale: number, fn: (ctx: CanvasRenderingContext2D) => void): Picture {
  const art = document.createElement('canvas');
  art.width = Math.round(W * scale); art.height = Math.round(H * scale);
  const ctx = art.getContext('2d')!;
  ctx.scale(art.width / W, art.height / H);
  fn(ctx);
  return { art, foil: null };
}

/** The striped edge of an airmail letter. Matches the border-image in spreads.css. */
function airmail(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, b: number) {
  c.save();
  c.beginPath(); c.rect(x, y, w, h); c.rect(x + b, y + b, w - 2 * b, h - 2 * b); c.clip('evenodd');
  const reach = w + h, k = Math.SQRT2;
  for (let t = 0, i = 0; t * k < reach; t += 14, i++) {
    c.fillStyle = ['#6B1A24', '#FAF3E7', '#B35218', '#FAF3E7'][i % 4];
    const a = reach - t * k, z = a - 14 * k; // x + y along the stripe's two edges
    c.beginPath(); c.moveTo(x + a, y); c.lineTo(x, y + a); c.lineTo(x, y + z); c.lineTo(x + z, y); c.fill();
  }
  c.restore();
}

const HIDDEN = '.sr, .clip-b, .used, .z-sent, .l-status, .s-dial';

export function paint(el: HTMLElement, W: number, H: number, scale: number, { paper, done, skip, under }: PaintOptions): Picture {
  const art = document.createElement('canvas');
  art.width = Math.round(W * scale); art.height = Math.round(H * scale);
  const ctx = art.getContext('2d')!;
  ctx.scale(art.width / W, art.height / H);
  ctx.fillStyle = paper; ctx.fillRect(0, 0, W, H);
  under?.(ctx);
  let foil: HTMLCanvasElement | null = null, fx: CanvasRenderingContext2D | null = null;
  if (el.querySelector('.foil')) {
    foil = document.createElement('canvas'); foil.width = art.width >> 1; foil.height = art.height >> 1;
    fx = foil.getContext('2d')!; fx.scale(foil.width / W, foil.height / H);
  }

  el.classList.add('flat');
  const o = el.getBoundingClientRect();
  const range = document.createRange();

  const text = (node: Text, cs: CSSStyleDeclaration, host: Element) => {
    const isFoil = !!host.closest('.foil');
    const color = isFoil ? '#D9A94E' : !done && host.closest('.ink-line') ? getComputedStyle(document.documentElement).getPropertyValue('--ink-pale') : cs.color;
    const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const targets = isFoil && fx ? [ctx, fx] : [ctx];
    for (const c of targets) { c.font = font; c.fillStyle = c === fx ? '#fff' : color; c.textBaseline = 'alphabetic'; }
    const up = cs.textTransform === 'uppercase';
    const spaced = parseFloat(cs.letterSpacing) || 0;
    const native = 'letterSpacing' in ctx;
    if (native) for (const c of targets) (c as any).letterSpacing = spaced ? cs.letterSpacing : '0px';
    const draw = (a: number, b: number) => {
      range.setStart(node, a); range.setEnd(node, b);
      const rects = range.getClientRects();
      if (!rects.length) return;
      if ((rects.length > 1 || (spaced && !native)) && b - a > 1) { for (let i = a; i < b; i++) draw(i, i + 1); return; }
      const r = rects[0], m = ctx.measureText('x');
      const asc = m.fontBoundingBoxAscent, desc = m.fontBoundingBoxDescent;
      const y = r.top - o.top + (r.height - asc - desc) / 2 + asc;
      const s = node.data.slice(a, b);
      for (const c of targets) c.fillText(up ? s.toUpperCase() : s, r.left - o.left, y);
    };
    for (const m of node.data.matchAll(/\S+/g)) draw(m.index!, m.index! + m[0].length);
  };

  const walk = (e: HTMLElement, root = false) => {
    const cs = getComputedStyle(e);
    if (cs.display === 'none' || cs.visibility === 'hidden' || e.matches(HIDDEN) || (skip && e.matches(skip))) return;
    const r = e.getBoundingClientRect(), x = r.left - o.left, y = r.top - o.top;
    ctx.save(); fx?.save();
    if (!root) {
      const radius = cs.borderTopLeftRadius.endsWith('%') ? (r.width * parseFloat(cs.borderTopLeftRadius)) / 100 : parseFloat(cs.borderTopLeftRadius) || 0;
      const box = (c: CanvasRenderingContext2D, d = 0) => { c.beginPath(); c.roundRect(x + d, y + d, r.width - 2 * d, r.height - 2 * d, Math.max(0, radius - d)); };
      const fill = e.hasAttribute('data-tab') ? '#FAF3E7' : cs.backgroundColor;
      if (fill !== 'rgba(0, 0, 0, 0)' && fill !== 'transparent') { ctx.fillStyle = fill; box(ctx); ctx.fill(); }
      if (e.hasAttribute('data-grad')) {
        const g = ctx.createLinearGradient(0, y, 0, y + r.height);
        g.addColorStop(0, 'rgba(42,9,14,0)'); g.addColorStop(0.82, 'rgba(42,9,14,.92)'); g.addColorStop(1, 'rgba(42,9,14,.92)');
        ctx.fillStyle = g; ctx.fillRect(x, y, r.width, r.height);
      }
      if (e.hasAttribute('data-airmail')) airmail(ctx, x, y, r.width, r.height, parseFloat(cs.borderTopWidth));
      const bw = parseFloat(cs.borderTopWidth), all = bw && parseFloat(cs.borderLeftWidth);
      if (bw && !all) { ctx.fillStyle = cs.borderTopColor; ctx.fillRect(x, y, r.width, bw); }
      if (all) { ctx.strokeStyle = cs.borderTopColor; ctx.lineWidth = bw; box(ctx, bw / 2); ctx.stroke(); }
      const line = parseFloat(cs.borderBottomWidth);
      if (line && !all) { ctx.fillStyle = cs.borderBottomColor; ctx.fillRect(x, y + r.height - line, r.width, line); }
      if (cs.overflowX === 'hidden') { box(ctx); ctx.clip(); if (fx) { box(fx); fx.clip(); } }
    }
    if (e instanceof HTMLImageElement) {
      if (e.complete && e.naturalWidth) {
        ctx.imageSmoothingQuality = 'high';
        const cast = e.hasAttribute('data-shadow') && cs.filter.match(/rgba?\([^)]+\)|-?[\d.]+px/g);
        if (cast) { const k = art.width / W; ctx.shadowColor = cast[0]; ctx.shadowOffsetX = parseFloat(cast[1]) * k; ctx.shadowOffsetY = parseFloat(cast[2]) * k; ctx.shadowBlur = parseFloat(cast[3]) * 2 * k; }
        if (cs.objectFit === 'cover') {
          const k = Math.max(r.width / e.naturalWidth, r.height / e.naturalHeight), w = r.width / k, h = r.height / k;
          ctx.drawImage(e, (e.naturalWidth - w) / 2, (e.naturalHeight - h) / 2, w, h, x, y, r.width, r.height);
        } else ctx.drawImage(e, x, y, r.width, r.height);
        if (fx) { fx.globalCompositeOperation = 'destination-out'; fx.drawImage(e, x, y, r.width, r.height); }
      }
    } else if (e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement) {
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; ctx.textBaseline = 'middle';
      ctx.fillStyle = e.value ? cs.color : getComputedStyle(e, '::placeholder').color;
      const lh = parseFloat(cs.lineHeight), pad = parseFloat(cs.paddingLeft), room = r.width - 2 * pad;
      let line = '', ty = y + parseFloat(cs.paddingTop) + lh / 2;
      const flush = () => { if (ty < y + r.height - lh / 4) ctx.fillText(line, x + pad, ty); ty += lh; line = ''; };
      for (const part of (e.value || e.placeholder).split('\n')) {
        for (const word of part.split(' ')) { if (line && ctx.measureText(line + ' ' + word).width > room) flush(); line += (line ? ' ' : '') + word; }
        flush();
      }
    } else if (done && e.dataset.num) {
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; ctx.fillStyle = cs.color; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'center';
      const m = ctx.measureText('0'), asc = m.fontBoundingBoxAscent, desc = m.fontBoundingBoxDescent;
      ctx.fillText(e.dataset.num, x + r.width / 2, y + (r.height - asc - desc) / 2 + asc);
    } else {
      for (const n of e.childNodes) n.nodeType === 3 ? text(n as Text, cs, e) : n.nodeType === 1 && walk(n as HTMLElement);
    }
    ctx.restore(); fx?.restore();
  };
  walk(el, true);
  el.classList.remove('flat');
  return { art, foil };
}
