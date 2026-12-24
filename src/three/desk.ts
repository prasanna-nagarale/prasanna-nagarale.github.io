// Things lying on the desk: a cup of coffee and a pair of glasses. They sit to the right of the magazine.
import * as THREE from 'three';

/** `z` is the height of the desk. Everything made here goes through `keep`, so it is freed with the magazine. */
export function deskThings(keep: <T extends { dispose(): void }>(x: T) => T, x: number, z: number) {
  const group = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, to: THREE.Object3D) => { const m = new THREE.Mesh(keep(geo), mat); m.castShadow = m.receiveShadow = true; to.add(m); return m; };
  const phong = (color: string, shininess: number, specular: string, side: THREE.Side = THREE.FrontSide) => keep(new THREE.MeshPhongMaterial({ color, shininess, specular, side }));
  const turned = (points: [number, number][]) => { const g = new THREE.LatheGeometry(points.map(([r, h]) => new THREE.Vector2(r, h)), 56); g.rotateX(Math.PI / 2); return g; };

  const glaze = phong('#EADCC6', 60, '#554c40', THREE.DoubleSide), cup = new THREE.Group();
  add(turned([[0, 0.03], [0.3, 0.03], [0.34, 0.05], [0.62, 0.1], [0.68, 0.15], [0.66, 0.16], [0.6, 0.125], [0.32, 0.075], [0, 0.07]]), glaze, cup);
  add(turned([[0, 0.08], [0.22, 0.08], [0.34, 0.2], [0.415, 0.42], [0.43, 0.56], [0.41, 0.57], [0.39, 0.42], [0.32, 0.22], [0, 0.14]]), glaze, cup);
  const handle = add(new THREE.TorusGeometry(0.15, 0.036, 10, 28, Math.PI * 1.2), glaze, cup);
  handle.rotation.set(Math.PI / 2, 0, 0); handle.position.set(0.4, 0, 0.34); handle.rotation.z = -Math.PI * 0.6;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const c = cv.getContext('2d')!, g = c.createRadialGradient(118, 112, 8, 128, 128, 128);
  g.addColorStop(0, '#6B3A1C'); g.addColorStop(0.5, '#4A2412'); g.addColorStop(0.84, '#371808'); g.addColorStop(0.93, '#8A5226'); g.addColorStop(1, '#5A2E14');
  c.fillStyle = g; c.fillRect(0, 0, 256, 256);
  const top = keep(new THREE.CanvasTexture(cv)); top.colorSpace = THREE.SRGBColorSpace;
  const coffee = add(new THREE.CircleGeometry(0.398, 48), keep(new THREE.MeshPhongMaterial({ map: top, shininess: 90, specular: '#6b5a48' })), cup);
  coffee.position.z = 0.47; coffee.castShadow = false;
  cup.position.set(x + 1.02, 1.5, z); cup.rotation.z = 0.5; cup.scale.setScalar(1.12);

  const wire = phong('#B98A4A', 120, '#ffe6b4'), glasses = new THREE.Group();
  const pane = keep(new THREE.MeshPhongMaterial({ color: '#cdb79a', transparent: true, opacity: 0.16, shininess: 140, specular: '#ffffff' }));
  const rod = (a: [number, number, number], b: [number, number, number], r: number) => {
    const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), m = add(new THREE.CylinderGeometry(r, r, p.distanceTo(q), 8), wire, glasses);
    m.position.copy(p).lerp(q, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.sub(p).normalize());
  };
  for (const s of [-1, 1]) {
    const lens = add(new THREE.TorusGeometry(0.33, 0.024, 10, 48), wire, glasses);
    lens.position.set(s * 0.42, 0, 0.12); lens.scale.set(1.06, 0.92, 1);
  }
  rod([-0.1, 0.07, 0.13], [0.1, 0.07, 0.13], 0.02);
  rod([-0.78, 0.06, 0.12], [0.55, -0.12, 0.03], 0.02); rod([0.78, 0.06, 0.12], [-0.5, 0.14, 0.05], 0.02);
  for (const s of [-1, 1]) { // the lenses catch a little light
    const glass = new THREE.Mesh(keep(new THREE.CircleGeometry(0.325, 40)), pane); glass.position.set(s * 0.42, 0, 0.115); glass.scale.set(1.06, 0.92, 1); glasses.add(glass);
  }
  glasses.position.set(x + 1.0, -1.55, z); glasses.rotation.z = -0.62;
  group.add(cup, glasses);
  return group;
}
