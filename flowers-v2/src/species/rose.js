// 03 — Rosa × hybrida. 26 velvet petals laid down on a 137.5° golden-angle spiral,
// unfurling from the outside in; prickled stem, pinnate serrated leaves, reflexed sepals.
import * as THREE from 'three';
import { bladeGeometry, fillBlade, tubeGeometry, latheGeometry, frameMatrix, curve } from '../engine/geometry.js';
import { remap, smooth, lerp, easeInOutSine, GOLDEN } from '../engine/util.js';
import { STEM_SHADE } from './lily.js';

const PETAL_SHADE = /* glsl */ `
  float v = vUv.y;
  float sx = vUv.x * 2.0 - 1.0; float as = abs(sx);
  float n = fbm(vPhys * vec2(9.0, 5.0));
  vec3 c = mix(uDeep, uRed, smoothstep(0.0, 0.55, v) * (0.7 + 0.3 * n));
  c = mix(c, uBright, smoothstep(0.45, 0.95, v) * 0.35 * uK);
  c = mix(c, uClaw, (1.0 - smoothstep(0.0, 0.12, v)) * 0.7);
  // darker, slightly crisped margins
  c = mix(c, uDeep * 0.7, smoothstep(0.86, 1.0, max(as, v * 0.97)) * 0.45);
  float veins = 1.0 - smoothstep(0.0, 0.2, abs(fract(sx * (4.0 + 6.0 * v) + 0.5) - 0.5) * 2.0);
  c *= 1.0 - veins * 0.07;
  s.albedo = c;
  s.sss = uRed * 0.55;
  s.spec = 0.05; s.shin = 14.0;
  s.sheen = 0.55; s.sheenCol = uSheen;              // velvet: brightens at grazing angles
  s.ao = mix(0.15, 1.0, pow(uK, 0.8)) * mix(0.45, 1.0, smoothstep(0.0, 0.6, v));
  s.albedo *= mix(0.55, 1.0, pow(uK, 0.6));
`;

const ROSE_LEAF_SHADE = /* glsl */ `
  float sx = vUv.x * 2.0 - 1.0; float as = abs(sx); float v = vUv.y;
  float mid = 1.0 - smoothstep(0.0, 0.05, as);
  float side = 1.0 - smoothstep(0.0, 0.07, abs(fract(v * 7.0 - as * 1.4) - 0.5) * 2.0);
  vec3 c = mix(uDark, uMid, 0.3 + 0.45 * fbm(vPhys * 40.0));
  c = mix(c, uLight, mid * 0.5 + side * 0.18 * (1.0 - as));
  c = mix(c, uRim, smoothstep(0.82, 1.0, as) * 0.35);
  if (s.back) c = mix(c, uLight, 0.25);
  s.albedo = c; s.spec = s.back ? 0.05 : 0.7; s.shin = 70.0; s.sss = vec3(0.15, 0.35, 0.06) * 0.6;
  s.sheen = 0.08; s.sheenCol = uLight;
`;

const PRICKLE_SHADE = /* glsl */ `
  vec3 c = mix(uBase, uTipC, smoothstep(0.1, 0.9, vUv.y));
  s.albedo = c; s.spec = 0.6; s.shin = 50.0; s.sss = c * 0.3;
`;

const BUD_SHADE = /* glsl */ `
  float v = vUv.y;
  float rib = 0.5 + 0.5 * cos(vUv.x * 6.2832 * 5.0);
  float sep = smoothstep(0.55, 0.45, v + 0.25 * (rib - 0.5));
  vec3 c = mix(uRed, uGreen, sep);
  c = mix(c, uDeep, smoothstep(0.7, 1.0, v) * 0.4);
  s.albedo = c; s.spec = 0.3; s.shin = 30.0; s.sss = c * 0.35; s.sheen = 0.35; s.sheenCol = mix(uRed, vec3(1.0), 0.3);
`;

const COL = {
  stem: { uDark: '#16391a', uLight: '#5d8f3d' },
  leaf: { uDark: '#0e2f14', uMid: '#24552a', uLight: '#6f9e4f', uRim: '#6e2a22' },
  petal: { uDeep: '#2a0207', uRed: '#860a1e', uBright: '#c2182f', uClaw: '#d9b98a', uSheen: '#ff5a6c' },
  prickle: { uBase: '#5a6b2c', uTipC: '#7a2a1c' },
  bud: { uRed: '#a8132a', uDeep: '#4a0610', uGreen: '#2c5a24' },
};

const N = 26;

