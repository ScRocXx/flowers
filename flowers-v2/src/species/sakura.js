// 05 — Prunus serrulata. A cut branch, grown recursively; blossoms open in a wave along it,
// then hanami: petals let go and drift down forever.
import * as THREE from 'three';
import { bladeGeometry, fillBlade, tubeGeometry, latheGeometry, frameMatrix, curve } from '../engine/geometry.js';
import { remap, smooth, lerp, TAU, rng as mkrng } from '../engine/util.js';

const BARK_SHADE = /* glsl */ `
  float along = vPhys.y, around = vPhys.x;
  float n = fbm(vec2(around * 14.0, along * 5.0));
  vec3 c = mix(uDark, uBark, 0.35 + 0.5 * n);
  // horizontal lenticels: short pale dashes across the stem
  float row = abs(fract(along * 16.0 + vnoise(vec2(around * 3.0, along * 2.0)) * 0.6) - 0.5);
  float dash = (1.0 - smoothstep(0.03, 0.07, row)) * step(0.55, vnoise(vec2(around * 9.0, floor(along * 16.0) * 3.7)));
  c = mix(c, uLent, dash * 0.6);
  s.albedo = c; s.spec = 0.35; s.shin = 40.0; s.sss = vec3(0.0); s.sheen = 0.25; s.sheenCol = vec3(0.7, 0.55, 0.5);
`;

const PETAL_SHADE = /* glsl */ `
  float v = vUv.y; float sx = vUv.x * 2.0 - 1.0; float as = abs(sx);
  if (v > 1.0 - 0.09 * (1.0 - smoothstep(0.0, 0.22, as))) discard;      // the notched tip
  vec3 c = mix(uPink, uPale, smoothstep(0.0, 0.55, v));
  c = mix(c, uWhite, smoothstep(0.55, 1.0, v) * 0.6);
  c = mix(c, uDeep, (1.0 - smoothstep(0.0, 0.18, v)) * 0.55);
  float veins = 1.0 - smoothstep(0.0, 0.2, abs(fract(sx * (3.0 + 5.0 * v) + 0.5) - 0.5) * 2.0);
  c = mix(c, uPink, veins * 0.18 * (1.0 - v));
  s.albedo = c; s.sss = mix(uPale, uPink, 0.5) * 0.45; s.spec = 0.12; s.shin = 26.0; s.sheen = 0.25; s.sheenCol = vec3(1.0, 0.94, 0.96);
`;

const STAMEN_SHADE = /* glsl */ `
  vec3 c = mix(uFil, uAnther, smoothstep(0.8, 0.9, vUv.y));
  s.albedo = c; s.spec = 0.3; s.shin = 30.0; s.sss = c * 0.4;
`;

const CALYX_SHADE = /* glsl */ `
  vec3 c = mix(uGreen, uRed, smoothstep(0.1, 0.8, vUv.y));
  s.albedo = c; s.spec = 0.3; s.shin = 30.0; s.sss = c * 0.3; s.sheen = 0.2; s.sheenCol = vec3(1.0);
`;

const BUD_SHADE = /* glsl */ `
  float v = vUv.y;
  vec3 c = mix(uRed, uPink, smoothstep(0.2, 0.6, v));
  c = mix(c, uDeep, smoothstep(0.8, 1.0, v) * 0.3);
  s.albedo = c; s.spec = 0.3; s.shin = 30.0; s.sss = c * 0.5; s.sheen = 0.25; s.sheenCol = vec3(1.0);
`;

const LEAF_SHADE = /* glsl */ `
  float sx = vUv.x * 2.0 - 1.0;
  float mid = 1.0 - smoothstep(0.0, 0.06, abs(sx));
  vec3 c = mix(uBronze, uGreen, smoothstep(0.2, 1.0, vUv.y * 0.6 + fbm(vPhys * 30.0) * 0.5));
  c = mix(c, uGreen * 1.4, mid * 0.4);
  s.albedo = c; s.spec = 0.5; s.shin = 50.0; s.sss = c * 0.5;
`;

