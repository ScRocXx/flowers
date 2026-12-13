// 02 — Nelumbo nucifera. Rises out of black water: petioles, a raised leaf and floating pads,
// three whorls of cupped petals, then the seed-pod receptacle and its ring of stamens.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { bladeGeometry, fillBlade, tubeGeometry, latheGeometry, polarGeometry, frameMatrix, curve } from '../engine/geometry.js';
import { remap, smooth, lerp, easeInOutSine, TAU } from '../engine/util.js';
import { shared, wireMaterial } from '../engine/materials.js';

const STALK_SHADE = /* glsl */ `
  float n = fbm(vPhys * vec2(30.0, 4.0));
  float dots = spots(vPhys * vec2(60.0, 22.0), 0.25, 0.2, 0.35);
  vec3 c = mix(uDark, uLight, 0.25 + 0.35 * n);
  c = mix(c, uDark * 0.6, dots * 0.6);
  s.albedo = c; s.spec = 0.25; s.shin = 22.0; s.sss = uLight * 0.2; s.sheen = 0.25; s.sheenCol = uLight;
`;

const PAD_SHADE = /* glsl */ `
  float a = vUv.x, r = vUv.y;
  float veins = 1.0 - smoothstep(0.0, 0.07 + 0.05 * (1.0 - r), abs(fract(a * uVeins) - 0.5) * 2.0 * (0.3 + r));
  float sub = 1.0 - smoothstep(0.0, 0.05, abs(fract(a * uVeins * 2.0 + 0.5) - 0.5) * 2.0 * (0.4 + r));
  float n = fbm(vPhys * 6.0);
  vec3 c = mix(uDark, uMid, 0.35 + 0.45 * n);
  c = mix(c, uLight, veins * 0.38 * smoothstep(0.08, 0.25, r) + sub * 0.12 * smoothstep(0.4, 0.8, r));
  c = mix(c, uLight * 1.1, (1.0 - smoothstep(0.0, 0.1, r)) * 0.6);
  c = mix(c, uEdgeC, smoothstep(0.9, 1.0, r) * 0.45);
  if (s.back) c = mix(c, vec3(0.32, 0.28, 0.2), 0.45);
  s.albedo = c; s.spec = 0.2; s.shin = 18.0; s.sss = vec3(0.1, 0.3, 0.08) * 0.5;
  s.sheen = s.back ? 0.05 : 0.55; s.sheenCol = vec3(0.55, 0.75, 0.7);   // waxy glaucous bloom
`;

const PETAL_SHADE = /* glsl */ `
  float v = vUv.y;
  float sx = vUv.x * 2.0 - 1.0; float as = abs(sx);
  float pink = smoothstep(0.22 - 0.15 * uWhorl, 1.0, v + 0.18 * as * as + 0.08 * (fbm(vPhys * 7.0) - 0.5));
  vec3 c = mix(uBase, uWhite, smoothstep(0.0, 0.3, v));
  c = mix(c, uPink, pink);
  c = mix(c, uDeep, smoothstep(0.78, 1.0, v + 0.1 * as) * (0.55 + 0.25 * uWhorl));
  // parallel veins converging on the base
  float veins = 1.0 - smoothstep(0.0, 0.16, abs(fract(sx * (5.0 + 7.0 * v) + 0.5) - 0.5) * 2.0);
  c = mix(c, uDeep, veins * (0.06 + 0.18 * pink));
  s.albedo = c;
  s.sss = mix(vec3(1.0, 0.9, 0.85), uPink, pink) * 0.7;
  s.spec = 0.18; s.shin = 30.0; s.sheen = 0.14; s.sheenCol = vec3(1.0, 0.9, 0.95);
  s.ao = mix(0.6, 1.0, smoothstep(0.0, 0.35, v));
`;

