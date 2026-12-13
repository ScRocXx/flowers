// 01 — Lilium 'Stargazer'. The homage: two stems, three open blooms, two buds,
// spotted tepals, rust anthers and a wet trilobed stigma.
import * as THREE from 'three';
import { bladeGeometry, fillBlade, tubeGeometry, latheGeometry, frameMatrix, curve } from '../engine/geometry.js';
import { remap, smooth, lerp, easeInOutSine, TAU } from '../engine/util.js';

export const STEM_SHADE = /* glsl */ `
  float stripe = 0.5 + 0.5 * sin(vUv.x * 6.2832 * 7.0);
  float n = fbm(vPhys * vec2(26.0, 3.0));
  vec3 c = mix(uDark, uLight, 0.22 + 0.22 * stripe + 0.3 * n);
  s.albedo = c; s.spec = 0.32; s.shin = 26.0; s.sss = uLight * 0.25; s.sheen = 0.18; s.sheenCol = uLight * 0.8;
`;

export const LEAF_SHADE = /* glsl */ `
  float sx = vUv.x * 2.0 - 1.0;
  float veins = 1.0 - smoothstep(0.0, 0.09, abs(fract(sx * 4.5 + 0.5) - 0.5));
  float mid = 1.0 - smoothstep(0.0, 0.06, abs(sx));
  vec3 c = mix(uDark, uMid, 0.35 + 0.35 * fbm(vPhys * vec2(10.0, 22.0)));
  c = mix(c, uLight, mid * 0.55 + veins * 0.1);
  c *= 0.75 + 0.25 * smoothstep(0.0, 0.25, vUv.y);
  if (s.back) c = mix(c, uLight, 0.22);
  s.albedo = c; s.spec = s.back ? 0.08 : 0.5; s.shin = 55.0; s.sss = vec3(0.18, 0.42, 0.08) * 0.7;
  s.sheen = 0.1; s.sheenCol = uLight;
`;

const TEPAL_SHADE = /* glsl */ `
  float v = vUv.y;
  float sx = vUv.x * 2.0 - 1.0;
  float as = abs(sx);
  // crimson flare running up the midrib
  float wob = 0.12 * (fbm(vPhys * vec2(14.0, 5.0)) - 0.5);
  float band = exp(-pow(as / (0.34 + 0.32 * v + wob), 2.2));
  band *= smoothstep(0.02, 0.2, v) * (1.0 - smoothstep(0.5 + 0.12 * uSeed, 0.93, v));
  vec3 c = mix(uWhite, uPink, clamp(band * 1.05, 0.0, 1.0));
  c = mix(c, uDeep, pow(band, 3.0) * 0.55 * (1.0 - smoothstep(0.1, 0.7, v)));
  // blush on the tip and margins
  c = mix(c, uTip, smoothstep(0.72, 1.0, v) * 0.35 + smoothstep(0.82, 1.0, as) * 0.12);
  // green-gold nectary throat
  c = mix(c, uThroat, (1.0 - smoothstep(0.0, 0.17, v)) * exp(-pow(as / 0.55, 2.0)) * 0.85);
  // papillae: raised dark spots, densest inside the flare
  float sp = spots(vPhys * 34.0 + uSeed * 13.0, 0.5, 0.18, 0.36);
  float sp2 = spots(vPhys * 58.0 + 3.1, 0.35, 0.15, 0.3);
  float mask = smoothstep(0.08, 0.55, band + 0.25 * (1.0 - smoothstep(0.1, 0.6, v))) * (1.0 - smoothstep(0.62, 0.82, v));
  c = mix(c, uSpot, clamp(sp * mask + sp2 * mask * 0.7, 0.0, 1.0) * 0.92);
  // fine longitudinal grain
  c *= 0.94 + 0.06 * sin(sx * 70.0 + fbm(vPhys * 9.0) * 6.0);
  s.albedo = c;
  s.sss = mix(vec3(1.0, 0.82, 0.88), uPink, band * 0.8) * 0.55;
  s.spec = 0.2; s.shin = 36.0;
  s.sheen = 0.1; s.sheenCol = vec3(1.0, 0.92, 0.95);
  s.ao = mix(0.55, 1.0, smoothstep(0.0, 0.3, v));
`;

