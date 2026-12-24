// One camera for both worlds: three.js draws with it, and the HTML pages are
// projected with the same matrices, so text lands exactly on the paper.
// World: the magazine lies in the XY plane, spine at x = 0, +Z towards the reader. A page is 5 units tall.

export type Mat = number[]; // column-major 4x4

export interface Layout {
  vw: number; vh: number;      // canvas size in px
  single: boolean;             // one page at a time (phones, portrait tablets)
  W: number; H: number;        // page size in px at reading distance
  w: number; h: number;        // page size in world units
  ppu: number;                 // px per world unit at reading distance
  dist: number;                // reading distance
}
export interface Pose { tx: number; ty: number; pitch: number; yaw: number; zoom: number; px: number; py: number }

export const BAR = 52;
export const FOV = 32;
const rad = Math.PI / 180;

export function measure(stage: HTMLElement): Layout {
  const vw = document.documentElement.clientWidth;
  const vh = stage.clientHeight || innerHeight;
  const seen = innerHeight; // excludes the mobile browser's own bars
  const single = vw < 1180 || vw / seen < 1.05; // below 1180 a half-spread is too narrow for the stat cards
  let W: number, H: number;
  if (single) {
    W = Math.min(vw - 16, Math.round((seen - BAR - 16) * 0.8));
    H = Math.min(seen - BAR - 16, Math.round(W * 1.98));
  } else {
    H = Math.min(seen - BAR - (seen < 760 ? 14 : 34), 900);
    W = Math.min(Math.round(Math.max(H * 0.82, H < 680 ? 668 : 624)), Math.floor((vw - 32) / 2));
  }
  H -= H % 2;
  const h = 5, ppu = H / h;
  return { vw, vh, single, W, H, w: W / ppu, h, ppu, dist: vh / ppu / (2 * Math.tan((FOV * rad) / 2)) };
}

export function applyLayout(L: Layout) {
  const r = document.documentElement;
  r.classList.toggle('single', L.single);
  r.classList.toggle('tall', L.vw < 720 && L.H / L.W > 1.5); // phone-shaped cover
  r.classList.toggle('short', !L.single && L.H < 680); // small laptops: same spread, tighter setting
  r.classList.toggle('tight', L.single && L.H < 640); // short phones
  r.classList.toggle('roomy', L.single && L.H >= 700);
  r.style.setProperty('--pw', L.W + 'px');
  r.style.setProperty('--ph', L.H + 'px');
}

/** Vertical shift that centres a page in the space below the index bar. */
const below = (L: Layout) => (L.vh / 2 - (BAR + innerHeight) / 2) / L.ppu;

export const readPose = (L: Layout): Pose => ({ tx: L.single ? L.w / 2 : 0, ty: 0, pitch: 0, yaw: 0, zoom: 1, px: 0, py: -below(L) });

export const coverPose = (L: Layout): Pose =>
  L.single
    ? { tx: L.w / 2, ty: 0, pitch: 16, yaw: 3, zoom: 1.26, px: 0, py: -below(L) * 1.26 - 0.66 }
    : { tx: L.w / 2, ty: 0, pitch: 27, yaw: 9, zoom: 1.2, px: (-0.225 * L.vw) / L.ppu, py: -below(L) * 1.2 + 0.03 };

export const mul = (a: Mat, b: Mat): Mat => {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
};
export const move = (x: number, y: number, z: number): Mat => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
export const turnX = (a: number): Mat => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; };
export const turnY = (a: number): Mat => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; };
export const turnZ = (a: number): Mat => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };

/** Camera placement in the world. `tilt` is the cursor's small nudge, in degrees. */
export function cameraWorld(L: Layout, p: Pose, tilt: { x: number; y: number }): Mat {
  let m = mul(move(p.tx, p.ty, 0), turnZ(p.yaw * rad));
  m = mul(m, turnX((p.pitch + tilt.y) * rad));
  m = mul(m, turnY(tilt.x * rad));
  return mul(m, move(p.px, p.py, L.dist * p.zoom));
}

export function viewProjection(L: Layout, p: Pose, tilt: { x: number; y: number }): Mat {
  let v = move(-p.px, -p.py, -L.dist * p.zoom);
  v = mul(v, turnY(-tilt.x * rad));
  v = mul(v, turnX(-(p.pitch + tilt.y) * rad));
  v = mul(v, turnZ(-p.yaw * rad));
  v = mul(v, move(-p.tx, -p.ty, 0));
  const f = 1 / Math.tan((FOV * rad) / 2);
  const proj: Mat = [f / (L.vw / L.vh), 0, 0, 0, 0, f, 0, 0, 0, 0, -1, -1, 0, 0, -0.1, 0];
  return mul(proj, v);
}

/** CSS matrix3d that puts an element (origin top-left, px units) on a plane in the world. */
export function cssMatrix(L: Layout, vp: Mat, model: Mat, x0: number, y0: number, z0: number): string {
  const s = 1 / L.ppu;
  const local: Mat = [s, 0, 0, 0, 0, -s, 0, 0, 0, 0, s, 0, x0, y0, z0, 1];
  const c = mul(mul(vp, model), local);
  const o: number[] = [];
  for (let i = 0; i < 4; i++) {
    const x = c[i * 4], y = c[i * 4 + 1], w = c[i * 4 + 3];
    o.push(0.5 * (x + w) * L.vw, 0.5 * (w - y) * L.vh, i === 2 ? 1 : 0, w);
  }
  const k = o[15];
  for (let i = 0; i < 16; i++) o[i] /= k;
  o[10] = 1;
  // Face-on at reading distance: plain whole-pixel move, so text stays crisp.
  const flat = Math.abs(o[0] - 1) < 0.004 && Math.abs(o[5] - 1) < 0.004 && Math.abs(o[1]) + Math.abs(o[4]) < 0.002 && Math.abs(o[3]) + Math.abs(o[7]) < 1e-6;
  if (flat) { o[0] = o[5] = 1; o[1] = o[4] = o[3] = o[7] = 0; o[12] = Math.round(o[12]); o[13] = Math.round(o[13]); }
  return `matrix3d(${o.map((v) => +v.toFixed(8)).join(',')})`;
}