const POD_SHADE = /* glsl */ `
  vec3 c;
  if (vUv.y > 0.7) {
    // top face: pistil pits arranged in rings
    vec2 p = vLocal.xz;
    float d = 9.0;
    for (int i = 0; i < 19; i++) {
      float fi = float(i);
      vec2 h = i == 0 ? vec2(0.0) : (i < 7 ? vec2(cos(fi * 1.0472), sin(fi * 1.0472)) * 0.07 : vec2(cos(fi * 0.5236 + 0.26), sin(fi * 0.5236 + 0.26)) * 0.142);
      d = min(d, length(p - h));
    }
    float pit = 1.0 - smoothstep(0.016, 0.022, d);
    float rim = smoothstep(0.016, 0.022, d) * (1.0 - smoothstep(0.022, 0.034, d));
    c = mix(uTop, uPit, pit);
    c = mix(c, uTop * 1.25, rim * 0.6);
    c *= 0.85 + 0.15 * fbm(vPhys * 60.0);
    if (pit > 0.5) s.N = normalize(mix(s.N, vec3(0.0, 1.0, 0.0), 0.3));
  } else {
    c = mix(uSide, uTop, smoothstep(0.2, 0.7, vUv.y));
  }
  s.albedo = c; s.spec = 0.25; s.shin = 30.0; s.sss = c * 0.25; s.sheen = 0.15; s.sheenCol = vec3(1.0);
`;

const STAMEN_SHADE = /* glsl */ `
  vec3 c = mix(uBase, uGold, smoothstep(0.15, 0.6, vUv.y));
  c = mix(c, uTipC, smoothstep(0.86, 0.96, vUv.y));
  s.albedo = c; s.spec = 0.3; s.shin = 24.0; s.sss = uGold * 0.4; s.sheen = 0.3; s.sheenCol = uGold;
`;

const BUD_SHADE = /* glsl */ `
  float v = vUv.y;
  float rib = 0.5 + 0.5 * cos(vUv.x * 6.2832 * 5.0);
  vec3 c = mix(uWhite, uPink, smoothstep(0.15, 0.9, v + 0.06 * rib));
  c = mix(c, uDeep, smoothstep(0.75, 1.0, v) * 0.6);
  c = mix(c, uGreen, (1.0 - smoothstep(0.0, 0.18, v)) * 0.6);
  c *= 0.86 + 0.14 * rib;
  s.albedo = c; s.spec = 0.25; s.shin = 30.0; s.sss = c * 0.6; s.sheen = 0.2; s.sheenCol = vec3(1.0);
`;

const COL = {
  stalk: { uDark: '#1f4a1c', uLight: '#7ea347' },
  pad: { uDark: '#0f3b22', uMid: '#2b6b3a', uLight: '#7fb06a', uEdgeC: '#9a9b4a', uVeins: 22 },
  petal: { uBase: '#f4e6c8', uWhite: '#fff6f6', uPink: '#f283b0', uDeep: '#c92c6c' },
  pod: { uTop: '#c9cf4f', uSide: '#9cb44a', uPit: '#3a5216' },
  stamen: { uBase: '#f3e9b0', uGold: '#f2b632', uTipC: '#fff4e0' },
  bud: { uWhite: '#fbe9ea', uPink: '#ee7aa8', uDeep: '#c42e6a', uGreen: '#7a9c45' },
};

function petalShape(len, wid, whorl, open, seed) {
  const o = easeInOutSine(open);
  const th0 = [1.18, 0.86, 0.6][whorl], curl = [0.55, 0.62, 0.7][whorl];
  return {
    length: len, width: wid,
    widthFn: (v) => {
      if (v < 0.62) return 0.3 + 0.7 * Math.sin((Math.PI / 2) * (v / 0.62));
      const k = (v - 0.62) / 0.38;
      return Math.pow(Math.max(0, 1 - Math.pow(k, 2.1)), 0.55) * (1 - 0.06 * k);
    },
    theta: (v) => lerp(0.08 + 0.05 * v - 0.32 * v * v, th0 - curl * Math.pow(v, 1.7) * (1 - 0.3 * whorl * 0), o),
    cross: (t, v) => lerp(1.75 * t, (1.0 + 0.6 * (1 - v)) * t * (whorl === 2 ? 1.25 : 1.05), o),
    offset: (s, v) => 0.012 * Math.sin(v * 9 + seed * 9) * s * s,
    twist: (v) => (seed - 0.5) * 0.18 * v,
  };
}

