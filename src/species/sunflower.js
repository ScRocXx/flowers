// 04 — Helianthus annuus. The most "code" flower there is: 700 disc florets placed one by one
// at the golden angle (r = c·√n, θ = n·137.508°), then 21 + 34 ray florets unfold around them.
import * as THREE from 'three';
import { bladeGeometry, fillBlade, tubeGeometry, latheGeometry, frameMatrix, curve } from '../engine/geometry.js';
import { remap, smooth, lerp, easeInOutSine, GOLDEN, TAU } from '../engine/util.js';
import { STEM_SHADE } from './lily.js';

const FLORETS = 700;

const FLORET_SHADE = /* glsl */ `
  float r = sqrt(clamp(vInst / 0.9, 0.0, 1.0));
  vec3 c = mix(uCenter, uBrown, smoothstep(0.12, 0.42, r));
  c = mix(c, uDark, smoothstep(0.5, 0.85, r));
  float ring = smoothstep(0.7, 0.8, r) * (1.0 - smoothstep(0.9, 0.98, r));
  float h = hash1(vec2(vInst * 977.0, 3.1));
  c = mix(c, uPollen, ring * step(0.35, h) * smoothstep(0.4, 1.0, vUv.y));
  c *= 0.7 + 0.45 * vUv.y;                      // dome tops catch light
  s.albedo = c; s.spec = 0.25; s.shin = 30.0; s.sss = c * 0.15; s.sheen = 0.2; s.sheenCol = uPollen * 0.6;
`;

const RAY_SHADE = /* glsl */ `
  float v = vUv.y; float sx = vUv.x * 2.0 - 1.0;
  vec3 c = mix(uBase, uGold, smoothstep(0.0, 0.35, v));
  c = mix(c, uTipC, smoothstep(0.7, 1.0, v) * 0.5);
  float groove = 1.0 - smoothstep(0.0, 0.18, abs(fract(sx * 3.5 + 0.5) - 0.5) * 2.0);
  c *= 1.0 - groove * 0.12;
  c *= 0.9 + 0.1 * fbm(vPhys * vec2(30.0, 8.0));
  s.albedo = c; s.sss = uGold * 0.6; s.spec = 0.12; s.shin = 24.0; s.sheen = 0.2; s.sheenCol = uTipC;
  s.ao = mix(0.6, 1.0, smoothstep(0.0, 0.25, v));
`;

const SF_LEAF_SHADE = /* glsl */ `
  float sx = vUv.x * 2.0 - 1.0; float as = abs(sx); float v = vUv.y;
  float mid = 1.0 - smoothstep(0.0, 0.035, as);
  float side = 1.0 - smoothstep(0.0, 0.06, abs(fract(v * 6.0 - as * 1.1) - 0.5) * 2.0);
  float net = 1.0 - smoothstep(0.0, 0.1, cells(vPhys * 26.0));
  vec3 c = mix(uDark, uMid, 0.35 + 0.4 * fbm(vPhys * 9.0));
  c = mix(c, uLight, mid * 0.5 + side * 0.22 * (1.0 - as * 0.6) + net * 0.05);
  if (s.back) c = mix(c, uLight, 0.3);
  s.albedo = c; s.spec = 0.12; s.shin = 16.0; s.sss = vec3(0.2, 0.4, 0.05) * 0.6; s.sheen = 0.3; s.sheenCol = uLight * 0.7;
`;

const BACK_SHADE = /* glsl */ `
  vec3 c = mix(uDark, uLight, 0.3 + 0.4 * fbm(vPhys * 18.0));
  s.albedo = c; s.spec = 0.15; s.shin = 18.0; s.sss = uLight * 0.2; s.sheen = 0.3; s.sheenCol = uLight;
`;

const COL = {
  stem: { uDark: '#284a17', uLight: '#7c9e45' },
  leaf: { uDark: '#183f12', uMid: '#33661f', uLight: '#86b04f' },
  floret: { uCenter: '#7f8d2a', uBrown: '#4f2709', uDark: '#241003', uPollen: '#e8b22c' },
  ray: { uBase: '#e2780a', uGold: '#ffbe16', uTipC: '#ffe066' },
  back: { uDark: '#21461a', uLight: '#6f9a3e' },
};

function rayShape(len, wid, open, seed) {
  const o = easeInOutSine(open);
  return {
    length: len, width: wid,
    widthFn: (v) => Math.pow(Math.sin(Math.PI * Math.pow(v, 0.62)), 0.65) * (1 - 0.15 * v),
    theta: (v) => lerp(0.15 - 0.9 * v, 1.32 + 0.35 * v * v, o),
    cross: (t, v) => lerp(1.2 * t, 0.3 * t + 0.25 * Math.sin(t * 6.0) * (1 - v), o),
    twist: (v) => (seed - 0.5) * 0.5 * v * o,
  };
}