function petalShape(k, open, seed) {
  const o = easeInOutSine(open);
  const L = 0.3 + 0.4 * Math.pow(k, 0.7);
  const W = 0.2 + 0.26 * Math.pow(k, 0.7);
  const th0 = 0.1 + 1.05 * Math.pow(k, 1.6);
  const bend = 0.15 + 0.55 * k;
  const reflex = -0.25 * Math.pow(1 - k, 3) + 1.0 * Math.pow(k, 1.5);
  const cupK = 2.5 * (1 - k) + 0.75;
  return {
    length: L, width: W,
    widthFn: (v) => {
      if (v < 0.65) return 0.38 + 0.62 * Math.sin((Math.PI / 2) * (v / 0.65));
      const q = (v - 0.65) / 0.35;
      return 0.28 + 0.72 * Math.pow(Math.max(0, 1 - Math.pow(q, 2.6)), 0.42);
    },
    theta: (v) => {
      const closed = 0.05 + 0.12 * k + 0.06 * v - 0.25 * v * v * (1 - k * 0.5);
      const openA = th0 + bend * v + reflex * smooth(remap(v, 0.5, 1));
      return lerp(closed, openA, o);
    },
    cross: (t, v) => {
      const closed = 2.6 * t;
      const roll = -(1.25 * Math.pow(k, 1.6)) * smooth(remap(t, 0.5, 1)) * smooth(remap(v, 0.4, 0.95));
      return lerp(closed, cupK * t * (1 - 0.35 * v * k) + roll, o);
    },
    offset: (s, v) => 0.01 * Math.sin(v * 11 + seed * 20) * s * s * k,
    twist: (v) => (seed - 0.5) * 0.3 * v * k,
  };
}