const BUD_SHADE = /* glsl */ `
  float v = vUv.y;
  float rib = 0.5 + 0.5 * cos(vUv.x * 6.2832 * 6.0);
  vec3 c = mix(uGreen, uPink, smoothstep(0.38, 0.95, v + 0.08 * rib));
  c = mix(c, uDeep, smoothstep(0.8, 1.0, v) * 0.5);
  c = mix(c, uGreenL, (1.0 - smoothstep(0.0, 0.3, v)) * 0.45);
  c *= 0.82 + 0.18 * rib;
  s.albedo = c; s.spec = 0.45; s.shin = 46.0; s.sss = c * 0.45; s.sheen = 0.2; s.sheenCol = vec3(1.0);
`;

const FILAMENT_SHADE = /* glsl */ `
  vec3 c = mix(uBase, uTipC, smoothstep(0.0, 0.6, vUv.y));
  s.albedo = c; s.spec = 0.3; s.shin = 30.0; s.sss = c * 0.5; s.sheen = 0.2; s.sheenCol = vec3(1.0);
`;

const ANTHER_SHADE = /* glsl */ `
  float n = fbm(vPhys * 120.0);
  vec3 c = mix(uDark, uRust, 0.35 + 0.65 * n);
  float pol = spots(vPhys * 160.0, 0.6, 0.25, 0.45);
  c = mix(c, uPollen, pol * 0.75);
  s.albedo = c; s.spec = 0.08; s.shin = 12.0; s.sss = uRust * 0.2; s.sheen = 0.55; s.sheenCol = uPollen * 0.8;
`;

const STIGMA_SHADE = /* glsl */ `
  vec3 c = mix(uStyle, uWine, smoothstep(0.55, 0.95, vUv.y));
  s.albedo = c; s.spec = 0.9; s.shin = 90.0; s.sss = c * 0.3; s.sheen = 0.2; s.sheenCol = vec3(1.0);
`;

const COL = {
  stem: { uDark: '#0b3514', uLight: '#5aa547' },
  leaf: { uDark: '#0c3513', uMid: '#1f5f25', uLight: '#73b257' },
  tepal: { uWhite: '#fdf5f6', uPink: '#e2457f', uDeep: '#9c0f47', uTip: '#f6bfd2', uThroat: '#a9c65a', uSpot: '#5a0820' },
  bud: { uGreen: '#2f7a2c', uGreenL: '#8cc05a', uPink: '#e0548a', uDeep: '#a01a52' },
};

/* ------------------------------ tepal shape ------------------------------ */
function tepalShape(len, wid, outer, open, seed) {
  const o = easeInOutSine(open);
  return {
    length: len,
    width: wid,
    widthFn: (v) => {
      const w = Math.pow(Math.sin(Math.PI * Math.pow(v, 0.72)), 0.85);
      return (w + 0.1 * Math.pow(1 - v, 3)) / 1.02;
    },
    theta: (v) => {
      const closed = 0.06 + 0.1 * v - 0.36 * v * v;
      const openA = (outer ? 0.62 : 0.55) + 0.72 * v + (outer ? 0.62 : 0.5) * v * v * v;
      return lerp(closed, openA, o);
    },
    cross: (t, v) => {
      const closed = 2.1 * t;
      const cup = (1.05 * (1 - v) + 0.18) * t * 1.5;
      const roll = -0.9 * smooth(remap(t, 0.7, 1)) * smooth(remap(v, 0.35, 0.8)) * (1 - smooth(remap(v, 0.85, 1)));
      return lerp(closed, cup + roll, o);
    },
    offset: (s, v) => {
      const crease = -0.028 * Math.exp(-((s / 0.13) ** 2)) * Math.sin(Math.PI * Math.min(1, v * 1.1));
      const ruffle = 0.02 * Math.sin(v * 24 + s * 2 + seed * 7) * smooth(remap(Math.abs(s), 0.55, 1)) * smooth(remap(v, 0.25, 0.7)) * o;
      return crease + ruffle;
    },
    twist: (v) => (seed - 0.5) * 0.25 * v * o,
  };
}

