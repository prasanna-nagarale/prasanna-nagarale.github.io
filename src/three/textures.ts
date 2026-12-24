import * as THREE from 'three';
import { pause } from '../scripts/world';

function draw(w: number, h: number, fn: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  fn(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
// Fixed seed, so the desk and the paper look the same on every visit.
function random(seed: number) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }

export const grain = () => draw(256, 256, (c) => {
  const r = random(7), d = c.createImageData(256, 256);
  for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = 112 + r() * 32; d.data[i + 3] = 255; }
  c.putImageData(d, 0, 0);
  for (let i = 0; i < 420; i++) {
    c.strokeStyle = r() > 0.5 ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.12)';
    const x = r() * 256, y = r() * 256, a = r() * 6.3, l = 4 + r() * 14;
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 2, y + Math.sin(a) * l * 0.5 - 2, x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
  }
}, false);

/** Dark wood with one warm pool of lamplight around the magazine. Drawn in slices so it never blocks the page. */
export async function desk(N: number) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const c = cv.getContext('2d')!, r = random(23), k = N / 1536;
  c.fillStyle = '#1F130D'; c.fillRect(0, 0, N, N);
  const strokes = Math.round(1700 * Math.min(1, k * 1.1));
  for (let i = 0; i < strokes; i++) {
    const y = r() * N, x = r() * N - 500 * k, l = (300 + r() * 1300) * k;
    c.strokeStyle = r() > 0.45 ? `rgba(96,62,41,${0.03 + r() * 0.07})` : `rgba(8,4,3,${0.04 + r() * 0.1})`;
    c.lineWidth = (0.7 + r() * 3) * k;
    c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + l * 0.3, y + r() * 10 - 5, x + l * 0.7, y + r() * 10 - 5, x + l, y + r() * 8 - 4); c.stroke();
    if (i % 200 === 199) await pause();
  }
  const g = c.createRadialGradient(N * 0.53, N * 0.48, N * 0.03, N * 0.53, N * 0.48, N * 0.36);
  g.addColorStop(0, 'rgba(255,190,120,.27)'); g.addColorStop(0.45, 'rgba(214,128,72,.13)'); g.addColorStop(1, 'rgba(60,30,14,0)');
  c.globalCompositeOperation = 'screen'; c.fillStyle = g; c.fillRect(0, 0, N, N);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Page edges, seen on the side of the block. */
export const edges = () => draw(8, 128, (c) => {
  const r = random(5);
  for (let y = 0; y < 128; y++) { const v = 190 + r() * 45; c.fillStyle = `rgb(${v},${v * 0.92},${v * 0.8})`; c.fillRect(0, y, 8, 1); }
});

/** The same edges seen from above, as thin lines beside the open page. */
export const fan = () => draw(64, 8, (c) => {
  const r = random(9);
  for (let x = 0; x < 64; x++) { const v = (x % 9 < 2 ? 120 : 196 + r() * 26) * (1 - x / 220); c.fillStyle = `rgb(${v},${v * 0.92},${v * 0.8})`; c.fillRect(x, 0, 1, 8); }
});

/** Back of a single sheet on phones: a printed endpaper, never a blank side. */
export const endpaper = (w: number, h: number) => draw(512, Math.round((512 * h) / w), (c) => {
  const H = c.canvas.height;
  c.fillStyle = '#6B1A24'; c.fillRect(0, 0, 512, H);
  c.fillStyle = 'rgba(242,232,216,.2)'; c.font = '900 46px Playfair'; c.textBaseline = 'middle';
  for (let y = 30, i = 0; y < H + 40; y += 62, i++) for (let x = i % 2 ? -190 : -30; x < 540; x += 330) c.fillText('AI Quarterly', x, y);
});
