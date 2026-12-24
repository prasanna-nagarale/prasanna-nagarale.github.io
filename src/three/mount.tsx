import { Component, type ReactNode } from 'react';
import { createRoot, extend } from '@react-three/fiber';
import { AmbientLight, DirectionalLight } from 'three';
import { FOV } from '../scripts/camera';
import { pause, world } from '../scripts/world';
import { Magazine } from './Magazine';
import * as tex from './textures';

// Only what the scene uses, so the rest of three.js stays out of the download.
extend({ AmbientLight, DirectionalLight });

class Guard extends Component<{ fail: () => void; children: ReactNode }> {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  componentDidCatch() { this.props.fail(); }
  render() { return this.state.broken ? null : this.props.children; }
}

/** Draws the magazine. Calls `fail` if WebGL is missing, crashes or is taken away. Works in small steps so the page stays responsive. */
export async function mount(host: HTMLElement, ready: () => void, fail: () => void) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance', alpha: false });
  if (!context) return fail();
  canvas.addEventListener('webglcontextlost', fail);
  host.append(canvas);

  const { L } = world;
  const kit = { grain: tex.grain(), edges: tex.edges(), fan: tex.fan() };
  await pause();
  const desk = await tex.desk(L.single ? 768 : 1280);
  const root = createRoot(canvas);
  await root.configure({
    gl: { canvas, context, antialias: true },
    flat: true, shadows: 'variance', frameloop: 'never',
    dpr: Math.min(devicePixelRatio, L.single ? 1.5 : 1.6),
    size: { width: L.vw, height: L.vh, top: 0, left: 0 },
    camera: { fov: FOV, near: 0.5, far: 80 },
  });
  await pause();
  root.render(<Guard fail={fail}><Magazine common={{ ...kit, desk }} ready={ready} /></Guard>);
}
