// Printed artwork for the WordRift gatefold: the shut flaps, their insides, and the lines that drift across all of it.
import type { Layout } from './camera';
import { world } from './world';

const OXBLOOD = '#6B1A24';

/** Height of line `k` (0 to 8) at world x. The raised ribbons follow the same lines. */
export const driftY = (L: Layout, k: number, x: number) => {
  const u = L.single ? (x + L.w / 2) / (2 * L.w) : (x + 2 * L.w) / (4 * L.w);
  return (k - 4) * (0.1 + 0.95 * (u - 0.12) ** 2) + 0.2 + (0.95 + 0.05 * k) * Math.sin(u * 6.2 + 0.15 + k * 0.13);
};
export const driftWidth = (k: number) => 0.05 + 0.03 * (k % 4);

/** Lines of "text" drifting from tight to loose, continuous from the left flap to the right one. `left` is the world x of the picture's edge. */
export function drift(c: CanvasRenderingContext2D, L: Layout, left: number) {
  c.fillStyle = OXBLOOD; c.fillRect(0, 0, 1e5, 1e5);
  const W = c.canvas.width / c.getTransform().a;
  for (let k = 0; k < 9; k++) {
    c.strokeStyle = k % 3 === 1 ? 'rgba(217,120,60,.24)' : 'rgba(190,80,40,.2)';
    c.lineWidth = driftWidth(k) * L.ppu;
    c.beginPath();
    for (let px = -8; px <= W + 8; px += 8) {
      const y = driftY(L, k, left + px / L.ppu);
      px < 0 ? c.moveTo(px, (L.h / 2 - y) * L.ppu) : c.lineTo(px, (L.h / 2 - y) * L.ppu);
    }
    c.stroke();
  }
}

/** The printed sun behind the portrait. */
function sunburst(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  c.fillStyle = '#B35218'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  c.fillStyle = '#C96C2C';
  for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2, d = Math.PI / 56; c.beginPath(); c.moveTo(x, y); c.arc(x, y, r, a - d, a + d); c.fill(); }
  c.strokeStyle = '#F2E8D8'; c.lineWidth = r * 0.02; c.beginPath(); c.arc(x, y, r * 0.93, 0, 7); c.stroke();
}
/** Quiet rings on the back cover. */
function rings(c: CanvasRenderingContext2D, L: Layout) {
  c.strokeStyle = '#7C2630'; c.lineWidth = L.W * 0.03;
  for (let i = 1; i < 14; i++) { c.beginPath(); c.arc(L.W / 2, L.H * 1.02, i * L.W * 0.1, 0, 7); c.stroke(); }
}
/** Artwork printed on a page under its words, or null. */
export function pageArt(page: string, L: Layout, left: number): ((c: CanvasRenderingContext2D) => void) | null {
  if (/^G/.test(page)) return (c) => drift(c, L, left);
  if (page === 'Z') return (c) => rings(c, L);
  if (page !== 'A') return null;
  const b = world.photo.box;
  return (c) => sunburst(c, (b.x + b.w * 0.515 - left) * L.ppu, (L.h / 2 - b.y - b.h * 0.6) * L.ppu, b.w * 0.47 * L.ppu);
}

/** Insides of both flaps side by side: left flap first. They carry the same lines out to the edges of the desk. */
export function innerFlaps(c: CanvasRenderingContext2D, L: Layout) {
  const flap = L.single ? L.W / 2 : L.W, w = flap / L.ppu, starts = L.single ? [-w, L.w] : [-2 * w, w];
  starts.forEach((x, i) => {
    c.save();
    c.beginPath(); c.rect(i * flap, 0, flap, L.H); c.clip();
    c.translate(i * flap, 0);
    drift(c, L, x);
    c.restore();
  });
}

/** The shut gatefold: one title across both flaps, so it splits as they open. */
export function closedGate(c: CanvasRenderingContext2D, W: number, H: number) {
  c.fillStyle = '#B35218'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#F2E8D8'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  const lines = W > H ? ['The Work'] : ['The', 'Work'];
  c.font = '900 100px Playfair';
  const size = (100 * W * 0.92) / Math.max(...lines.map((l) => c.measureText(l).width));
  c.font = `900 ${size}px Playfair`;
  lines.forEach((l, i) => c.fillText(l, W / 2, H / 2 + size * (0.32 + (i - (lines.length - 1) / 2) * 0.92)));
  c.strokeStyle = 'rgba(27,12,8,.35)'; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(W / 2, 0); c.lineTo(W / 2, H); c.stroke();
}
