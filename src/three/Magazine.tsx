import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { cameraWorld } from '../scripts/camera';
import { S, canvas, pause, world } from '../scripts/world';
import { curlDepth, paperMaterial, type Paper } from './paper';
import { endpaper } from './textures';

const PAPER = '#F2E8D8', OXBLOOD = '#6B1A24', THICK = 0.13;

// Ambient + lamp add up to exactly 1 on a flat page, so canvas paper matches CSS paper.
const LAMP = new THREE.Vector3(-0.46, 0.2, 0.865).normalize();
const AMBIENT = 0.56;

function texture(cv: HTMLCanvasElement | null | undefined, max: number, srgb = true) {
  if (!cv) return null;
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = max;
  return t;
}

export interface Common { grain: THREE.Texture; desk: THREE.Texture; edges: THREE.Texture }

export function Magazine({ common, ready }: { common: Common; ready: () => void }) {
  const { gl, camera, scene, advance, setSize } = useThree();
  const first = useRef(true);
  const [version, setVersion] = useState(world.version);

  const kit = useMemo(() => {
    const { L } = world, max = Math.min(8, gl.capabilities.getMaxAnisotropy());
    const size: [number, number] = [L.w, L.h];
    const group = new THREE.Group();
    const prints: { mat: Paper; page: string }[] = [];
    const trash: { dispose(): void }[] = [];
    const keep = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);
    const cast = (m: THREE.Mesh) => ((m.castShadow = m.receiveShadow = true), group.add(m), m);

    const face = (page: string, extra: Partial<Parameters<typeof paperMaterial>[0]>) => {
      const p = world.pictures[page];
      const art = texture(p.art, max), foil = texture(p.foil, max, false);
      if (art) keep(art); if (foil) keep(foil);
      const mat = keep(paperMaterial({ size, color: page === 'cover' ? OXBLOOD : PAPER, picture: art, foil, grain: common.grain, ...extra }));
      prints.push({ mat, page });
      return mat;
    };

    // The block of pages that stays put, with the back cover under it.
    const side = keep(new THREE.MeshLambertMaterial({ map: common.edges }));
    const dark = keep(new THREE.MeshLambertMaterial({ color: OXBLOOD }));
    const block = cast(new THREE.Mesh(keep(new THREE.BoxGeometry(L.w - 0.02, L.h - 0.03, THICK)), [side, dark, side, side, dark, dark]));
    block.position.set(L.w / 2 - 0.01, 0, -THICK / 2 - 0.004);
    const top = new THREE.Mesh(keep(new THREE.PlaneGeometry(L.w, L.h)), face(world.base, { spine: 'left' }));
    top.position.set(L.w / 2, 0, 0); top.receiveShadow = true; top.castShadow = true; group.add(top);
    const board = cast(new THREE.Mesh(keep(new THREE.BoxGeometry(L.w + 0.03, L.h + 0.02, 0.02)), dark));
    board.position.set(L.w / 2, 0, -THICK - 0.012);

    // Moving sheets.
    const n = world.sheets.length;
    const sheets = world.sheets.map((s, i) => {
      const shared = { uTurn: { value: 0 } }, isCover = i === 0, t = isCover ? 0.018 : 0.008, bend = isCover ? 0.17 : 0.27;
      const geo = keep(new THREE.BoxGeometry(L.w, L.h, t, 56, 18, 1)); geo.translate(L.w / 2, 0, 0);
      const front = face(s.front, { curl: bend, shared, spine: 'left' });
      let back: Paper;
      if (s.back) back = face(s.back, { curl: bend, shared, spine: 'right' });
      else { const e = keep(endpaper(L.w, L.h)); back = keep(paperMaterial({ size, color: OXBLOOD, picture: e, grain: common.grain, curl: bend, shared, spine: 'right' })); }
      const edge = keep(paperMaterial({ size, color: isCover ? '#8d5a55' : '#d9ccb8', grain: common.grain, curl: bend, shared }));
      const mesh = cast(new THREE.Mesh(geo, [edge, edge, edge, edge, front, back]));
      mesh.customDepthMaterial = keep(curlDepth(front));
      mesh.frustumCulled = false;
      return { mesh, shared, right: 0.011 + 0.004 * (n - i), left: 0.002 + 0.004 * i, front };
    });

    // Photo: a die-cut card on a paper hinge.
    const pb = world.photo.box;
    const pt = keep(new THREE.Texture(world.photo.img)); pt.colorSpace = THREE.SRGBColorSpace; pt.anisotropy = max; pt.needsUpdate = true;
    const cut = document.createElement('canvas'); cut.width = 512; cut.height = Math.round((512 * pb.h) / pb.w);
    const cc = cut.getContext('2d')!; cc.fillRect(0, 0, 512, cut.height); cc.filter = 'brightness(0) invert(1)'; cc.drawImage(world.photo.img, 0, 0, 512, cut.height);
    const pa = keep(new THREE.CanvasTexture(cut));
    const pg = keep(new THREE.PlaneGeometry(pb.w, pb.h)); pg.translate(0, pb.h / 2, 0);
    const photo = new THREE.Group();
    photo.position.set(pb.x + pb.w / 2, pb.y, 0.008);
    const card = new THREE.Mesh(pg, keep(new THREE.MeshLambertMaterial({ map: pt, alphaTest: 0.04, transparent: true, side: THREE.DoubleSide })));
    card.castShadow = true; card.receiveShadow = false;
    const back = new THREE.Mesh(pg, keep(new THREE.MeshBasicMaterial({ color: '#B9A587', alphaMap: pa, alphaTest: 0.04, transparent: true, side: THREE.DoubleSide })));
    back.position.set(0.006, 0, -0.012); back.renderOrder = 1; card.renderOrder = 2;
    photo.add(back, card); group.add(photo);
    const hinge = cast(new THREE.Mesh(keep(new THREE.PlaneGeometry(pb.w * 0.8, 0.13)), keep(new THREE.MeshLambertMaterial({ color: '#E6D6BE' }))));
    hinge.position.set(pb.x + pb.w / 2, pb.y - 0.065, 0.006);

    // Stat tabs.
    const sheet = keep(new THREE.MeshLambertMaterial({ color: '#FAF3E7' }));
    const tabs = world.tabs.boxes.map((b) => {
      const g = new THREE.Group(); g.position.set(b.x + b.w / 2, b.y, 0.008);
      const geo = keep(new THREE.BoxGeometry(b.w, b.h, 0.014)); geo.translate(0, b.h / 2, 0);
      const m = new THREE.Mesh(geo, sheet); m.castShadow = m.receiveShadow = true; g.add(m); group.add(g);
      return g;
    });

    // Pop-ups leave their place on the page picture.
    for (const p of prints) if (p.page === world.photo.page) {
      const left = L.single ? 0 : -L.w;
      p.mat.u.uHoleMap.value = pa;
      p.mat.userData.hole = new THREE.Vector4((pb.x - left) / L.w, (pb.y + L.h / 2) / L.h, pb.w / L.w, pb.h / L.h);
    }

    const deskMesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(34, 34)), keep(new THREE.MeshLambertMaterial({ map: common.desk })));
    deskMesh.position.z = -THICK - 0.03; deskMesh.receiveShadow = true; group.add(deskMesh);

    return { L, group, prints, sheets, photo, hinge, tabs, dispose: () => trash.forEach((t) => t.dispose()) };
  }, [version, common, gl]);

  useEffect(() => () => kit.dispose(), [kit]);

  useLayoutEffect(() => {
    const { L } = kit;
    camera.matrixAutoUpdate = false;
    const m = new THREE.Matrix4();
    // Drop resolution once if this machine can't keep up.
    let frames = 0, spent = 0, last = 0, lowered = false;

    const draw = () => {
      m.fromArray(cameraWorld(world.L, S.pose, world.tilt));
      m.decompose(camera.position, camera.quaternion, camera.scale);
      camera.matrix.copy(m); camera.matrixWorldNeedsUpdate = true;

      const flat = S.photo < 0.002;
      for (const p of kit.prints) {
        p.mat.u.uPrint.value = world.live.has(p.page) ? 0 : 1;
        if (p.mat.userData.hole) p.mat.u.uHole.value.copy(flat ? ZERO : p.mat.userData.hole);
      }
      kit.sheets.forEach((s, i) => {
        const t = S.turn[i];
        s.shared.uTurn.value = t;
        s.mesh.position.z = THREE.MathUtils.lerp(s.right, s.left, t) - (t === 1 ? 0.004 : 0);
        s.mesh.visible = i === 0 || !L.single || t < 1;
      });
      const pitch = (S.pose.pitch * Math.PI) / 180;
      const landed = S.turn[0] === 1 || (L.single && S.turn[0] > 0.02);
      kit.photo.visible = kit.hinge.visible = !flat && landed;
      kit.photo.rotation.x = S.photo * (pitch + 0.42);
      kit.tabs.forEach((g, i) => {
        g.visible = world.live.has(world.tabs.page);
        g.rotation.x = S.tabs[i] * 0.297;
      });

      const now = performance.now();
      if (now - last < 100) { frames++; spent += now - last; }
      last = now;
      if (!lowered && frames >= 45) { if (spent / frames > 24) { lowered = true; gl.setPixelRatio(1); } frames = spent = 0; }

      advance(now, true);
    };
    canvas.rebuild = () => { setSize(world.L.vw, world.L.vh); setVersion(world.version); };
    let alive = true;
    if (!first.current) canvas.render = draw;
    else (async () => {
      // Get everything ready before the first frame, one small step at a time, so the first turn never stutters.
      kit.photo.visible = kit.hinge.visible = true;
      for (const o of kit.group.children) { await pause(); if (!alive) return; gl.compile(o, camera, scene); }
      await gl.compileAsync(scene, camera);
      const uploads = new Set<THREE.Texture>();
      kit.group.traverse((o) => {
        for (const mat of ([] as THREE.Material[]).concat((o as THREE.Mesh).material ?? [])) {
          const lam = mat as THREE.MeshLambertMaterial, own = (mat as Paper).u;
          for (const t of [lam.map, lam.alphaMap, own?.uPicture.value, own?.uFoil.value, own?.uHoleMap.value]) if (t) uploads.add(t);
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
    return () => { alive = false; canvas.render = null; };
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

const ZERO = new THREE.Vector4(0, 0, 0, 0);