export default {
  id: 'rose',
  name: 'Rosa × hybrida',
  common: 'garden rose',
  family: 'rosaceae',
  accent: '#ff4d6a',
  seed: 37,
  duration: 15,
  stages: [
    [0, 'prickled stem & pinnate leaves'],
    [4.2, 'spiral phyllotaxis · 137.5° blueprint'],
    [8.4, 'velvet epidermis · anthocyanin'],
    [11.6, 'unfurling the outer whorl'],
    [13.6, 'complete botanical specimen'],
  ],
  camera: { target: [0, 2.0, 0], dist: 8.8, elev: 12, az: 0 },
  look: { bloom: 0.45, bloomRadius: 0.5, threshold: 1.1 },
  motes: { center: [0, 2.2, 0], box: [2.0, 2.3, 2.0], color: '#ffd9df', count: 180 },
  plate: { radius: 0.95, color: '#ff8a9a' },

  build(kit) {
    const { root, rng } = kit;

    /* ---------------- stem ---------------- */
    const top = new THREE.Vector3(0.06, 3.25, 0.12);
    const axis = new THREE.Vector3(0.12, 1, 0.3).normalize();
    const stem = curve([[0, 0, 0], [0.05, 0.9, 0.02], [-0.04, 1.8, 0.0], [0.02, 2.6, 0.05], top.clone().addScaledVector(axis, -0.15), top]);
    const sMat = (wire, surf) => ({ wireColor: '#7dff8a', grid: [6, 28], edge: '#c6ff9e', uniforms: COL.stem, shade: STEM_SHADE, sss: 0.3, wire, surf });
    const eS = kit.element({ name: 'stem', geometry: tubeGeometry(stem, (v) => 0.042 * (1 - 0.3 * v), { segs: 80, radial: 12 }), ...sMat([0.3, 3.2], [5.4, 7.4]) });
    kit.seek(eS, 160, { spread: 1.6 });

    // prickles
    const prGeo = latheGeometry((v) => [0.02 * Math.pow(1 - v, 1.3), v * 0.07], { nu: 8, nv: 5 });
    const prInst = [];
    for (let i = 0; i < 16; i++) {
      const t = 0.06 + 0.82 * (i / 15) + (rng() - 0.5) * 0.03;
      const p = stem(t), T = stem.tangent(t);
      const a = i * 2.3 + rng();
      const D = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      D.addScaledVector(T, -D.dot(T)).normalize();
      const up = D.clone().addScaledVector(T, -0.45).normalize();
      prInst.push({ matrix: frameMatrix(p.clone().addScaledVector(D, 0.035), up, T, 0.8 + rng() * 0.5), grow: [t * 0.85, 0.15] });
    }
    kit.element({
      name: 'prickles', geometry: prGeo, instances: prInst, wireColor: '#ffb08a', grid: [4, 3], edge: '#ffc7a8',
      uniforms: COL.prickle, shade: PRICKLE_SHADE, wire: [0.3, 3.2], surf: [5.8, 7.6], sparks: 0.5,
    });

    /* ---------------- pinnate leaves ---------------- */
    const leafletGeo = bladeGeometry(10, 18);
    fillBlade(leafletGeo, {
      length: 1, width: 0.36,
      widthFn: (v) => {
        const base = Math.pow(Math.sin(Math.PI * Math.pow(v, 0.75)), 0.75);
        const saw = 1 - 0.09 * ((v * 13) % 1) * smooth(remap(v, 0.15, 0.4));
        return base * saw;
      },
      theta: (v) => 0.12 + 0.35 * v * v,
      cross: (t, v) => 0.32 * (1 - 0.4 * v),
    });
    kit.track(leafletGeo);
    const leaves = [{ t: 0.28, a: 0.4 }, { t: 0.47, a: 2.7 }, { t: 0.64, a: 5.1 }, { t: 0.78, a: 1.2 }];
    leaves.forEach((Lf, li) => {
      const p = stem(Lf.t);
      const D = new THREE.Vector3(Math.cos(Lf.a), 0, Math.sin(Lf.a));
      const len = 0.62 - li * 0.06;
      const rach = curve([p, p.clone().addScaledVector(D, len * 0.4).add(new THREE.Vector3(0, len * 0.35, 0)), p.clone().addScaledVector(D, len).add(new THREE.Vector3(0, len * 0.38, 0))]);
      const t0 = 0.8 + (p.y / 3.3) * 2.4;
      kit.element({ name: 'rachis', geometry: tubeGeometry(rach, (v) => 0.011 * (1 - 0.5 * v), { segs: 20, radial: 6 }), ...sMat([t0, t0 + 0.6], [6.2 + li * 0.15, 6.9 + li * 0.15]), grid: [3, 8] });
      const spots = [[0.42, 1, 0.75], [0.42, -1, 0.75], [0.72, 1, 0.9], [0.72, -1, 0.9], [1.0, 0, 1.15]];
      spots.forEach(([tt, side, sc], j) => {
        const q = rach(tt), T = rach.tangent(tt);
        const lat = new THREE.Vector3().crossVectors(T, new THREE.Vector3(0, 1, 0)).normalize();
        const dir = side === 0 ? T.clone() : lat.clone().multiplyScalar(side).addScaledVector(T, 0.55).normalize();
        const out = new THREE.Vector3(0, -1, 0).addScaledVector(dir, 0.2);
        const m = frameMatrix(q, dir, out, 0.33 * sc * (1 - li * 0.05));
        const w0 = t0 + 0.35 + j * 0.06;
        const e = kit.element({
          name: 'leaflet', geometry: leafletGeo, shareGeometry: true, matrix: m,
          wireColor: '#5cf08a', grid: [4, 8], edge: '#c6ff9e', uniforms: COL.leaf, shade: ROSE_LEAF_SHADE, sss: 0.4,
          wire: [w0, w0 + 0.8], surf: [6.4 + li * 0.15 + j * 0.05, 7.3 + li * 0.15 + j * 0.05], sparks: 0.4,
        });
        if (j === 4) kit.seek(e, 10, { spread: 0.8 });
      });
    });

    /* ---------------- bloom ---------------- */
    const bloom = new THREE.Group();
    bloom.matrixAutoUpdate = false;
    const bM = frameMatrix(top, axis, new THREE.Vector3(1, 0, 0), 1.0);
    bloom.matrix.copy(bM);
    root.add(bloom);

    const hip = latheGeometry((v) => [0.07 * Math.sin(Math.PI * (0.15 + 0.7 * v)) + 0.035, -0.13 + 0.14 * v], { nu: 18, nv: 8 });
    kit.element({ name: 'hip', parent: bloom, geometry: hip, wireColor: '#9dff9a', grid: [9, 4], uniforms: COL.stem, shade: STEM_SHADE, wire: [3.4, 4.0], surf: [7.4, 8.0] });

    // sepals
    const sepGeo = bladeGeometry(8, 14);
    fillBlade(sepGeo, {
      length: 0.36, width: 0.045,
      widthFn: (v) => Math.pow(Math.sin(Math.PI * Math.pow(v, 0.5)), 0.8) * (1 - 0.6 * v),
      theta: (v) => 1.45 + 0.9 * v, cross: (t) => 0.5 * t, twist: (v) => 0.4 * v,
    });
    kit.track(sepGeo);
    for (let k = 0; k < 5; k++) {
      const m = new THREE.Matrix4().makeRotationY((k / 5) * Math.PI * 2 + 0.3).multiply(new THREE.Matrix4().makeTranslation(0.05, -0.04, 0));
      kit.element({
        name: 'sepal', parent: bloom, geometry: sepGeo, shareGeometry: true, matrix: m,
        wireColor: '#7dff8a', grid: [3, 7], uniforms: COL.leaf, shade: ROSE_LEAF_SHADE, wire: [3.6 + k * 0.08, 4.4 + k * 0.08], surf: [7.6 + k * 0.06, 8.3 + k * 0.06], sparks: 0.4,
      });
    }

    const petals = [];
    for (let i = 0; i < N; i++) {
      const k = i / (N - 1);
      const geo = bladeGeometry(14, 20);
      kit.track(geo);
      const seed = rng();
      const phi = i * GOLDEN;
      const r0 = 0.025 + 0.06 * k, y0 = 0.02 - 0.07 * k;
      const m = new THREE.Matrix4().makeRotationY(phi).multiply(new THREE.Matrix4().makeTranslation(r0, y0, 0));
      const tw = 4.2 + i * 0.1;
      const ts = 8.4 + i * 0.09;
      kit.element({
        name: 'petal', parent: bloom, geometry: geo, shareGeometry: true, matrix: m,
        wireColor: '#ff5a74', grid: [7, 9], edge: '#ff8a9a', uniforms: { ...COL.petal, uK: k },
        shade: PETAL_SHADE, sss: 0.55, wire: [tw, tw + 1.3], surf: [ts, ts + 1.4], glow: 0.5, fill: 0, sparks: 0.9, sparkColor: '#ff8a9a',
      });
      petals.push({ geo, k, seed, open: -1 });
    }

    /* ---------------- side bud ---------------- */
    const budBase = new THREE.Vector3(0.62, 2.85, -0.25), budAxis = new THREE.Vector3(0.45, 1, -0.2).normalize();
    const p0 = stem(0.66);
    const bStem = curve([p0, p0.clone().lerp(budBase, 0.5).add(new THREE.Vector3(0.05, 0.05, 0)), budBase.clone().addScaledVector(budAxis, -0.1), budBase]);
    kit.element({ name: 'budstem', geometry: tubeGeometry(bStem, (v) => 0.022 * (1 - 0.2 * v), { segs: 30, radial: 8 }), ...sMat([2.6, 3.6], [6.8, 7.8]) });
    const bg = new THREE.Group();
    bg.matrixAutoUpdate = false;
    const bgM = frameMatrix(budBase, budAxis, new THREE.Vector3(1, 0, 0));
    bg.matrix.copy(bgM);
    root.add(bg);
    const budGeo = latheGeometry((v, a) => {
      const r = 0.1 * Math.pow(Math.sin(Math.PI * Math.pow(v, 0.6)), 0.9) * (1 - 0.07 * (0.5 - 0.5 * Math.cos(5 * a)));
      return [r + 0.015 * (1 - v) * (1 - v), v * 0.34];
    }, { nu: 30, nv: 16 });
    kit.element({ name: 'bud', parent: bg, geometry: budGeo, wireColor: '#ff6f86', grid: [10, 7], edge: '#ff9aab', uniforms: COL.bud, shade: BUD_SHADE, wire: [4.6, 5.8], surf: [9.0, 10.2], sparks: 0.7 });

    const _e = new THREE.Euler(), _q = new THREE.Matrix4();
    return {
      update(t, life) {
        const g = 0.7 * smooth(remap(t, 4.0, 8.6)) + 0.3 * smooth(remap(t, 11.6, 13.8));
        for (const p of petals) {
          // outer petals lead, inner ones lag behind
          const lead = (1 - p.k) * 0.35;
          const o = smooth(remap(g, lead, lead + 0.65));
          if (Math.abs(o - p.open) > 1e-4) {
            fillBlade(p.geo, petalShape(p.k, o, p.seed));
            p.open = o;
          }
        }
        const a = 0.03 * smooth(remap(t, 12, 15));
        _e.set(Math.sin(life * 0.55) * a, Math.sin(life * 0.3) * a * 0.5, Math.cos(life * 0.45) * a);
        bloom.matrix.copy(bM).multiply(_q.makeRotationFromEuler(_e));
        bloom.matrixWorldNeedsUpdate = true;
        _e.set(Math.sin(life * 0.7 + 2) * a, 0, Math.cos(life * 0.6 + 1) * a);
        bg.matrix.copy(bgM).multiply(_q.makeRotationFromEuler(_e));
        bg.matrixWorldNeedsUpdate = true;
      },
    };
  },
};