export default {
  id: 'lily',
  name: 'Lilium orientalis',
  common: 'stargazer lily',
  family: 'liliaceae',
  accent: '#ff8fb8',
  seed: 11,
  duration: 15.5,
  stages: [
    [0, 'vascular stems & lanceolate foliage'],
    [4.0, '3D tepal blueprint · six-fold symmetry'],
    [8.2, 'subsurface pigmentation & papillae'],
    [11.2, 'pubescent anthers & trilobed stigma'],
    [13.8, 'complete botanical specimen'],
  ],
  camera: { target: [0, 2.75, 0], dist: 13.2, elev: 6, az: 8 },
  look: { bloom: 0.45, bloomRadius: 0.45, threshold: 1.12 },
  motes: { center: [0, 3.0, 0], box: [2.3, 3.0, 2.3], color: '#ffe3ee', count: 200 },
  plate: { radius: 1.05, color: '#7dffa0' },

  build(kit) {
    const { root, rng } = kit;
    const parts = { flowers: [] };

    /* ---------------- stems ---------------- */
    const stemA = curve([[0, 0, 0], [0.03, 1.2, 0.03], [-0.03, 2.4, 0.0], [0.0, 3.4, 0.02], [0.03, 4.3, 0.0], [0.02, 5.02, 0.02]]);
    const stemB = curve([[0.14, 0, -0.08], [0.13, 1.3, -0.05], [0.09, 2.6, -0.03], [0.12, 3.5, 0.0], [0.32, 4.0, 0.1], [0.5, 4.2, 0.19]]);
    const stemMat = (wire, surf) => ({ wireColor: '#7dff8a', grid: [6, 30], edge: '#c6ff9e', uniforms: COL.stem, shade: STEM_SHADE, sss: 0.3, wire, surf, glow: 1.1 });
    const eA = kit.element({ name: 'stemA', geometry: tubeGeometry(stemA, (v) => 0.056 * (1 - 0.38 * v), { segs: 90, radial: 12 }), ...stemMat([0.35, 3.5], [5.6, 7.9]) });
    const eB = kit.element({ name: 'stemB', geometry: tubeGeometry(stemB, (v) => 0.046 * (1 - 0.4 * v), { segs: 90, radial: 12 }), ...stemMat([0.6, 3.7], [5.8, 8.1]) });
    kit.seek(eA, 150, { spread: 1.8 });
    kit.seek(eB, 120, { spread: 1.8 });

    /* ---------------- flower placements ---------------- */
    const F = [
      { base: [-0.32, 3.48, 0.46], axis: [-0.32, 0.22, 1.0], from: [stemA, 0.6], t: 4.0, size: 1.2 },  // lower front
      { base: [-0.52, 4.55, 0.25], axis: [-0.58, 0.62, 0.58], from: [stemA, 0.72], t: 4.4, size: 1.25 },  // upper left
      { base: [0.5, 4.2, 0.19], axis: [0.78, 0.36, 0.62], from: null, t: 4.8, size: 1.25 },              // right (end of stem B)
    ];
    const B = [
      { base: [0.02, 5.02, 0.02], axis: [0.04, 1, 0.03], from: null, t: 4.3, len: 0.78, r: 0.15 },
      { base: [0.33, 4.86, -0.06], axis: [0.38, 1, -0.06], from: [stemA, 0.86], t: 4.6, len: 0.52, r: 0.11 },
    ];

    const pedicel = (from, base, axis, t0) => {
      const [c, at] = from;
      const p0 = c(at), b = new THREE.Vector3(...base), ax = new THREE.Vector3(...axis).normalize();
      const pre = b.clone().addScaledVector(ax, -0.14);
      const mid = p0.clone().lerp(pre, 0.5).add(new THREE.Vector3(0, 0.12, 0));
      const path = curve([p0, mid, pre, b]);
      const e = kit.element({ name: 'pedicel', geometry: tubeGeometry(path, (v) => 0.03 * (1 - 0.25 * v), { segs: 30, radial: 10 }), ...stemMat([t0, t0 + 1.0], [7.0, 8.4]) });
      kit.seek(e, 25, { spread: 1.0 });
    };

    /* ---------------- leaves ---------------- */
    const leafGeo = bladeGeometry(10, 26);
    fillBlade(leafGeo, {
      length: 1, width: 0.1,
      widthFn: (v) => Math.pow(Math.sin(Math.PI * Math.pow(v, 0.8)), 0.9),
      theta: (v) => 0.55 + 0.95 * Math.pow(v, 1.6),
      cross: (t, v) => 0.4 * (1 - 0.5 * v) + 0.1 * t,
      twist: (v) => 0.2 * v,
    });
    kit.track(leafGeo);
    const leaves = [];
    const addLeaves = (c, n, y0, y1, phase, key) => {
      for (let i = 0; i < n; i++) {
        const t = lerp(y0, y1, i / (n - 1));
        const p = c(t), T = c.tangent(t);
        const ang = phase + i * 2.4;
        const D = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
        const scale = (0.75 + 0.45 * Math.sin(Math.PI * (0.2 + 0.75 * (i / (n - 1))))) * (key ? 1 : 0.9);
        const m = frameMatrix(p.clone().addScaledVector(D, 0.03), T, D, scale);
        leaves.push({ m, y: p.y, i });
      }
    };
    addLeaves(stemA, 9, 0.06, 0.62, 0.3, true);
    addLeaves(stemB, 6, 0.08, 0.6, 2.1, false);
    leaves.sort((a, b) => a.y - b.y).forEach((L, i) => {
      const t0 = 0.6 + (L.y / 3.3) * 2.8;
      const e = kit.element({
        name: 'leaf', geometry: leafGeo, shareGeometry: true, matrix: L.m,
        wireColor: '#5cf08a', grid: [4, 12], edge: '#c6ff9e', uniforms: COL.leaf, shade: LEAF_SHADE, sss: 0.45,
        wire: [t0, t0 + 1.0], surf: [6.0 + i * 0.1, 7.1 + i * 0.1], glow: 0.9, sparks: 0.5,
      });
      if (i % 2 === 0) kit.seek(e, 14, { spread: 1.0 });
    });

    /* ---------------- blooms ---------------- */
    F.forEach((f, fi) => {
      if (f.from) pedicel(f.from, f.base, f.axis, f.t - 1.0);
      const axis = new THREE.Vector3(...f.axis).normalize();
      const hint = Math.abs(axis.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      const baseM = frameMatrix(new THREE.Vector3(...f.base), axis, hint, f.size);
      const g = new THREE.Group();
      g.matrixAutoUpdate = false;
      g.matrix.copy(baseM);
      root.add(g);
      const flower = { g, baseM, f, open: -1, tepals: [] };
      const seeds = [rng(), rng()];
      const geos = [bladeGeometry(16, 30), bladeGeometry(16, 30)];
      geos.forEach((gg) => kit.track(gg));
      flower.geos = geos;
      flower.shape = (o) => {
        fillBlade(geos[0], tepalShape(1.0, 0.23, false, o, seeds[0]));
        fillBlade(geos[1], tepalShape(0.97, 0.17, true, o, seeds[1]));
      };
      flower.shape(0);
      for (let k = 0; k < 6; k++) {
        const outer = k % 2 === 1;
        const phi = (k / 6) * TAU + fi * 0.4;
        const m = new THREE.Matrix4().makeRotationY(phi).multiply(new THREE.Matrix4().makeTranslation(outer ? 0.04 : 0.03, outer ? -0.01 : 0.01, 0));
        const tw = f.t + k * 0.09;
        const ts = 8.2 + fi * 0.45 + k * 0.1;
        kit.element({
          name: 'tepal', parent: g, geometry: geos[outer ? 1 : 0], shareGeometry: true, matrix: m,
          wireColor: '#ffb3cf', grid: [8, 15], edge: '#ffd6e6', uniforms: { ...COL.tepal, uSeed: rng() },
          shade: TEPAL_SHADE, sss: 0.75, wire: [tw, tw + 1.7], surf: [ts, ts + 1.9], glow: 1.05, sparks: 1.2, sparkColor: '#ffc2da',
        });
      }
      // receptacle
      const rec = latheGeometry((v, a) => [0.07 * Math.sin(Math.PI * 0.5 * (1 - v)) + 0.025, -0.08 + 0.12 * v], { nu: 16, nv: 6 });
      kit.element({ name: 'receptacle', parent: g, geometry: rec, wireColor: '#9dff9a', grid: [8, 3], uniforms: COL.bud, shade: BUD_SHADE, wire: [f.t, f.t + 0.6], surf: [8.0, 8.6] });

      // stamens: six filaments + versatile anthers, pistil with trilobed stigma
      const st0 = 11.0 + fi * 0.25;
      const filPath = (t, out) => out.set(0.3 * Math.pow(t, 1.35), 0.6 * t - 0.04 * t * t, 0);
      const filGeo = tubeGeometry(filPath, () => 0.0085, { segs: 24, radial: 6 });
      const filInst = [], antInst = [];
      for (let k = 0; k < 6; k++) {
        const phi = ((k + 0.5) / 6) * TAU + fi * 0.4 + (rng() - 0.5) * 0.25;
        const R = new THREE.Matrix4().makeRotationY(phi);
        const sc = 0.92 + rng() * 0.16;
        filInst.push({ matrix: R.clone().multiply(new THREE.Matrix4().makeScale(sc, sc, sc)), grow: [k * 0.04, 0.8] });
        const tip = filPath(1, new THREE.Vector3()).multiplyScalar(sc).applyMatrix4(R);
        const tang = new THREE.Vector3(0, 0, 1).applyMatrix4(R).normalize();
        const out = new THREE.Vector3(0.3, 0.55, 0).applyMatrix4(R).normalize();
        antInst.push({ matrix: frameMatrix(tip.addScaledVector(out, 0.012), tang, out), grow: [k * 0.05, 0.75] });
      }
      kit.element({
        name: 'filaments', parent: g, geometry: filGeo, instances: filInst,
        wireColor: '#ffe6a8', grid: [3, 10], edge: '#fff2cc', uniforms: { uBase: '#9fbf6a', uTipC: '#f3f0dc' }, shade: FILAMENT_SHADE,
        wire: [st0, st0 + 1.0], surf: [st0 + 0.6, st0 + 1.6], sparks: 0.6,
      });
      const antGeo = latheGeometry((v, a) => [0.024 * Math.pow(Math.sin(Math.PI * v), 0.6) * (1 + 0.12 * Math.cos(2 * a)), (v - 0.5) * 0.13], { nu: 12, nv: 10 });
      kit.element({
        name: 'anthers', parent: g, geometry: antGeo, instances: antInst,
        wireColor: '#ffb070', grid: [6, 5], edge: '#ffc58a', uniforms: { uDark: '#4d1a08', uRust: '#a3401a', uPollen: '#e8822e' }, shade: ANTHER_SHADE,
        wire: [st0 + 0.5, st0 + 1.3], surf: [st0 + 1.1, st0 + 1.9], sparks: 1.4, sparkColor: '#ffb070',
      });
      const styPath = curve([[0, 0.0, 0], [0.02, 0.35, 0.01], [0.06, 0.74, 0.03]]);
      kit.element({
        name: 'style', parent: g, geometry: tubeGeometry(styPath, (v) => 0.011 + 0.004 * v, { segs: 20, radial: 8 }),
        wireColor: '#d8ffb0', grid: [4, 10], uniforms: { uBase: '#8fb25a', uTipC: '#d9e6b5' }, shade: FILAMENT_SHADE,
        wire: [st0 + 0.2, st0 + 1.1], surf: [st0 + 0.8, st0 + 1.7], sparks: 0.4,
      });
      const stig = latheGeometry((v, a) => [0.034 * Math.pow(Math.sin(Math.PI * Math.min(1, v * 0.95 + 0.05)), 0.7) * (1 + 0.22 * Math.cos(3 * a)) + 0.004, v * 0.05], { nu: 18, nv: 8 });
      const sm = frameMatrix(styPath(1), styPath.tangent(1), new THREE.Vector3(1, 0, 0));
      kit.element({
        name: 'stigma', parent: g, geometry: stig, matrix: sm,
        wireColor: '#ff9ab8', grid: [9, 4], uniforms: { uStyle: '#b9cf86', uWine: '#4a1226' }, shade: STIGMA_SHADE,
        wire: [st0 + 0.9, st0 + 1.5], surf: [st0 + 1.4, st0 + 2.0], sparks: 1,
      });
      parts.flowers.push(flower);
    });

    /* ---------------- buds ---------------- */
    const buds = [];
    B.forEach((b, bi) => {
      if (b.from) pedicel(b.from, b.base, b.axis, b.t - 0.9);
      const axis = new THREE.Vector3(...b.axis).normalize();
      const m = frameMatrix(new THREE.Vector3(...b.base), axis, new THREE.Vector3(1, 0, 0));
      const g = new THREE.Group();
      g.matrixAutoUpdate = false;
      g.matrix.copy(m);
      root.add(g);
      const geo = latheGeometry((v, a) => {
        const r = b.r * Math.pow(Math.sin(Math.PI * Math.pow(v, 0.62)), 0.95) * (1 - 0.06 * (0.5 - 0.5 * Math.cos(6 * a)) * Math.sin(Math.PI * v));
        return [r + 0.02 * (1 - v) * (1 - v), v * b.len];
      }, { nu: 36, nv: 24 });
      kit.element({
        name: 'bud', parent: g, geometry: geo, wireColor: '#c8ffa0', grid: [12, 10], edge: '#ffd0e0',
        uniforms: COL.bud, shade: BUD_SHADE, sss: 0.4, wire: [b.t, b.t + 1.3], surf: [8.6 + bi * 0.3, 9.8 + bi * 0.3], sparks: 0.8,
      });
      buds.push({ g, m, phase: bi * 1.7 });
    });

    /* ---------------- per-frame: bloom opening + idle sway ---------------- */
    const _q = new THREE.Matrix4(), _e = new THREE.Euler();
    return {
      update(t, life) {
        const alive = smooth(remap(t, 11, 15));
        parts.flowers.forEach((fl, i) => {
          const o = smooth(remap(t, fl.f.t + 0.2, fl.f.t + 3.6));
          if (Math.abs(o - fl.open) > 1e-4) { fl.shape(o); fl.open = o; }
          const a = 0.035 * alive;
          _e.set(Math.sin(life * 0.7 + i * 2.1) * a, Math.sin(life * 0.45 + i) * a * 0.6, Math.cos(life * 0.6 + i * 1.3) * a);
          fl.g.matrix.copy(fl.baseM).multiply(_q.makeRotationFromEuler(_e));
          fl.g.matrixWorldNeedsUpdate = true;
        });
        buds.forEach((b, i) => {
          const a = 0.03 * alive;
          _e.set(Math.sin(life * 0.8 + b.phase) * a, 0, Math.cos(life * 0.65 + b.phase) * a);
          b.g.matrix.copy(b.m).multiply(_q.makeRotationFromEuler(_e));
          b.g.matrixWorldNeedsUpdate = true;
        });
      },
    };
  },
};
