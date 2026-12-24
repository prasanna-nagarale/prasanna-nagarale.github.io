// Printed artwork for the WordRift gatefold: the shut flaps, their insides, and the lines that drift across all of it.
import type { Layout } from './camera';

/** Lines of "text" drifting from tight to loose, continuous from the left flap to the right one. `left` is the world x of the picture's edge. */
export function drift(c: CanvasRenderingContext2D, L: Layout, left: number) {
  c.fillStyle = '#6B1A24'; c.fillRect(0, 0, 1e5, 1e5);
  const W = c.canvas.width / c.getTransform().a, span = L.single ? 2 * L.w : 4 * L.w, from = L.single ? -L.w / 2 : -2 * L.w;
  c.lineCap = 'round';
  for (let k = 0; k < 9; k++) {
    c.strokeStyle = k % 3 === 1 ? 'rgba(217,120,60,.3)' : 'rgba(190,80,40,.26)';
    c.lineWidth = (0.018 + 0.011 * (k % 4)) * L.ppu;
    c.beginPath();
    for (let px = -8; px <= W + 8; px += 8) {
      const x = left + px / L.ppu, u = (x - from) / span;
      const y = (k - 4) * (0.1 + 0.62 * u * u) + (0.35 + 0.5 * u) * Math.sin(u * 9 + k * 0.32) - 0.3;
      px < 0 ? c.moveTo(px, (L.h / 2 - y) * L.ppu) : c.lineTo(px, (L.h / 2 - y) * L.ppu);
    }
    c.stroke();
  }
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