export default {
  id: 'lotus',
  name: 'Nelumbo nucifera',
  common: 'sacred lotus',
  family: 'nelumbonaceae',
  accent: '#ff9cc4',
  seed: 23,
  duration: 16.5,
  stages: [
    [0, 'rhizome nodes & rising petioles'],
    [3.0, 'peltate leaf venation'],
    [6.0, 'tepal whorls · 6 + 7 + 6 blueprint'],
    [9.6, 'anthocyanin gradient'],
    [12.2, 'receptacle & stamen ring'],
    [15.0, 'complete botanical specimen'],
  ],
  camera: { target: [0, 1.3, 0], dist: 9.4, elev: 21, az: -10 },
  look: { bloom: 0.5, bloomRadius: 0.5, threshold: 1.1 },
  motes: { center: [0, 1.8, 0], box: [2.8, 1.9, 2.8], color: '#ffe6f0', count: 220 },
  plate: false,

  build(kit) {
    const { root, rng } = kit;

    /* ---------------- water: reflective, revealed by a polar grid ---------------- */
    const waterShader = {
      name: 'LotusWater',
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uTime: shared.uTime, uReveal: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vP;
        void main(){ vUv = textureMatrix * vec4(position, 1.0); vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse; uniform float uTime, uReveal; varying vec4 vUv; varying vec3 vP;
        void main(){
          float r = length(vP.xy);
          if (r > uReveal * 7.0) discard;
          vec2 rp = vP.xy;
          float w = sin(r * 9.0 - uTime * 1.3) * 0.5 + sin(rp.x * 3.1 + uTime * 0.7) * 0.3 + sin(rp.y * 4.3 - uTime * 0.5) * 0.3;
          vec4 uv = vUv; uv.xy += vec2(w * 0.006, w * 0.01) * uv.w;
          vec3 refl = texture2DProj(tDiffuse, uv).rgb;
          float fade = smoothstep(6.5, 1.5, r);
          vec3 c = (refl * 0.42 + vec3(0.004, 0.008, 0.012)) * fade;
          c += vec3(0.6, 0.9, 1.0) * exp(-abs(r - uReveal * 7.0) * 8.0) * 0.25 * (1.0 - smoothstep(0.8, 1.0, uReveal));
          gl_FragColor = vec4(c, 1.0);
        }`,
    };
    const water = new Reflector(new THREE.CircleGeometry(7, 96), {
      textureWidth: Math.round(innerWidth * 0.6), textureHeight: Math.round(innerHeight * 0.6), clipBias: 0.003, shader: waterShader, multisample: 0,
    });
    water.material.uniforms.uTime = shared.uTime;
    water.rotation.x = -Math.PI / 2;
    root.add(water);
    kit.track(water.geometry); kit.track(water.material); kit.track(water.getRenderTarget());

    const gridGeo = polarGeometry((u, v) => { const a = u * TAU, r = 0.2 + v * 3.6; return [Math.cos(a) * r, 0.004, Math.sin(a) * r]; }, { nu: 72, nv: 8, grow: (u, v) => v });
    const gridMat = wireMaterial({ color: '#7fd8ff', grid: [36, 8], glow: 0.35, fill: 0, nodes: 0.8, frontK: 10 });
    const grid = new THREE.Mesh(gridGeo, gridMat);
    root.add(grid);
    kit.track(gridGeo); kit.track(gridMat);
    kit.onUpdate((t) => {
      gridMat.uniforms.uFront.value = -0.05 + 1.2 * easeInOutSine(remap(t, 0.0, 1.8));
      gridMat.uniforms.uAlpha.value = 1 - 0.96 * smooth(remap(t, 4, 8));
      water.material.uniforms.uReveal.value = easeInOutSine(remap(t, 0.3, 2.6));
    });

    /* ---------------- stalks ---------------- */
    const stalkEl = (path, r, wire, surf, name) => {
      const e = kit.element({
        name, geometry: tubeGeometry(path, (v) => r * (1 - 0.25 * v), { segs: 70, radial: 10, grow: (v) => v }),
        wireColor: '#8cff9c', grid: [5, 24], edge: '#d6ffb0', uniforms: COL.stalk, shade: STALK_SHADE, sss: 0.3, wire, surf,
      });
      kit.seek(e, 70, { spread: 1.6 });
      return e;
    };
    const flowerBase = new THREE.Vector3(0.0, 2.45, 0.05);
    const flowerAxis = new THREE.Vector3(0.06, 1, 0.16).normalize();
    stalkEl(curve([[0.1, -0.3, -0.1], [0.08, 0.6, -0.06], [-0.04, 1.4, 0.0], [-0.02, 2.0, 0.0], flowerBase.clone().addScaledVector(flowerAxis, -0.12), flowerBase]), 0.042, [0.3, 2.9], [5.0, 6.8], 'peduncle');
    const budBase = new THREE.Vector3(0.95, 1.85, -0.55), budAxis = new THREE.Vector3(0.22, 1, -0.1).normalize();
    stalkEl(curve([[0.55, -0.3, -0.4], [0.7, 0.6, -0.5], [0.85, 1.3, -0.55], budBase.clone().addScaledVector(budAxis, -0.1), budBase]), 0.03, [0.7, 2.9], [5.3, 7.0], 'budstalk');
    const leafC = new THREE.Vector3(-1.15, 1.3, -0.35);
    stalkEl(curve([[-0.5, -0.3, -0.2], [-0.8, 0.5, -0.3], [-1.05, 1.0, -0.35], leafC.clone().add(new THREE.Vector3(0, -0.02, 0))]), 0.034, [0.5, 2.7], [5.2, 6.8], 'petiole');

    /* ---------------- pads ---------------- */
    const pad = (center, R, { raised = false, notch = 0, t0, tilt = [0, 0] }) => {
      const gap = 0.16;
      const geo = polarGeometry((u, v) => {
        const a = notch + gap / 2 + u * (TAU - gap);
        const r = R * v;
        const wave = 0.035 * Math.sin(a * 7 + R * 3) * Math.pow(v, 3) * R + 0.02 * Math.sin(a * 13) * Math.pow(v, 4) * R;
        const y = raised ? 0.22 * R * v * v - 0.05 * R * Math.pow(v, 6) + wave : 0.06 * R * Math.pow(v, 8) + wave * 0.3;
        return [Math.cos(a) * r, y, Math.sin(a) * r];
      }, { nu: 72, nv: 16, grow: (u, v) => v });
      const m = frameMatrix(center, new THREE.Vector3(tilt[0], 1, tilt[1]).normalize(), new THREE.Vector3(1, 0, 0));
      const e = kit.element({
        name: 'pad', geometry: geo, matrix: m, wireColor: '#6effc0', grid: [24, 6], edge: '#c8ffd8',
        uniforms: COL.pad, shade: PAD_SHADE, sss: 0.35, wire: [t0, t0 + 2.0], surf: [t0 + 2.0, t0 + 3.8], sparks: 1.0,
      });
      kit.seek(e, 40, { spread: 1.2, color: '#9effd0' });
      return e;
    };
    pad(leafC, 0.9, { raised: true, notch: 0.4, t0: 3.0, tilt: [0.12, 0.08] });
    pad(new THREE.Vector3(1.5, 0.012, 0.75), 0.75, { notch: 2.6, t0: 3.3 });
    pad(new THREE.Vector3(-0.85, 0.012, 1.25), 0.52, { notch: 5.1, t0: 3.6 });
    pad(new THREE.Vector3(0.55, 0.012, -1.6), 0.6, { notch: 1.2, t0: 3.9 });

    /* ---------------- flower ---------------- */
    const fg = new THREE.Group();
    fg.matrixAutoUpdate = false;
    const fM = frameMatrix(flowerBase, flowerAxis, new THREE.Vector3(1, 0, 0), 1.0);
    fg.matrix.copy(fM);
    root.add(fg);
    const whorls = [
      { n: 6, len: 0.9, wid: 0.3, r0: 0.11, y: -0.02, rot: 0 },
      { n: 7, len: 0.86, wid: 0.28, r0: 0.09, y: 0.0, rot: 0.3 },
      { n: 6, len: 0.78, wid: 0.25, r0: 0.07, y: 0.02, rot: 0.55 },
    ];
    const petalSets = [];
    whorls.forEach((w, wi) => {
      const seeds = Array.from({ length: w.n }, () => rng());
      const geo = bladeGeometry(18, 28);
      kit.track(geo);
      const set = { geo, w, wi, open: -1, fill: (o) => fillBlade(geo, petalShape(w.len, w.wid, wi, o, seeds[0])) };
      set.fill(0);
      petalSets.push(set);
      for (let k = 0; k < w.n; k++) {
        const phi = (k / w.n) * TAU + w.rot + (rng() - 0.5) * 0.12;
        const sc = 0.93 + rng() * 0.12;
        const m = new THREE.Matrix4().makeRotationY(phi).multiply(new THREE.Matrix4().makeTranslation(w.r0, w.y, 0)).multiply(new THREE.Matrix4().makeScale(sc, sc, sc));
        const tw = 6.0 + wi * 0.55 + k * 0.07;
        const ts = 9.6 + wi * 0.55 + k * 0.06;
        kit.element({
          name: 'petal', parent: fg, geometry: geo, shareGeometry: true, matrix: m,
          wireColor: '#ffb0d0', grid: [9, 13], edge: '#ffe0ec', uniforms: { ...COL.petal, uWhorl: wi / 2 },
          shade: PETAL_SHADE, sss: 0.85, wire: [tw, tw + 1.6], surf: [ts, ts + 1.6], sparks: 1.1, glow: 0.65, sparkColor: '#ffc4dc',
        });
      }
    });

    // receptacle (seed pod)
    const pod = latheGeometry((v) => {
      if (v < 0.7) { const k = v / 0.7; return [0.07 + 0.15 * Math.pow(k, 0.8), 0.02 + 0.2 * k]; }
      const k = (v - 0.7) / 0.3; return [0.22 * (1 - k) * (1 - 0.04 * k), 0.22 + 0.012 * Math.sin(Math.PI * k)];
    }, { nu: 40, nv: 16 });
    kit.element({
      name: 'pod', parent: fg, geometry: pod, wireColor: '#e8ff8c', grid: [16, 8], edge: '#f6ffb8',
      uniforms: COL.pod, shade: POD_SHADE, sss: 0.3, wire: [12.1, 13.0], surf: [12.8, 13.8], sparks: 1.2,
    });
    // stamen ring
    const stPath = (t, out) => out.set(0.05 + 0.2 * Math.pow(t, 1.2), 0.04 + 0.28 * t - 0.05 * t * t, 0);
    const stGeo = tubeGeometry(stPath, (v) => (v > 0.88 ? 0.009 : 0.0045), { segs: 18, radial: 5 });
    const inst = [];
    for (let i = 0; i < 90; i++) {
      const phi = i * 2.39996 + rng() * 0.1;
      const sc = 0.85 + rng() * 0.3;
      const ring = 0.95 + 0.25 * rng();
      const m = new THREE.Matrix4().makeRotationY(phi).multiply(new THREE.Matrix4().makeScale(sc * ring, sc, sc));
      inst.push({ matrix: m, grow: [(i / 90) * 0.55, 0.45] });
    }
    kit.element({
      name: 'stamens', geometry: stGeo, parent: fg, instances: inst, wireColor: '#ffd77a', grid: [2, 6], edge: '#fff0b8',
      uniforms: COL.stamen, shade: STAMEN_SHADE, sss: 0.5, wire: [12.4, 13.6], surf: [13.0, 14.3], sparks: 2, sparkColor: '#ffd27a',
    });

    /* ---------------- bud ---------------- */
    const bg = new THREE.Group();
    bg.matrixAutoUpdate = false;
    const bM = frameMatrix(budBase, budAxis, new THREE.Vector3(1, 0, 0));
    bg.matrix.copy(bM);
    root.add(bg);
    const budGeo = latheGeometry((v, a) => {
      const r = 0.2 * Math.pow(Math.sin(Math.PI * Math.pow(v, 0.58)), 0.9) * (1 - 0.05 * (0.5 - 0.5 * Math.cos(5 * a)) * Math.sin(Math.PI * v));
      return [r + 0.025 * (1 - v) * (1 - v), v * 0.62];
    }, { nu: 40, nv: 22 });
    kit.element({
      name: 'bud', parent: bg, geometry: budGeo, wireColor: '#ffb0d0', grid: [10, 9], edge: '#ffe0ec',
      uniforms: COL.bud, shade: BUD_SHADE, sss: 0.7, wire: [6.4, 7.8], surf: [10.2, 11.4], sparks: 0.8,
    });

    const _e = new THREE.Euler(), _q = new THREE.Matrix4();
    return {
      update(t, life) {
        petalSets.forEach((set) => {
          const o = smooth(remap(t, 6.0 + set.wi * 0.4, 9.6 + set.wi * 0.3)) * [1, 0.98, 0.95][set.wi];
          if (Math.abs(o - set.open) > 1e-4) { set.fill(o); set.open = o; }
        });
        const alive = smooth(remap(t, 12, 16));
        const a = 0.025 * alive;
        _e.set(Math.sin(life * 0.5) * a, 0, Math.cos(life * 0.4) * a);
        fg.matrix.copy(fM).multiply(_q.makeRotationFromEuler(_e));
        fg.matrixWorldNeedsUpdate = true;
        _e.set(Math.sin(life * 0.6 + 1) * a, 0, Math.cos(life * 0.5 + 2) * a);
        bg.matrix.copy(bM).multiply(_q.makeRotationFromEuler(_e));
        bg.matrixWorldNeedsUpdate = true;
      },
      dispose() { water.dispose?.(); },
    };
  },
};