const COL = {
  bark: { uDark: '#1d1210', uBark: '#4e2f28', uLent: '#9a8478' },
  petal: { uPink: '#f6a3bf', uPale: '#ffdce7', uWhite: '#fff6f8', uDeep: '#e2557f' },
  stamen: { uFil: '#ffe8ee', uAnther: '#f4c03c' },
  calyx: { uGreen: '#5e7a2c', uRed: '#9c2a3c' },
  bud: { uRed: '#a8304a', uPink: '#f590b2', uDeep: '#d8406e' },
  leaf: { uBronze: '#7a4a24', uGreen: '#4f7a2a' },
};

export default {
  id: 'sakura',
  name: 'Prunus serrulata',
  common: 'cherry blossom',
  family: 'rosaceae',
  accent: '#ffb3cc',
  seed: 71,
  duration: 15.5,
  stages: [
    [0, 'lignified branch · lenticel bark'],
    [3.6, 'inflorescence nodes · corymbs'],
    [5.4, 'pentamerous corolla · 5-fold blueprint'],
    [9.0, 'petal blush & stamen crown'],
    [12.4, 'hanami · complete botanical specimen'],
  ],
  camera: { target: [0.1, 2.05, 0], dist: 9.6, elev: 6, az: 0 },
  look: { bloom: 0.42, bloomRadius: 0.5, threshold: 1.18 },
  motes: { center: [0, 2.1, 0], box: [2.8, 2.2, 2.0], color: '#ffe0ea', count: 200 },
  plate: false,

  build(kit) {
    const { root } = kit;
    const r = mkrng(71);

    /* ---------------- recursive branch ---------------- */
    const sites = [];
    const branches = [];
    const UP = new THREE.Vector3(0, 1, 0);
    const perp = (d) => {
      const a = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP).normalize();
      const b = new THREE.Vector3().crossVectors(d, a).normalize();
      return [a, b];
    };
    function branch(start, dir, len, rad, depth, t0) {
      const pts = [start.clone()];
      let p = start.clone(), d = dir.clone().normalize();
      const [a, b] = perp(d);
      for (let i = 1; i <= 5; i++) {
        d.addScaledVector(a, (r() - 0.5) * 0.3).addScaledVector(b, (r() - 0.5) * 0.3).addScaledVector(UP, depth === 0 ? 0.0 : 0.05).normalize();
        p = p.clone().addScaledVector(d, len / 5);
        pts.push(p);
      }
      const c = curve(pts);
      const dur = 0.35 + len * 0.6;
      const geo = tubeGeometry(c, (v) => rad * (1 - 0.62 * v), { segs: Math.max(12, Math.round(len * 40)), radial: depth === 0 ? 14 : 8 });
      const e = kit.element({
        name: 'branch', geometry: geo, wireColor: '#ffc0a8', grid: [depth === 0 ? 7 : 4, Math.round(len * 24)], edge: '#ffd7c8',
        uniforms: COL.bark, shade: BARK_SHADE, sss: 0.1, wire: [t0, t0 + dur], surf: [5.2 + depth * 0.5 + t0 * 0.2, 6.6 + depth * 0.5 + t0 * 0.2], sparks: 0.8, sparkColor: '#ffc8b0',
      });
      branches.push(e);
      if (depth === 0) kit.seek(e, 160, { spread: 1.8, color: '#ffd0c0' });
      else if (depth === 1) kit.seek(e, 40, { spread: 1.2, color: '#ffd0c0' });
      const kids = depth === 0 ? 5 : depth === 1 ? 2 + (r() < 0.5 ? 1 : 0) : 0;
      for (let i = 0; i < kids; i++) {
        const at = depth === 0 ? 0.22 + 0.66 * (i / (kids - 1)) + (r() - 0.5) * 0.05 : 0.35 + 0.5 * r();
        const q = c(at), T = c.tangent(at);
        const [pa, pb] = perp(T);
        const ang = r() * TAU;
        const side = pa.clone().multiplyScalar(Math.cos(ang)).addScaledVector(pb, Math.sin(ang));
        side.y = Math.abs(side.y) * 0.5 + 0.12;
        const nd = T.clone().multiplyScalar(0.7).addScaledVector(side.normalize(), 0.6).normalize();
        branch(q, nd, len * (depth === 0 ? 0.32 + 0.12 * r() : 0.5 + 0.2 * r()), rad * (1 - 0.62 * at) * 0.72, depth + 1, t0 + at * dur * 0.9);
      }
      // blossom sites on younger wood
      if (depth >= 1) {
        const n = depth === 2 ? 2 : 2;
        for (let i = 0; i < n; i++) {
          const at = i === 0 ? 1.0 : 0.45 + 0.35 * r();
          sites.push({ p: c(at), T: c.tangent(at), order: t0 + at * dur, depth });
        }
      }
    }
    const START = new THREE.Vector3(-2.0, 1.0, 0.15), SDIR = new THREE.Vector3(1, 0.42, -0.06);
    branch(START, SDIR, 3.7, 0.085, 0, 0.3);
    // a cut face on the branch end
    const cap = latheGeometry((v) => [0.085 * (1 - v), 0], { nu: 14, nv: 2 });
    kit.element({ name: 'cut', geometry: cap, matrix: frameMatrix(START, SDIR.clone().negate().normalize(), UP), wireColor: '#ffc0a8', grid: [7, 2], uniforms: { uDark: '#7a5a3c', uBark: '#c49a6c', uLent: '#e8d0a8' }, shade: BARK_SHADE, wire: [0.2, 0.5], surf: [5.0, 5.4] });

    // centre the whole specimen on its bounds so any branch shape frames nicely
    const box = new THREE.Box3();
    box.expandByPoint(START);
    sites.forEach((st) => box.expandByPoint(st.p));
    const ctr = box.getCenter(new THREE.Vector3());
    root.position.set(-ctr.x, 2.0 - ctr.y, -ctr.z);
    const span = box.getSize(new THREE.Vector3());

    /* ---------------- blossoms ---------------- */
    sites.sort((a, b) => a.order - b.order);
    const flowers = [], buds = [], leaves = [];
    const minO = sites[0].order, maxO = sites[sites.length - 1].order;
    sites.forEach((s) => {
      const k = (s.order - minO) / (maxO - minO + 1e-6);
      const count = 2 + (r() < 0.6 ? 1 : 0) + (s.depth === 2 ? 1 : 0);
      const [pa, pb] = perp(s.T);
      for (let i = 0; i < count; i++) {
        const ang = r() * TAU;
        const out = s.T.clone().multiplyScalar(0.35).addScaledVector(pa, Math.cos(ang)).addScaledVector(pb, Math.sin(ang));
        out.y += 0.35;
        out.normalize();
        const plen = 0.12 + r() * 0.1;
        const tip = s.p.clone().addScaledVector(out, plen);
        const isBud = r() < 0.14;
        const axis = out.clone().addScaledVector(UP, 0.2).normalize();
        const item = { base: s.p.clone(), tip, axis, plen, k: Math.min(1, k + r() * 0.08), spin: r() * TAU, size: 0.95 + r() * 0.25 };
        (isBud ? buds : flowers).push(item);
      }
      if (r() < 0.45) leaves.push({ p: s.p.clone(), T: s.T.clone(), k, ang: r() * TAU });
    });

    // pedicels (one instanced thin stalk, scaled per flower)
    const pedGeo = tubeGeometry((t, o) => o.set(0, t, 0), (v) => 0.011 * (1 - 0.3 * v), { segs: 6, radial: 5 });
    const ped = [...flowers, ...buds].map((f) => {
      const m = frameMatrix(f.base, f.tip.clone().sub(f.base), new THREE.Vector3(1, 0, 0));
      m.scale(new THREE.Vector3(1, f.plen, 1));
      return { matrix: m, grow: [f.k * 0.85, 0.15] };
    });
    kit.element({ name: 'pedicels', geometry: pedGeo, instances: ped, wireColor: '#c8ff9a', grid: [2, 3], uniforms: COL.calyx, shade: CALYX_SHADE, wire: [3.6, 5.2], surf: [8.4, 9.4], sparks: 0.5 });

    const calyxGeo = latheGeometry((v) => [0.028 * Math.sin(Math.PI * 0.5 * v) + 0.006, v * 0.035], { nu: 10, nv: 4 });
    const calyxI = flowers.map((f) => ({ matrix: frameMatrix(f.tip, f.axis, new THREE.Vector3(1, 0, 0), f.size), grow: [f.k * 0.85, 0.15] }));
    kit.element({ name: 'calyx', geometry: calyxGeo, instances: calyxI, wireColor: '#c8ff9a', grid: [5, 2], uniforms: COL.calyx, shade: CALYX_SHADE, wire: [4.4, 5.8], surf: [8.6, 9.6], sparks: 0.3 });

    const budGeo = latheGeometry((v) => [0.05 * Math.pow(Math.sin(Math.PI * Math.pow(v, 0.7)), 0.9) + 0.004, v * 0.11], { nu: 12, nv: 8 });
    kit.element({ name: 'buds', geometry: budGeo, instances: buds.map((b) => ({ matrix: frameMatrix(b.tip, b.axis, new THREE.Vector3(1, 0, 0), b.size), grow: [b.k * 0.85, 0.15] })), wireColor: '#ffb0c8', grid: [6, 4], uniforms: COL.bud, shade: BUD_SHADE, wire: [3.8, 5.2], surf: [9.0, 9.8], sparks: 0.6 });

    // young bronze leaves
    const leafGeo = bladeGeometry(8, 14);
    fillBlade(leafGeo, { length: 1, width: 0.32, widthFn: (v) => Math.pow(Math.sin(Math.PI * Math.pow(v, 0.8)), 0.8), theta: (v) => 0.5 + 0.6 * v, cross: (t) => 0.5 * t, twist: (v) => 0.3 * v });
    kit.element({
      name: 'leaves', geometry: leafGeo, instances: leaves.map((L) => {
        const [pa, pb] = perp(L.T);
        const D = pa.multiplyScalar(Math.cos(L.ang)).addScaledVector(pb, Math.sin(L.ang)).normalize();
        return { matrix: frameMatrix(L.p, L.T.clone().addScaledVector(D, 0.6).normalize(), D, 0.22), grow: [L.k * 0.8, 0.2] };
      }), wireColor: '#b8ff8a', grid: [3, 6], uniforms: COL.leaf, shade: LEAF_SHADE, wire: [4.0, 5.6], surf: [8.0, 9.0], sparks: 0.4,
    });

    // petals: one instanced mesh for every petal of every flower
    const petGeo = bladeGeometry(10, 12);
    fillBlade(petGeo, {
      length: 0.15, width: 0.07,
      widthFn: (v) => (v < 0.6 ? 0.35 + 0.65 * Math.sin((Math.PI / 2) * (v / 0.6)) : Math.pow(Math.max(0, 1 - Math.pow((v - 0.6) / 0.4, 2.4)), 0.5) * 0.9 + 0.1),
      theta: (v) => 1.2 + 0.25 * v,
      cross: (t, v) => 0.7 * t * (1 - 0.5 * v),
      offset: (s, v) => 0.006 * Math.sin(v * 7 + s * 3),
    });
    const petInst = [];
    flowers.forEach((f, fi) => {
      for (let p = 0; p < 5; p++) petInst.push({ f, phi: f.spin + p * (TAU / 5) + (r() - 0.5) * 0.15, matrix: new THREE.Matrix4(), grow: [f.k * 0.8, 0.2] });
    });
    const base = new THREE.Matrix4(), tmp = new THREE.Matrix4();
    const petalMatrix = (pi, o, out) => {
      const f = pi.f;
      base.copy(frameMatrix(f.tip.clone().addScaledVector(f.axis, 0.025 * f.size), f.axis, new THREE.Vector3(1, 0, 0), f.size));
      out.copy(base).multiply(tmp.makeRotationY(pi.phi)).multiply(tmp.makeTranslation(0.012, 0, 0)).multiply(tmp.makeRotationZ((1 - o) * 1.15));
      return out;
    };
    petInst.forEach((pi) => petalMatrix(pi, 0, pi.matrix));
    const petals = kit.element({
      name: 'petals', geometry: petGeo, instances: petInst, wireColor: '#ffb6cf', grid: [6, 5], edge: '#ffe0ea',
      uniforms: COL.petal, shade: PETAL_SHADE, sss: 0.6, wire: [5.4, 8.6], surf: [9.0, 11.4], sparks: 2.4, sparkColor: '#ffc8da', glow: 0.5, fill: 0,
    });

    // stamen crowns
    const stGeo = tubeGeometry((t, o) => o.set(0.025 * t, t * 0.075, 0), (v) => (v > 0.86 ? 0.006 : 0.0022), { segs: 8, radial: 4 });
    const stInst = [];
    flowers.forEach((f) => {
      const fm = frameMatrix(f.tip.clone().addScaledVector(f.axis, 0.02 * f.size), f.axis, new THREE.Vector3(1, 0, 0), f.size);
      for (let i = 0; i < 14; i++) {
        const m = fm.clone().multiply(new THREE.Matrix4().makeRotationY(i * 2.39996)).multiply(new THREE.Matrix4().makeScale(0.8 + r() * 0.5, 0.8 + r() * 0.4, 1));
        stInst.push({ matrix: m, grow: [f.k * 0.8, 0.2] });
      }
    });
    kit.element({ name: 'stamens', geometry: stGeo, instances: stInst, wireColor: '#ffe07a', grid: [2, 3], uniforms: COL.stamen, shade: STAMEN_SHADE, sss: 0.4, wire: [9.2, 10.4], surf: [10.0, 11.6], sparks: 1.2, sparkColor: '#ffe07a' });

    // hanami: falling petals (recycled forever)
    const FALL = 70;
    const fallGeo = petGeo.clone();
    kit.track(fallGeo);
    const fr = mkrng(5);
    const fallers = Array.from({ length: FALL }, () => ({
      x: ctr.x + lerp(-0.45, 0.4, fr()) * span.x, z: ctr.z + lerp(-0.6, 0.6, fr()), top: ctr.y + lerp(-0.1, 0.45, fr()) * span.y, speed: lerp(0.18, 0.34, fr()),
      phase: fr() * 20, spin: new THREE.Vector3(fr() - 0.5, fr() - 0.5, fr() - 0.5).normalize(), rate: lerp(0.8, 2.2, fr()), size: lerp(0.8, 1.2, fr()),
    }));
    const fall = kit.element({
      name: 'falling', geometry: fallGeo, instances: fallers.map(() => ({ matrix: new THREE.Matrix4().makeScale(0, 0, 0), grow: [0, 1] })),
      noWire: true, uniforms: COL.petal, shade: PETAL_SHADE, sss: 0.9, wire: [0, 0.1], surf: [12.2, 12.3], sparks: 0,
    });

    const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
    let lastO = -1;
    return {
      update(t, life) {
        // blossoms open in a wave that follows the wire
        const wave = remap(t, 5.2, 9.2);
        if (Math.abs(wave - lastO) > 1e-4) {
          petInst.forEach((pi, i) => {
            const o = smooth(remap(wave, pi.f.k * 0.6, pi.f.k * 0.6 + 0.4));
            petals.setInstanceMatrix(i, petalMatrix(pi, o, _m));
          });
          petals.commitInstances();
          lastO = wave;
        }
        // drifting petals
        const on = smooth(remap(t, 12.2, 14.5));
        const H = 3.4;
        fallers.forEach((f, i) => {
          const tt = life + f.phase;
          const y = f.top - ((tt * f.speed) % H);
          const fadeIn = smooth(remap(f.top - y, 0, 0.4)) * smooth(remap(y, -0.3, 0.4));
          _p.set(f.x + Math.sin(tt * 0.7 + i) * 0.35 + (f.top - y) * 0.25, y, f.z + Math.cos(tt * 0.5 + i) * 0.25);
          _q.setFromAxisAngle(f.spin, tt * f.rate);
          const sc = f.size * on * fadeIn;
          _m.compose(_p, _q, _s.set(sc, sc, sc));
          fall.setInstanceMatrix(i, _m);
        });
        fall.commitInstances();
      },
    };
  },
};
