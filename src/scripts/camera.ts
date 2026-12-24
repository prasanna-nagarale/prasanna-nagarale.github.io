// One camera for both worlds: three.js draws with it, and the HTML pages are
// projected with the same matrices, so text lands exactly on the paper.
// World: the magazine lies in the XY plane, spine at x = 0, +Z towards the reader. A page is 5 units tall.

export type Mat = number[]; // column-major 4x4

export interface Layout {
  vw: number; vh: number;      // canvas size in px
  single: boolean;             // one page at a time (phones, portrait tablets)
  W: number; H: number;        // page size the layout is set at, in CSS px
  k: number;                   // how much the camera enlarges it: over 1 on tablets and big monitors, just under 1 on the narrowest phones
  cy: number;                  // where the page's centre sits on the screen, in px
  w: number; h: number;        // page size in world units
  ppu: number;                 // layout px per world unit (screen px: ppu * k)
  dist: number;                // reading distance
}
export interface Pose { tx: number; ty: number; pitch: number; yaw: number; zoom: number; px: number; py: number }

export const BAR = 52;
export const FOV = 32;
const PAGER = 50;
const rad = Math.PI / 180;

/** `ease` under 1 sets the page larger and shows it smaller, for screens where the text would not fit otherwise. */
export function measure(stage: HTMLElement, ease = 1): Layout {
  const vw = document.documentElement.clientWidth;
  const vh = stage.clientHeight || innerHeight;
  const seen = innerHeight; // excludes the mobile browser's own bars
  const single = vw < 1180 || vw / seen < 1.05; // below 1180 a half-spread is too narrow for the stat cards
  const room = seen - BAR;
  let W: number, H: number, k = 1, cy = BAR + room / 2;
  if (single) {
    const under = room >= 650 ? PAGER : 8, free = room - 8 - under; // room for the page counter, unless the screen is short
    const w = Math.min(vw - 16, Math.round(free * 0.8)), tall = Math.min(free, w * 2.2);
    k = w > 560 ? Math.sqrt(w / 560) : Math.max(0.94, Math.min(1, w / 344));
    k = Math.max(0.88, k * ease); // smaller than this is hard to read: the flat version is better
    W = Math.round(w / k); H = Math.round(tall / k);
    cy = BAR + 8 + free / 2;
  } else {
    const free = room - (seen < 760 ? 14 : 34);
    k = Math.min(2, Math.max(1, Math.min(free / 900, (vw - 130) / 1476))) * ease;
    H = Math.min(Math.floor(free / k), 900);
    W = Math.min(Math.round(Math.max(H * 0.82, H < 680 ? 668 : 624)), Math.floor((vw - 32) / 2 / k));
  }
  H -= H % 2;
  const h = 5, ppu = H / h;
  return { vw, vh, single, W, H, k, cy, w: W / ppu, h, ppu, dist: vh / (ppu * k) / (2 * Math.tan((FOV * rad) / 2)) };
}
/** Room under a single page for the counter and its arrows. A phone gains it when its address bar slides away. */
export const pagerFits = (L: Layout) => L.single && innerHeight - L.cy - (L.H * L.k) / 2 >= PAGER - 4;

export function applyLayout(L: Layout) {
  const r = document.documentElement;
  r.classList.toggle('single', L.single);
  r.classList.toggle('tall', L.vw < 600 && L.H / L.W > 1.5); // phone-shaped cover
  r.classList.toggle('short', !L.single && L.H < 680); // small laptops: same spread, tighter setting
  r.classList.toggle('tight', L.single && L.H < 640); // short phones
  r.classList.toggle('tiny', L.single && L.H < 570); // the shortest phones, while the browser's bars are showing
  r.classList.toggle('pager', pagerFits(L));
  r.classList.toggle('margins', !L.single && L.vw / 2 - L.W * L.k >= 48); // room beside the page for the arrows
  r.style.setProperty('--k', L.k.toFixed(4));
  r.style.setProperty('--pw', L.W + 'px');
  r.style.setProperty('--ph', L.H + 'px');
}

/** Vertical shift that puts a page's centre at `cy` on the screen. */
const below = (L: Layout, cy = L.cy) => (L.vh / 2 - cy) / (L.ppu * L.k);

export const readPose = (L: Layout): Pose => ({ tx: L.single ? L.w / 2 : 0, ty: 0, pitch: 0, yaw: 0, zoom: 1, px: 0, py: -below(L) });

export function coverPose(L: Layout): Pose {
  if (!L.single) return { tx: L.w / 2, ty: 0, pitch: 27, yaw: 9, zoom: 1.2, px: (-0.225 * L.vw) / (L.ppu * L.k), py: -below(L) * 1.2 + 0.03 };
  // One page: the cover fills what the quote and the buttons leave free.
  const free = innerHeight - BAR - document.querySelector<HTMLElement>('.desk-copy')!.offsetHeight - 34;
  const zoom = Math.max(1.14, (L.H * L.k) / (free - 14));
  return { tx: L.w / 2, ty: 0, pitch: 16, yaw: 3, zoom, px: 0, py: -below(L, BAR + free / 2 + 2) * zoom };
}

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
  const flat = Math.abs(o[0] - L.k) < 0.004 && Math.abs(o[5] - L.k) < 0.004 && Math.abs(o[1]) + Math.abs(o[4]) < 0.002 && Math.abs(o[3]) + Math.abs(o[7]) < 1e-6;
  if (flat) { o[0] = o[5] = L.k; o[1] = o[4] = o[3] = o[7] = 0; o[12] = Math.round(o[12]); o[13] = Math.round(o[13]); }
  return `matrix3d(${o.map((v) => +v.toFixed(8)).join(',')})`;
}