export default {
  id: 'sunflower',
  name: 'Helianthus annuus',
  common: 'sunflower',
  family: 'asteraceae',
  accent: '#ffc226',
  seed: 53,
  duration: 15,
  stages: [
    [0, 'hispid stem & cordate leaves'],
    [4.0, 'capitulum · fibonacci phyllotaxis · φ = 137.508°'],
    [8.4, 'ray florets · 21 + 34 blueprint'],
    [10.4, 'carotenoid pigmentation'],
    [13.2, 'complete botanical specimen'],
  ],
  camera: { target: [0, 2.35, 0.1], dist: 10.4, elev: 7, az: 0 },
  look: { bloom: 0.45, bloomRadius: 0.5, threshold: 1.1, key: [-0.45, 0.8, 0.6] },
  motes: { center: [0, 2.4, 0], box: [2.4, 2.5, 2.4], color: '#fff1c8', count: 200 },
  plate: { radius: 1.05, color: '#ffd36a' },

  build(kit) {
    const { root, rng } = kit;
    const headPos = new THREE.Vector3(0, 3.65, 0.22);
    const headAxis = new THREE.Vector3(0, 0.38, 1).normalize();

    /* ---------------- stem ---------------- */
    const stem = curve([[0, 0, 0], [0.04, 1.0, -0.02], [-0.03, 2.0, -0.05], [0.0, 2.9, -0.05], [0, 3.4, 0.0], headPos.clone().addScaledVector(headAxis, -0.2)]);
    const sMat = (wire, surf) => ({ wireColor: '#9dff7a', grid: [7, 30], edge: '#e0ffa0', uniforms: COL.stem, shade: STEM_SHADE, sss: 0.3, wire, surf });
    const eS = kit.element({ name: 'stem', geometry: tubeGeometry(stem, (v) => 0.07 * (1 - 0.25 * v), { segs: 90, radial: 14 }), ...sMat([0.3, 3.2], [5.0, 7.0]) });
    kit.seek(eS, 170, { spread: 1.8, color: '#c8ff8a' });

    /* ---------------- leaves ---------------- */
    const leafGeo = bladeGeometry(14, 22);
    fillBlade(leafGeo, {
      length: 1, width: 0.42,
      widthFn: (v) => {
        const w = Math.pow(Math.sin(Math.PI * Math.pow(0.12 + 0.88 * v, 0.75)), 0.7);
        return w * (1 - 0.05 * ((v * 16) % 1) * smooth(remap(v, 0.1, 0.3)));
      },
      theta: (v) => 0.25 + 1.0 * Math.pow(v, 1.4),
      cross: (t, v) => 0.25 + 0.2 * t - 0.15 * v,
      twist: (v) => 0.15 * v,
    });
    kit.track(leafGeo);
    [{ t: 0.22, a: 0.3, s: 1.0 }, { t: 0.38, a: 2.7, s: 1.0 }, { t: 0.53, a: 5.0, s: 0.92 }, { t: 0.67, a: 1.3, s: 0.8 }, { t: 0.79, a: 3.7, s: 0.62 }].forEach((L, i) => {
      const p = stem(L.t);
      const D = new THREE.Vector3(Math.cos(L.a), 0, Math.sin(L.a));
      const pe = p.clone().addScaledVector(D, 0.32 * L.s).add(new THREE.Vector3(0, 0.16 * L.s, 0));
      const t0 = 0.7 + (p.y / 3.6) * 2.5;
      kit.element({ name: 'petiole', geometry: tubeGeometry(curve([p, p.clone().lerp(pe, 0.5).add(new THREE.Vector3(0, 0.06, 0)), pe]), (v) => 0.02 * (1 - 0.3 * v), { segs: 14, radial: 6 }), ...sMat([t0, t0 + 0.5], [5.6 + i * 0.12, 6.4 + i * 0.12]), grid: [3, 6] });
      const up = D.clone().multiplyScalar(0.86).add(new THREE.Vector3(0, 0.5, 0)).normalize();
      const m = frameMatrix(pe, up, new THREE.Vector3(0, -1, 0), 0.95 * L.s);
      const e = kit.element({
        name: 'leaf', geometry: leafGeo, shareGeometry: true, matrix: m,
        wireColor: '#7dff8a', grid: [6, 10], edge: '#d0ffa8', uniforms: COL.leaf, shade: SF_LEAF_SHADE, sss: 0.45,
        wire: [t0 + 0.35, t0 + 1.4], surf: [5.9 + i * 0.15, 7.0 + i * 0.15], sparks: 0.7,
      });
      kit.seek(e, 22, { spread: 1.1 });
    });

    /* ---------------- head ---------------- */
    const head = new THREE.Group();
    head.matrixAutoUpdate = false;
    const hM = frameMatrix(headPos, headAxis, new THREE.Vector3(1, 0, 0), 1.0);
    head.matrix.copy(hM);
    root.add(head);
    const R = 0.62;

    const back = latheGeometry((v) => [lerp(0.12, R + 0.04, Math.pow(v, 0.7)), -0.22 + 0.22 * Math.pow(v, 1.6)], { nu: 48, nv: 10 });
    kit.element({ name: 'receptacle', parent: head, geometry: back, wireColor: '#b8ff7a', grid: [24, 5], edge: '#e0ffa0', uniforms: COL.back, shade: BACK_SHADE, wire: [3.5, 4.4], surf: [7.0, 7.8] });

    // phyllaries (green bracts)
    const brGeo = bladeGeometry(6, 10);
    fillBlade(brGeo, { length: 0.2, width: 0.06, widthFn: (v) => Math.pow(Math.sin(Math.PI * Math.pow(v, 0.5)), 0.8) * (1 - 0.7 * v), theta: (v) => 1.65 + 0.5 * v, cross: (t) => 0.4 * t });
    const brInst = [];
    for (let i = 0; i < 40; i++) {
      const phi = i * GOLDEN;
      const m = new THREE.Matrix4().makeRotationY(phi).multiply(new THREE.Matrix4().makeTranslation(R - 0.02 - 0.04 * (i % 3) / 2, -0.03 - 0.02 * (i % 3), 0));
      brInst.push({ matrix: m, grow: [(i / 40) * 0.5, 0.5] });
    }
    kit.element({ name: 'bracts', parent: head, geometry: brGeo, instances: brInst, wireColor: '#9dff7a', grid: [3, 4], uniforms: COL.back, shade: BACK_SHADE, wire: [3.8, 4.8], surf: [7.4, 8.2], sparks: 0.5 });

    // disc florets — the golden-angle spiral
    const flGeo = latheGeometry((v) => [0.021 * Math.cos(v * Math.PI / 2) + 0.002, 0.017 * Math.sin(v * Math.PI / 2)], { nu: 6, nv: 3 });
    const c = (R - 0.03) / Math.sqrt(FLORETS);
    const flInst = [];
    for (let n = 0; n < FLORETS; n++) {
      const r = c * Math.sqrt(n + 0.5), a = n * GOLDEN;
      const k = r / R;
      const y = 0.045 * (1 - k * k) - 0.01;
      const sc = 0.8 + 0.45 * k;
      const m = new THREE.Matrix4().makeTranslation(Math.cos(a) * r, y, Math.sin(a) * r).multiply(new THREE.Matrix4().makeScale(sc, sc * (1.1 - 0.4 * k), sc));
      flInst.push({ matrix: m, grow: [(n / FLORETS) * 0.9, 0.1] });
    }
    kit.element({
      name: 'florets', parent: head, geometry: flGeo, instances: flInst,
      wireColor: '#ffcf5a', grid: [3, 2], edge: '#fff0a0', uniforms: COL.floret, shade: FLORET_SHADE, sss: 0.2,
      wire: [4.0, 8.0], surf: [4.7, 8.7], sparks: 3.0, sparkColor: '#ffd36a', nodes: 0.4, glow: 0.9,
    });

    // ray florets: 34 outer + 21 inner, unfolding from over the disc
    const rays = [];
    [{ n: 34, len: 0.72, wid: 0.12, r: R - 0.01, y: -0.03, w: [8.4, 10.0], s: [10.4, 12.2], rot: 0 },
     { n: 21, len: 0.62, wid: 0.11, r: R - 0.05, y: -0.0, w: [8.7, 10.2], s: [10.7, 12.4], rot: 0.09 }].forEach((row, ri) => {
      const geo = bladeGeometry(10, 18);
      const seed = rng();
      const inst = [];
      for (let i = 0; i < row.n; i++) {
        const phi = (i / row.n) * TAU + row.rot + (rng() - 0.5) * 0.06;
        const sc = 0.9 + rng() * 0.2;
        const m = new THREE.Matrix4().makeRotationY(phi).multiply(new THREE.Matrix4().makeTranslation(row.r, row.y, 0)).multiply(new THREE.Matrix4().makeRotationX((rng() - 0.5) * 0.25)).multiply(new THREE.Matrix4().makeScale(sc, sc, sc));
        inst.push({ matrix: m, grow: [(i / row.n) * 0.55, 0.45] });
      }
      const e = kit.element({
        name: 'rays', parent: head, geometry: geo, instances: inst,
        wireColor: '#ffc94a', grid: [5, 9], edge: '#fff2a0', uniforms: COL.ray, shade: RAY_SHADE, sss: 0.8,
        wire: row.w, surf: row.s, sparks: 1.5, sparkColor: '#ffd36a', glow: 0.42, fill: 0,
      });
      rays.push({ geo, row, seed, open: -1, e, ri });
    });

    const _e = new THREE.Euler(), _q = new THREE.Matrix4();
    return {
      update(t, life) {
        for (const r of rays) {
          const o = smooth(remap(t, 8.2 + r.ri * 0.25, 10.6 + r.ri * 0.2));
          if (Math.abs(o - r.open) > 1e-4) { fillBlade(r.geo, rayShape(r.row.len, r.row.wid, o, r.seed)); r.open = o; }
        }
        const a = 0.025 * smooth(remap(t, 12, 15));
        _e.set(Math.sin(life * 0.5) * a, Math.sin(life * 0.33) * a, Math.cos(life * 0.42) * a * 0.6);
        head.matrix.copy(hM).multiply(_q.makeRotationFromEuler(_e));
        head.matrixWorldNeedsUpdate = true;
      },
    };
  },
};
