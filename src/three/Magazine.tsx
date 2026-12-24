import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { cameraWorld } from '../scripts/camera';
import { driftWidth, driftY } from '../scripts/artwork';
import { STRIP } from '../scripts/pops';
import { S, canvas, pause, world, type Face } from '../scripts/world';
import { curlDepth, paperMaterial, type Paper } from './paper';
import { deskThings } from './desk';
import { endpaper } from './textures';

const PAPER = '#F2E8D8', OXBLOOD = '#6B1A24', THICK = 0.13, STEP = 0.004;

// Ambient + lamp add up to exactly 1 on a flat page, so canvas paper matches CSS paper.
const LAMP = new THREE.Vector3(-0.46, 0.2, 0.865).normalize();
const AMBIENT = 0.56;

export interface Common { grain: THREE.Texture; desk: THREE.Texture; edges: THREE.Texture; fan: THREE.Texture }

export function Magazine({ common, ready }: { common: Common; ready: () => void }) {
  const { gl, camera, scene, advance, setSize } = useThree();
  const first = useRef(true);
  const [version, setVersion] = useState(world.version);

  const kit = useMemo(() => {
    const { L } = world, max = Math.min(8, gl.capabilities.getMaxAnisotropy());
    const size: [number, number] = [L.w, L.h];
    const group = new THREE.Group();
    const trash: { dispose(): void }[] = [];
    const keep = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);
    const cast = (m: THREE.Mesh) => ((m.castShadow = m.receiveShadow = true), group.add(m), m);

    // Picture copies become textures the first time a page needs them.
    const art = new Map<string, { map: THREE.Texture; foil: THREE.Texture | null }>();
    const textureOf = (key: string) => {
      const have = art.get(key);
      if (have) return have;
      const p = world.pictures[key];
      if (!p) return null;
      const make = (cv: HTMLCanvasElement, srgb: boolean) => { const t = keep(new THREE.CanvasTexture(cv)); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = max; return t; };
      const made = { map: make(p.art, true), foil: p.foil && make(p.foil, false) };
      art.set(key, made);
      return made;
    };

    const forget = (key: string) => { art.get(key)?.map.dispose(); art.delete(key); };

    interface Print { mat: Paper; page: string; key: string | null }
    const prints: Print[] = [];
    const face = (f: Face, extra: Partial<Parameters<typeof paperMaterial>[0]>) => {
      const mat = keep(paperMaterial({ size, color: /^(cover|G|Z)/.test(f.page) ? OXBLOOD : PAPER, grain: common.grain, ...extra }));
      if (f.half) mat.u.uWin.value.set(f.half === 'L' ? 0 : 0.5, 0.5);
      prints.push({ mat, page: f.page, key: null });
      return mat;
    };

    // Two stacks of pages, left and right of the spine. They grow and shrink as pages turn.
    const side = keep(new THREE.MeshLambertMaterial({ map: common.edges }));
    const dark = keep(new THREE.MeshLambertMaterial({ color: OXBLOOD }));
    const stackGeo = keep(new THREE.BoxGeometry(L.w - 0.02, L.h - 0.03, 1)), boardGeo = keep(new THREE.BoxGeometry(L.w + 0.03, L.h + 0.02, 0.02));
    const fanMat = keep(new THREE.MeshLambertMaterial({ map: common.fan, side: THREE.DoubleSide })), fanGeo = keep(new THREE.PlaneGeometry(1, L.h - 0.02)); fanGeo.translate(0.5, 0, 0);
    const stacks = [-1, 1].map((s) => {
      const block = cast(new THREE.Mesh(stackGeo, [side, dark, side, side, dark, dark])), board = cast(new THREE.Mesh(boardGeo, dark));
      block.position.x = s * (L.w / 2 - 0.01); board.position.set((s * L.w) / 2, 0, -THICK - 0.014);
      // The edges of the pages below, fanned out a little beside the open page.
      const fanned = new THREE.Mesh(fanGeo, fanMat); fanned.receiveShadow = true; fanned.position.set(s * L.w, 0, -0.02); fanned.scale.x = s; group.add(fanned);
      return { block, board, fanned };
    });

    // Moving sheets.
    const n = world.sheets.length;
    const sheetGeo = (w: number, t: number) => { const g = keep(new THREE.BoxGeometry(w, L.h, t, 48, 14, 1)); g.translate(w / 2, 0, 0); return g; };
    const pageGeo = sheetGeo(L.w, 0.008), coverGeo = sheetGeo(L.w, 0.018);
    const lining = world.sheets.some((s) => !s.back) ? keep(endpaper(L.w, L.h)) : null;
    const sheets = world.sheets.map((s, i) => {
      const hard = i === 0 || (!L.single && i === n - 1), shared = { uTurn: { value: 0 } }, bend = hard ? 0.17 : 0.27;
      const front = face(s.front, { curl: bend, shared, spine: 'left' });
      const back = s.back ? face(s.back, { curl: bend, shared, spine: 'right' }) : keep(paperMaterial({ size, color: OXBLOOD, picture: lining, grain: common.grain, curl: bend, shared, spine: 'right' }));
      const edge = keep(paperMaterial({ size, color: hard ? '#8d5a55' : '#d9ccb8', grain: common.grain, curl: bend, shared }));
      const mesh = cast(new THREE.Mesh(hard ? coverGeo : pageGeo, [edge, edge, edge, edge, front, back]));
      mesh.customDepthMaterial = keep(curlDepth(front));
      mesh.frustumCulled = false;
      return { mesh, shared, sink: hard ? 0.005 : 0 }; // thick covers sit lower, so every open page is level
    });
    let base: THREE.Mesh | null = null;
    if (world.base) {
      base = new THREE.Mesh(keep(new THREE.PlaneGeometry(L.w, L.h)), face({ page: world.base, half: null }, { spine: 'left' }));
      base.position.set(L.w / 2, 0, 0); base.receiveShadow = true; group.add(base);
    }

    // The WordRift gatefold: two flaps hinged on the outer edges. The right one is the left one mirrored.
    const flapW = L.single ? L.w / 2 : L.w, flapGeo = sheetGeo(flapW, 0.006);
    const flaps = [0, 1].map((i) => {
      const shared = { uTurn: { value: 0 } }, opts = { size: [flapW, L.h] as [number, number], color: OXBLOOD, grain: common.grain, curl: 0.24, shared, spine: 'none' as const };
      const shut = keep(paperMaterial(opts)), inside = keep(paperMaterial(opts)), edge = keep(paperMaterial({ ...opts, color: '#8d5a55' }));
      for (const m of [shut, inside]) i ? m.u.uWin.value.set(1, -0.5) : m.u.uWin.value.set(0, 0.5);
      const mesh = cast(new THREE.Mesh(flapGeo, [edge, edge, edge, edge, shut, inside]));
      mesh.customDepthMaterial = keep(curlDepth(shut));
      mesh.frustumCulled = false; mesh.visible = false;
      mesh.position.set(i ? L.w : L.single ? 0 : -L.w, 0, 0.0045); mesh.scale.x = i ? -1 : 1;
      return { mesh, shared, shut, inside };
    });

    // Photo: a die-cut card that stands up from the page.
    const pb = world.photo.box;
    // Drawn at a known size first: an image chosen by the browser from a list reports its shown size, not its real one.
    const print = document.createElement('canvas'); print.width = L.single ? 720 : 913; print.height = L.single ? 888 : 1126;
    print.getContext('2d')!.drawImage(world.photo.img, 0, 0, print.width, print.height);
    const pt = keep(new THREE.CanvasTexture(print)); pt.colorSpace = THREE.SRGBColorSpace; pt.anisotropy = max; pt.needsUpdate = true;
    const cut = document.createElement('canvas'); cut.width = 512; cut.height = Math.round((512 * pb.h) / pb.w);
    const cc = cut.getContext('2d')!; cc.fillRect(0, 0, 512, cut.height); cc.filter = 'brightness(0) invert(1)'; cc.drawImage(world.photo.img, 0, 0, 512, cut.height);
    const pa = keep(new THREE.CanvasTexture(cut));
    const pg = keep(new THREE.PlaneGeometry(pb.w, pb.h)); pg.translate(0, pb.h / 2, 0);
    const photo = new THREE.Group();
    photo.position.set(pb.x + pb.w / 2, pb.y, 0.012);
    const card = new THREE.Mesh(pg, keep(new THREE.MeshLambertMaterial({ map: pt, alphaTest: 0.04, transparent: true, side: THREE.DoubleSide })));
    card.castShadow = true;
    const behind = new THREE.Mesh(pg, keep(new THREE.MeshBasicMaterial({ color: '#B9A587', alphaMap: pa, alphaTest: 0.04, transparent: true, side: THREE.DoubleSide })));
    behind.position.set(0.006, 0, -0.012); behind.renderOrder = 1; card.renderOrder = 2;
    photo.add(behind, card); group.add(photo);

    // Stat tabs.
    const sheet = keep(new THREE.MeshLambertMaterial({ color: '#FAF3E7' }));
    const tabs = world.tabs.boxes.map((b) => {
      const g = new THREE.Group(); g.position.set(b.x + b.w / 2, b.y, 0.012);
      const geo = keep(new THREE.BoxGeometry(b.w, b.h, 0.014)); geo.translate(0, b.h / 2, 0);
      const m = new THREE.Mesh(geo, sheet); m.castShadow = m.receiveShadow = true; g.add(m); group.add(g);
      return g;
    });

    // Twins of the HTML pop-ups: they give them thickness and shadow.
    const unit = keep(new THREE.BoxGeometry(1, 1, 0.012)); unit.translate(0, 0, -0.008);
    const twins = keep(new THREE.InstancedMesh(unit, sheet, Math.max(1, world.pops.length)));
    twins.castShadow = twins.receiveShadow = true; twins.frustumCulled = false; group.add(twins);

    // The Record: the boxes its steps stand on.
    const cube = keep(new THREE.BoxGeometry(1, 1, 1));
    const steps = world.pops.filter((p) => p.step).map((p) => {
      const mesh = cast(new THREE.Mesh(cube, keep(new THREE.MeshLambertMaterial({ color: p.step!.color }))));
      mesh.matrixAutoUpdate = false; mesh.frustumCulled = false;
      return { mesh, p };
    });

    // WordRift: six of the printed lines lift off the page as ribbons.
    const RIBBONS = L.single ? [] : [[0, 0.35, '#B35218'], [1, 0.75, '#F2E8D8'], [2, 0.5, '#D9853B'], [3, 1.0, '#B35218'], [5, 0.7, '#FFD9A0'], [6, 1.15, '#D9853B'], [7, 0.85, '#F2E8D8'], [8, 0.55, '#B35218']] as const;
    const SEG = 72, ribbonGeo = new THREE.BufferGeometry(), rp = new THREE.BufferAttribute(new Float32Array(RIBBONS.length * (SEG + 1) * 6), 3), rc = new THREE.BufferAttribute(new Float32Array(RIBBONS.length * (SEG + 1) * 6), 3);
    const ri: number[] = [];
    RIBBONS.forEach(([, , tone], r) => {
      const t = new THREE.Color(tone);
      for (let i = 0; i <= SEG; i++) { const v = (r * (SEG + 1) + i) * 2; rc.setXYZ(v, t.r, t.g, t.b); rc.setXYZ(v + 1, t.r, t.g, t.b); if (i < SEG) ri.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
    });
    ribbonGeo.setAttribute('position', rp); ribbonGeo.setAttribute('color', rc); ribbonGeo.setIndex(ri);
    const ribbons = cast(new THREE.Mesh(keep(ribbonGeo), keep(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))));
    ribbons.frustumCulled = false; ribbons.visible = false;
    let risen = -1;
    const raiseRibbons = (v: number) => {
      ribbons.visible = v > 0.001;
      if (!ribbons.visible || Math.abs(v - risen) < 1e-4) return;
      risen = v;
      RIBBONS.forEach(([k, high], r) => {
        for (let i = 0; i <= SEG; i++) {
          const s = i / SEG, x = L.w * (-1.85 + 1.8 * s), arch = Math.sin(Math.PI * s ** 1.1) ** 1.3, ends = Math.min(1, s * 9, (1 - s) * 4.5), lift = v * high * arch;
          const roll = v * arch * 0.95 * Math.sin(s * 7 + k * 0.9), half = driftWidth(k) * (0.5 + 0.45 * v * arch) * ends * (2 - ends), y = driftY(L, k, x) + 0.16 * lift, n = (r * (SEG + 1) + i) * 2;
          rp.setXYZ(n, x, y - half * Math.cos(roll), 0.012 + lift - half * Math.sin(roll)); rp.setXYZ(n + 1, x, y + half * Math.cos(roll), 0.012 + lift + half * Math.sin(roll));
        }
      });
      rp.needsUpdate = true; ribbonGeo.computeVertexNormals();
    };

    // The Signal: quarter rings that rise one above the other.
    const dial = world.dial && world.dial.box.w > 0.3 ? world.dial : null;
    const rings = !dial ? [] : ['#6B1A24', '#B35218', '#D9853B', '#6B1A24', '#B35218'].map((color, i) => {
      const reach = Math.min(dial.box.w, dial.box.h), r = reach * (0.24 + 0.17 * i), g = new THREE.Shape();
      const a0 = 0.02, a1 = Math.PI / 2 - 0.02, t = reach * 0.1;
      g.absarc(0, 0, r + t / 2, a0, a1, false); g.absarc(0, 0, r - t / 2, a1, a0, true); g.closePath();
      const mesh = cast(new THREE.Mesh(keep(new THREE.ExtrudeGeometry(g, { depth: 0.018, bevelEnabled: false, curveSegments: 40 })), keep(new THREE.MeshLambertMaterial({ color }))));
      mesh.position.set(dial.box.x, dial.box.y, 0); mesh.visible = false;
      return mesh;
    });
    if (dial) { const m = cast(new THREE.Mesh(keep(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 32)), keep(new THREE.MeshLambertMaterial({ color: '#B35218' })))); m.rotation.x = Math.PI / 2; m.position.set(dial.box.x + 0.05, dial.box.y + 0.05, 0.03); m.visible = false; rings.push(m); }

    // Paper strips between the parts of the network.
    const strips = new THREE.BufferGeometry();
    const vertices = Math.max(1, world.links.length) * 6 * BENDS;
    const at = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3), tint = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3), up = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3);
    for (let i = 0; i < vertices; i++) up.setXYZ(i, 0, 0, 1);
    strips.setAttribute('position', at); strips.setAttribute('color', tint); strips.setAttribute('normal', up);
    const web = cast(new THREE.Mesh(keep(strips), keep(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))));
    web.frustumCulled = false;

    const deskMesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(34, 34)), keep(new THREE.MeshLambertMaterial({ map: common.desk })));
    deskMesh.position.z = -THICK - 0.03; deskMesh.receiveShadow = true; group.add(deskMesh);
    const things = L.single ? null : deskThings(keep, L.w, -THICK - 0.03);
    if (things) group.add(things);

    return { L, group, prints, textureOf, forget, sheets, base, stacks, flaps, photo, tabs, twins, steps, raiseRibbons, rings, dial, things, strips, web, dispose: () => trash.forEach((t) => t.dispose()) };
  }, [version, common, gl]);

  useEffect(() => () => kit.dispose(), [kit]);

  useLayoutEffect(() => {
    const { L } = kit;
    camera.matrixAutoUpdate = false;
    const m = new THREE.Matrix4(), scaled = new THREE.Matrix4(), a = new THREE.Vector3(), b = new THREE.Vector3(), across = new THREE.Vector3();
    const plain = new THREE.Color('#BFA98A'), trunk = new THREE.Color('#8E6F55'), lit = new THREE.Color('#B35218'), dim = new THREE.Color('#DDCDB5'), glow = new THREE.Color('#E0701C'), shade = new THREE.Color();
    // Drop resolution once if this machine can't keep up.
    let frames = 0, spent = 0, last = 0, lowered = false;

    const setPicture = (mat: Paper, key: string | null) => {
      const t = key ? kit.textureOf(key) : null;
      mat.u.uPrint.value = t ? 1 : 0;
      if (t) { mat.u.uPicture.value = t.map; mat.u.uFoil.value = t.foil; mat.u.uFoilOn.value = t.foil ? 1 : 0; }
    };

    const drawStrips = () => {
      const pos = kit.strips.attributes.position as THREE.BufferAttribute, col = kit.strips.attributes.color as THREE.BufferAttribute;
      let v = 0;
      for (const k of world.links) if (world.live.has(k.a.page)) {
        const hot = k.group === world.lit && k.group >= 0, tone = hot ? lit : world.lit >= 0 ? dim : k.group < 0 ? trunk : plain, half = (STRIP / 2) * (hot ? 1.8 : 1);
        // Where the signal is on this strip, 0 at its first end. Left groups run towards the middle, right ones away from it.
        const part = L.single ? 0 : k.group < 0 ? 1 : k.group < 3 ? 0 : 2, run = world.pulse < 0 ? -9 : world.lit >= 0 ? (hot ? world.pulse : -9) : L.single ? world.pulse / 3 : world.pulse - part, back = part === 0 && world.lit < 0 && !L.single;
        a.set((k.ax * k.a.box.w) / 2, 0, -0.006).applyMatrix4(m.fromArray(k.a.m));
        b.set((k.bx * k.b.box.w) / 2, 0, -0.006).applyMatrix4(m.fromArray(k.b.m));
        a.z += 0.012; b.z += 0.012;
        across.set(a.y - b.y, b.x - a.x, 0).normalize().multiplyScalar(half);
        const bow = 0.13 * a.distanceTo(b);
        for (let i = 0; i < BENDS; i++) for (const [j, s] of CORNERS) {
          const t = (i + j) / BENDS, heat = Math.exp(-(((back ? 1 - t : t) - run) ** 2) * 38), wide = 1 + 1.3 * heat;
          pos.setXYZ(v, a.x + (b.x - a.x) * t + s * across.x * wide, a.y + (b.y - a.y) * t + s * across.y * wide, a.z + (b.z - a.z) * t + bow * 4 * t * (1 - t));
          shade.copy(tone).lerp(glow, heat); col.setXYZ(v, shade.r, shade.g, shade.b); v++;
        }
      }
      kit.web.visible = v > 0;
      kit.strips.setDrawRange(0, v);
      pos.needsUpdate = col.needsUpdate = v > 0;
    };

    const draw = () => {
      m.fromArray(cameraWorld(world.L, S.pose, world.tilt));
      m.decompose(camera.position, camera.quaternion, camera.scale);
      camera.matrix.copy(m); camera.matrixWorldNeedsUpdate = true;

      const n = kit.sheets.length, turned = S.turn.reduce((x, t) => x + t, 0);
      const flat = S.photo < 0.002;
      for (const p of kit.prints) {
        setPicture(p.mat, world.pick(p.page));
      }
      kit.sheets.forEach((s, i) => {
        const t = S.turn[i];
        s.shared.uTurn.value = t;
        // The open pages lie exactly at z = 0, where the HTML is; the rest sit a hair lower.
        s.mesh.position.z = -s.sink - STEP * (t < 1 ? Math.max(0, i - turned) : Math.max(0, turned - i - 1));
        s.mesh.visible = i > turned - 2.001 && i < turned + 1.999;
      });
      if (kit.base) { kit.base.position.z = SHEET - STEP * Math.max(0, n - turned); kit.base.visible = turned > n - 2; }
      const share = [Math.max(0, turned - 1) / (n - 1), Math.max(0, n - 1 - turned) / (n - 1) + (kit.base ? 0.12 : 0)];
      kit.stacks.forEach(({ block, board, fanned }, i) => {
        const t = Math.max(0.001, share[i] * THICK);
        block.visible = share[i] > 0.01; block.scale.z = t; block.position.z = -t / 2 - 3 * STEP - 0.004;
        fanned.visible = share[i] > 0.01; fanned.scale.x = (i ? 1 : -1) * Math.min(0.07, 0.02 + share[i] * 0.08);
        board.visible = i ? turned <= n - 1 || !!kit.base : turned >= 1;
      });

      // Gatefold.
      const g = world.gate.stop, arriving = S.turn[g - 1], leaving = S.turn[g], open = S.pop[g], swing = open * open * (3 - 2 * open);
      kit.flaps.forEach((f, i) => {
        // Until the page has landed, and again once it leaves, the shut flaps are part of the page's picture.
        f.mesh.visible = arriving === 1 && (i || L.single ? leaving === 0 : leaving < 1);
        if (!f.mesh.visible) return;
        f.shared.uTurn.value = swing;
        setPicture(f.shut, world.gate.page + '#'); setPicture(f.inside, 'G=');
      });

      const risen = Math.max(0, (open - 0.62) / 0.38);
      kit.raiseRibbons(risen * risen * (3 - 2 * risen));
      if (kit.things) kit.things.position.x = 5 * Math.min(1, swing * 1.6); // out of the way of the flaps

      if (kit.dial) {
        const v = S.pop[kit.dial.stop], on = world.live.has(kit.dial.page);
        kit.rings.forEach((r, i) => { r.visible = on && v > 0.02; const p = Math.min(1, Math.max(0, (v - i * 0.1) / 0.5)), q = p * p * (3 - 2 * p); if (i < 5) { r.position.z = 0.01 + q * 0.11 * (i + 1); r.rotation.z = -1.1 * (1 - q); r.scale.setScalar(Math.max(0.001, q)); } });
      }

      const pitch = (S.pose.pitch * Math.PI) / 180;
      const landed = S.turn[0] === 1 || (L.single && S.turn[0] > 0.02);
      kit.photo.visible = !flat && landed;
      kit.photo.rotation.x = S.photo * (pitch * 0.6 + 0.42);
      kit.tabs.forEach((t, i) => { t.visible = world.live.has(world.tabs.page); t.rotation.x = S.tabs[i] * 0.297; });

      let count = 0;
      for (const { mesh, p } of kit.steps) {
        const { z, dy } = p.step!, w = p.box.w - 0.006, h = p.box.h - 0.006;
        mesh.visible = world.live.has(p.page) && z > 0.006;
        if (mesh.visible) { mesh.matrix.set(w, 0, 0, p.box.x + p.box.w / 2, 0, h, dy, p.box.y + p.box.h / 2 + dy / 2, 0, 0, z - 0.004, z / 2, 0, 0, 0, 1); mesh.matrixWorldNeedsUpdate = true; }
      }
      for (const p of world.pops) if (!p.step && world.live.has(p.page) && p.el.style.visibility !== 'hidden') {
        m.fromArray(p.m); scaled.makeScale(p.box.w * p.sx - 0.01, p.box.h * p.sy - 0.01, 1);
        kit.twins.setMatrixAt(count++, m.multiply(scaled));
      }
      kit.twins.count = count; kit.twins.visible = count > 0; kit.twins.instanceMatrix.needsUpdate = count > 0;
      drawStrips();

      const now = performance.now();
      if (now - last < 100) { frames++; spent += now - last; }
      last = now;
      if (!lowered && frames >= 45) { if (spent / frames > 24) { lowered = true; gl.setPixelRatio(1); } frames = spent = 0; }

      advance(now, true);
    };
    canvas.rebuild = () => { setSize(world.L.vw, world.L.vh); setVersion(world.version); };
    canvas.attach = (key) => { kit.forget(key); const t = kit.textureOf(key); if (t) gl.initTexture(t.map); };
    let alive = true;
    if (!first.current) { canvas.render = draw; draw(); }
    else (async () => {
      // Get everything ready before the first frame, one small step at a time, so the first turn never stutters.
      for (const f of kit.flaps) f.mesh.visible = true;
      for (const o of kit.group.children) { await pause(); if (!alive) return; gl.compile(o, camera, scene); }
      // A busy browser may never report its shaders as finished; the first draw completes them anyway.
      gl.getContext().flush();
      await Promise.race([gl.compileAsync(scene, camera), new Promise((done) => setTimeout(done, 900))]);
      const uploads = new Set<THREE.Texture>();
      for (const key of Object.keys(world.pictures)) { const t = kit.textureOf(key); if (t) { uploads.add(t.map); if (t.foil) uploads.add(t.foil); } }
      kit.group.traverse((o) => {
        for (const mat of ([] as THREE.Material[]).concat((o as THREE.Mesh).material ?? [])) {
          const lam = mat as THREE.MeshLambertMaterial, own = (mat as Paper).u;
          for (const t of [lam.map, lam.alphaMap, own?.uPicture?.value]) if (t) uploads.add(t);
        }
      });
      for (const t of uploads) { if (!alive) return; gl.initTexture(t); await pause(); }
      if (!alive) return;
      // Bring objects in one by one: each step sets up its own buffers and shadow pass.
      const parts = kit.group.children.slice();
      parts.forEach((o) => (o.visible = false));
      for (const o of [null, ...parts]) {
        if (!alive) return;
        if (o) o.visible = true;
        advance(performance.now(), true);
        await pause();
      }
      if (!alive) return;
      first.current = false;
      canvas.render = draw;
      draw();
      ready();
    })();
    return () => { alive = false; canvas.render = null; canvas.attach = null; };
  }, [kit, gl, camera, scene, advance, setSize, ready]);

  const reach = Math.max(kit.L.w + 0.6, 4);
  return (
    <>
      <ambientLight intensity={AMBIENT * Math.PI} color="#fff" />
      <directionalLight
        castShadow
        position={LAMP.clone().multiplyScalar(12)}
        intensity={((1 - AMBIENT) / LAMP.z) * Math.PI}
        shadow-mapSize={kit.L.single ? [768, 768] : [1024, 1024]}
        shadow-radius={8}
        shadow-blurSamples={10}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-reach} shadow-camera-right={reach} shadow-camera-top={3.6} shadow-camera-bottom={-3.6} shadow-camera-near={2} shadow-camera-far={20}
      />
      <primitive object={kit.group} />
    </>
  );
}

const SHEET = 0.004; // half a page's thickness
const BENDS = 9, CORNERS = [[0, 1], [0, -1], [1, 1], [1, 1], [0, -1], [1, -1]] as const; // pieces in one paper strip
