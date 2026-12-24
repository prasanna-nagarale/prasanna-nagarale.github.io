// Paper material: page curl, print, grain, spine shading, pop-up cut-outs and foil.
import * as THREE from 'three';

const curl = /* glsl */ `
uniform float uTurn; uniform float uBend; uniform vec2 uSize;
// The sheet is a strip hinged at the spine whose far edge leads. x is distance from the spine, z the paper's thickness.
vec3 curlPoint(vec3 p, out vec3 n) {
  float v = p.y / uSize.y + .5;
  float t = clamp(uTurn + .11 * (.5 - v) * sin(3.14159 * uTurn), 0., 1.);
  float a0 = 3.14159 * smoothstep(0., 1., clamp((t - uBend) / (1. - uBend), 0., 1.));
  float a1 = 3.14159 * smoothstep(0., 1., clamp(t / (1. - uBend), 0., 1.));
  float k = (a1 - a0) / uSize.x, a = a0 + k * p.x;
  vec2 q = abs(k) < 1e-4 ? p.x * vec2(cos(a0), sin(a0)) : vec2(sin(a) - sin(a0), cos(a0) - cos(a)) / k;
  n = vec3(-sin(a), 0., cos(a));
  return vec3(q.x, p.y, q.y) + n * p.z;
}`;

export interface PaperOptions {
  size: [number, number];
  color: string;
  picture?: THREE.Texture | null;
  foil?: THREE.Texture | null;
  grain: THREE.Texture;
  curl?: number;              // bend; omit for a flat page
  spine?: 'left' | 'right' | 'none';
  shared?: { uTurn: { value: number } };
}

export type Paper = THREE.MeshLambertMaterial & { u: Record<string, THREE.IUniform> };

export function paperMaterial(o: PaperOptions): Paper {
  const m = new THREE.MeshLambertMaterial({ color: '#fff' }) as Paper;
  m.u = {
    uTurn: o.shared?.uTurn ?? { value: 0 },
    uBend: { value: o.curl ?? 0 },
    uSize: { value: new THREE.Vector2(...o.size) },
    uPaper: { value: new THREE.Color(o.color) },
    uPrint: { value: o.picture ? 1 : 0 },
    uPicture: { value: o.picture ?? null },
    uFoil: { value: o.foil ?? null },
    uFoilOn: { value: o.foil ? 1 : 0 },
    uGrain: { value: o.grain },
    uSpine: { value: o.spine === 'left' ? 1 : o.spine === 'right' ? -1 : 0 },
    uWin: { value: new THREE.Vector2(0, 1) }, // part of the picture this side shows: start, width
    uHoleMap: { value: null },
    uHole: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
  const bent = o.curl !== undefined;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, m.u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vP; varying vec3 vN;' + (bent ? curl : ''))
      .replace('#include <beginnormal_vertex>', bent
        ? 'vec3 cn; vec3 cp = curlPoint(position, cn);\nvec3 objectNormal = abs(normal.z) > .5 ? cn * sign(normal.z) : normal;'
        : '#include <beginnormal_vertex>')
      .replace('#include <begin_vertex>', (bent ? 'vec3 transformed = cp;' : '#include <begin_vertex>') + '\nvP = uv; vN = objectNormal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vP; varying vec3 vN;
        uniform vec3 uPaper; uniform float uPrint; uniform sampler2D uPicture; uniform sampler2D uFoil; uniform float uFoilOn; uniform sampler2D uGrain; uniform float uSpine; uniform vec4 uHole; uniform sampler2D uHoleMap; uniform vec2 uSize; uniform vec2 uWin;
        vec3 foilRamp(float x) {
          vec3 a = vec3(.254, .102, .013), b = vec3(.694, .397, .076), c = vec3(1., .871, .539);
          float w = .5 + .5 * sin(x);
          return w < .6 ? mix(a, b, w / .6) : mix(b, c, (w - .6) / .4);
        }`)
      .replace('#include <map_fragment>', `
        vec3 base = uPaper;
        vec2 hp = (vP - uHole.xy) / max(uHole.zw, vec2(1e-5));
        float inHole = uHole.z > 0. ? step(0., hp.x) * step(hp.x, 1.) * step(0., hp.y) * step(hp.y, 1.) * step(.01, texture2D(uHoleMap, hp).g) : 0.;
        base = mix(base, texture2D(uPicture, vec2(uWin.x + vP.x * uWin.y, vP.y)).rgb, uPrint * (1. - inHole));
        float fibre = texture2D(uGrain, vP * uSize * .42).r - .5;
        base *= 1. + fibre * .11;
        float s = uSpine > 0. ? vP.x : 1. - vP.x;
        base *= 1. - abs(uSpine) * (.34 * exp(-s * uSize.x * 11.) + .07 * exp(-s * uSize.x * 2.2));
        diffuseColor.rgb *= base;`)
      .replace('#include <opaque_fragment>', `
        float f = uFoilOn * uPrint * texture2D(uFoil, vP).r;
        if (f > .01) outgoingLight = mix(outgoingLight, foilRamp(vP.x * 5.2 + vN.x * 7. + vN.z * 2.5 + fibre * .5) * (.75 + .5 * abs(vN.z)), f);
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'paper' + (bent ? 'curl' : 'flat');
  return m;
}

/** Shadow pass for a curling sheet: same bend, depth only. */
export function curlDepth(m: Paper) {
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  d.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, m.u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + curl).replace('#include <begin_vertex>', 'vec3 cn; vec3 transformed = curlPoint(position, cn);');
  };
  return d;
}
