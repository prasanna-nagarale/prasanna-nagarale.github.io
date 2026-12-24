import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { cameraWorld } from '../scripts/camera';
import { STRIP } from '../scripts/pops';
import { S, canvas, pause, world, type Face } from '../scripts/world';
import { curlDepth, paperMaterial, type Paper } from './paper';
import { endpaper } from './textures';

const PAPER = '#F2E8D8', OXBLOOD = '#6B1A24', THICK = 0.13, STEP = 0.004;

// Ambient + lamp add up to exactly 1 on a flat page, so canvas paper matches CSS paper.
const LAMP = new THREE.Vector3(-0.46, 0.2, 0.865).normalize();
const AMBIENT = 0.56;

export interface Common { grain: THREE.Texture; desk: THREE.Texture; edges: THREE.Texture }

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
    const stacks = [-1, 1].map((s) => {
      const block = cast(new THREE.Mesh(stackGeo, [side, dark, side, side, dark, dark])), board = cast(new THREE.Mesh(boardGeo, dark));
      block.position.x = s * (L.w / 2 - 0.01); board.position.set((s * L.w) / 2, 0, -THICK - 0.014);
      return { block, board };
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
    const pt = keep(new THREE.Texture(world.photo.img)); pt.colorSpace = THREE.SRGBColorSpace; pt.anisotropy = max; pt.needsUpdate = true;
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
    const left = L.single ? 0 : -L.w;
    const hole = new THREE.Vector4((pb.x - left) / L.w, (pb.y + L.h / 2) / L.h, pb.w / L.w, pb.h / L.h);
    for (const p of prints) if (p.page === world.photo.page) p.mat.u.uHoleMap.value = pa;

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

    // Paper strips between the parts of the network.
    const strips = new THREE.BufferGeometry();
    const vertices = Math.max(1, world.links.length) * 6;
    const at = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3), tint = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3), up = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3);
    for (let i = 0; i < vertices; i++) up.setXYZ(i, 0, 0, 1);
    strips.setAttribute('position', at); strips.setAttribute('color', tint); strips.setAttribute('normal', up);
    const web = cast(new THREE.Mesh(keep(strips), keep(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))));
    web.frustumCulled = false;

    const deskMesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(34, 34)), keep(new THREE.MeshLambertMaterial({ map: common.desk })));
    deskMesh.position.z = -THICK - 0.03; deskMesh.receiveShadow = true; group.add(deskMesh);

    return { L, group, prints, textureOf, forget, sheets, base, stacks, flaps, photo, hole, tabs, twins, strips, web, dispose: () => trash.forEach((t) => t.dispose()) };
  }, [version, common, gl]);

  useEffect(() => () => kit.dispose(), [kit]);

  useLayoutEffect(() => {
    const { L } = kit;
    camera.matrixAutoUpdate = false;
    const m = new THREE.Matrix4(), scaled = new THREE.Matrix4(), a = new THREE.Vector3(), b = new THREE.Vector3(), across = new THREE.Vector3();
    const plain = new THREE.Color('#BFA98A'), trunk = new THREE.Color('#8E6F55'), lit = new THREE.Color('#B35218'), dim = new THREE.Color('#DDCDB5');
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
        const hot = k.group === world.lit && k.group >= 0, tone = hot ? lit : world.lit >= 0 ? dim : k.group < 0 ? trunk : plain, half = (STRIP / 2) * (hot ? 1.9 : 1);
        a.set((k.ax * k.a.box.w) / 2, 0, -0.006).applyMatrix4(m.fromArray(k.a.m));
        b.set((k.bx * k.b.box.w) / 2, 0, -0.006).applyMatrix4(m.fromArray(k.b.m));
        a.z += 0.012; b.z += 0.012;
        across.set(a.y - b.y, b.x - a.x, 0).normalize().multiplyScalar(half);
        for (const [p, s] of [[a, 1], [a, -1], [b, 1], [b, 1], [a, -1], [b, -1]] as const) { pos.setXYZ(v, p.x + s * across.x, p.y + s * across.y, p.z); col.setXYZ(v, tone.r, tone.g, tone.b); v++; }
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
        if (p.page === world.photo.page) flat ? p.mat.u.uHole.value.set(0, 0, 0, 0) : p.mat.u.uHole.value.copy(kit.hole);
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
      kit.stacks.forEach(({ block, board }, i) => {
        const t = Math.max(0.001, share[i] * THICK);
        block.visible = share[i] > 0.01; block.scale.z = t; block.position.z = -t / 2 - 3 * STEP - 0.004;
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

      const pitch = (S.pose.pitch * Math.PI) / 180;
      const landed = S.turn[0] === 1 || (L.single && S.turn[0] > 0.02);
      kit.photo.visible = !flat && landed;
      kit.photo.rotation.x = S.photo * (pitch * 0.6 + 0.42);
      kit.tabs.forEach((t, i) => { t.visible = world.live.has(world.tabs.page); t.rotation.x = S.tabs[i] * 0.297; });

      let count = 0;
      for (const p of world.pops) if (world.live.has(p.page) && p.el.style.visibility !== 'hidden') {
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
      await gl.compileAsync(scene, camera);
      const uploads = new Set<THREE.Texture>();
      for (const key of Object.keys(world.pictures)) { const t = kit.textureOf(key); if (t) { uploads.add(t.map); if (t.foil) uploads.add(t.foil); } }
      kit.group.traverse((o) => {
        for (const mat of ([] as THREE.Material[]).concat((o as THREE.Mesh).material ?? [])) {
          const lam = mat as THREE.MeshLambertMaterial, own = (mat as Paper).u;
          for (const t of [lam.map, lam.alphaMap, own?.uPicture.value, own?.uHoleMap.value]) if (t) uploads.add(t);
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
