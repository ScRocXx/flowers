// Procedural geometry: grids, blades (petals / leaves / sepals), tubes and lathes.
// Every surface carries:
//   uv     — (across, along) in 0..1, used for the wireframe grid
//   aGrow  — 0 at the "root" of the part, 1 at its tip; the build front sweeps along it
//   aPhys  — physical (lateral, along) coordinates in world units, for spots and veins
import * as THREE from 'three';

const _v = new THREE.Vector3();

export function gridGeometry(nu, nv, growFn = (u, v) => v) {
  const count = (nu + 1) * (nv + 1);
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const grow = new Float32Array(count);
  const phys = new Float32Array(count * 2);
  let i = 0;
  for (let j = 0; j <= nv; j++) {
    for (let k = 0; k <= nu; k++) {
      const u = k / nu, v = j / nv;
      uv[i * 2] = u;
      uv[i * 2 + 1] = v;
      grow[i] = growFn(u, v);
      i++;
    }
  }
  const idx = [];
  for (let j = 0; j < nv; j++) {
    for (let k = 0; k < nu; k++) {
      const a = j * (nu + 1) + k, b = a + 1, c = a + nu + 1, d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aGrow', new THREE.BufferAttribute(grow, 1));
  g.setAttribute('aPhys', new THREE.BufferAttribute(phys, 2));
  g.setIndex(idx);
  g.userData.nu = nu;
  g.userData.nv = nv;
  return g;
}

// Average the normals of the duplicated u=0 / u=1 columns so revolved surfaces have no seam.
export function weldSeam(g) {
  const { nu, nv } = g.userData;
  const n = g.attributes.normal.array;
  for (let j = 0; j <= nv; j++) {
    const a = j * (nu + 1), b = a + nu;
    for (let c = 0; c < 3; c++) {
      const m = (n[a * 3 + c] + n[b * 3 + c]) * 0.5;
      n[a * 3 + c] = n[b * 3 + c] = m;
    }
  }
}

function finish(g, seam = false) {
  g.computeVertexNormals();
  if (seam) weldSeam(g);
  g.attributes.position.needsUpdate = true;
  g.attributes.normal.needsUpdate = true;
  g.computeBoundingSphere();
}

/* ------------------------------------------------------------------ */
/* Blade: the workhorse for tepals, petals, leaves, sepals and bracts. */
/* ------------------------------------------------------------------ */
// Local frame: base at the origin, flower axis = +Y, blade leans toward +X,
// lateral spread along Z. `theta(v)` is the angle of the midrib from +Y toward +X.
// `cross(t, v)` is the slope angle of the cross-section at |s| = t (positive = edges
// rise toward the inner face -> cupped). `offset(s, v)` pushes along the inner normal
// (creases, ruffles). `twist(v)` spins the cross-section around the midrib.
export function bladeGeometry(nu, nv, growFn) {
  if (nu % 2) nu += 1;
  return gridGeometry(nu, nv, growFn);
}

export function fillBlade(g, shape) {
  const { nu, nv } = g.userData;
  const L = shape.length, W = shape.width;
  const widthFn = shape.widthFn, theta = shape.theta;
  const cross = shape.cross || (() => 0);
  const offset = shape.offset || null;
  const twist = shape.twist || null;
  const pos = g.attributes.position.array;
  const phys = g.attributes.aPhys.array;
  const half = nu / 2;
  let mx = 0, my = 0;
  const dv = 1 / nv;
  const zl = new Float32Array(nu + 1), nl = new Float32Array(nu + 1);
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    if (j > 0) {
      const th = theta(v - dv * 0.5);
      mx += Math.sin(th) * L * dv;
      my += Math.cos(th) * L * dv;
    }
    const th = theta(v);
    const tx = Math.sin(th), ty = Math.cos(th); // midrib tangent
    const ix = -ty, iy = tx;                    // inner normal (in the XY plane)
    const h = W * widthFn(v);
    // integrate the cross-section outward from the midrib on both sides
    zl[half] = 0; nl[half] = 0;
    const ds = h / half;
    let z = 0, n = 0;
    for (let k = 1; k <= half; k++) {
      const t = (k - 0.5) / half;
      const a = cross(t, v);
      z += Math.cos(a) * ds; n += Math.sin(a) * ds;
      zl[half + k] = z; nl[half + k] = n;
      zl[half - k] = -z; nl[half - k] = n;
    }
    const tw = twist ? twist(v) : 0;
    const ct = Math.cos(tw), st = Math.sin(tw);
    for (let k = 0; k <= nu; k++) {
      const s = (k - half) / half;
      let lz = zl[k], ln = nl[k];
      if (offset) ln += offset(s, v);
      // twist around the midrib tangent: rotate (lz along Z, ln along inner normal)
      const rz = lz * ct - ln * st;
      const rn = lz * st + ln * ct;
      const i = j * (nu + 1) + k;
      pos[i * 3] = mx + ix * rn;
      pos[i * 3 + 1] = my + iy * rn;
      pos[i * 3 + 2] = rz;
      phys[i * 2] = s * h;
      phys[i * 2 + 1] = v * L;
    }
  }
  finish(g);
  return g;
}

/* ------------------------------------------------------------------ */
/* Tube along a path with parallel-transport (Bishop) frames.          */
/* ------------------------------------------------------------------ */
export function tubeGeometry(path, radius, { segs = 64, radial = 10, grow, ribs = 0, ribDepth = 0 } = {}) {
  const g = gridGeometry(radial, segs, grow ? (u, v) => grow(v) : (u, v) => v);
  fillTube(g, path, radius, { ribs, ribDepth });
  return g;
}

export function fillTube(g, path, radius, { ribs = 0, ribDepth = 0 } = {}) {
  const { nu: radial, nv: segs } = g.userData;
  const P = [], T = [];
  for (let j = 0; j <= segs; j++) P.push(path(j / segs, new THREE.Vector3()));
  for (let j = 0; j <= segs; j++) {
    const a = P[Math.max(0, j - 1)], b = P[Math.min(segs, j + 1)];
    T.push(new THREE.Vector3().subVectors(b, a).normalize());
  }
  // initial normal: any vector perpendicular to T0
  let N = new THREE.Vector3(0, 0, 1);
  if (Math.abs(T[0].dot(N)) > 0.9) N.set(1, 0, 0);
  N.sub(_v.copy(T[0]).multiplyScalar(N.dot(T[0]))).normalize();
  const pos = g.attributes.position.array;
  const phys = g.attributes.aPhys.array;
  const q = new THREE.Quaternion();
  let len = 0;
  for (let j = 0; j <= segs; j++) {
    if (j > 0) {
      q.setFromUnitVectors(T[j - 1], T[j]);
      N.applyQuaternion(q).normalize();
      len += P[j].distanceTo(P[j - 1]);
    }
    const B = new THREE.Vector3().crossVectors(T[j], N).normalize();
    const v = j / segs;
    const r0 = radius(v);
    for (let k = 0; k <= radial; k++) {
      const a = (k / radial) * Math.PI * 2;
      const r = r0 * (1 - (ribs ? ribDepth * (0.5 - 0.5 * Math.cos(a * ribs)) : 0));
      const c = Math.cos(a) * r, s = Math.sin(a) * r;
      const i = j * (radial + 1) + k;
      pos[i * 3] = P[j].x + N.x * c + B.x * s;
      pos[i * 3 + 1] = P[j].y + N.y * c + B.y * s;
      pos[i * 3 + 2] = P[j].z + N.z * c + B.z * s;
      phys[i * 2] = (k / radial) * Math.PI * 2 * r0;
      phys[i * 2 + 1] = len;
    }
  }
  finish(g, true);
  return g;
}

/* ------------------------------------------------------------------ */
/* Lathe: surface of revolution around +Y. profile(v, angle) -> [r, y] */
/* ------------------------------------------------------------------ */
export function latheGeometry(profile, { nu = 32, nv = 24, grow } = {}) {
  const g = gridGeometry(nu, nv, grow || ((u, v) => v));
  fillLathe(g, profile);
  return g;
}

export function fillLathe(g, profile) {
  const { nu, nv } = g.userData;
  const pos = g.attributes.position.array;
  const phys = g.attributes.aPhys.array;
  let i = 0;
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    for (let k = 0; k <= nu; k++) {
      const a = (k / nu) * Math.PI * 2;
      const [r, y] = profile(v, a);
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = Math.sin(a) * r;
      phys[i * 2] = a * r;
      phys[i * 2 + 1] = y;
      i++;
    }
  }
  finish(g, true);
  return g;
}

// Polar disc / ring (for lily pads, specimen plates, flower discs).
// u = angle, v = radius 0..1. fn(u, v) -> [x, y, z]
export function polarGeometry(fn, { nu = 64, nv = 16, grow } = {}) {
  const g = gridGeometry(nu, nv, grow || ((u, v) => v));
  fillPolar(g, fn);
  return g;
}

export function fillPolar(g, fn) {
  const { nu, nv } = g.userData;
  const pos = g.attributes.position.array;
  const phys = g.attributes.aPhys.array;
  let i = 0;
  for (let j = 0; j <= nv; j++) {
    for (let k = 0; k <= nu; k++) {
      const p = fn(k / nu, j / nv);
      pos[i * 3] = p[0]; pos[i * 3 + 1] = p[1]; pos[i * 3 + 2] = p[2];
      phys[i * 2] = p[0]; phys[i * 2 + 1] = p[2];
      i++;
    }
  }
  finish(g, true);
  return g;
}

// Basis matrix: put a part's local +Y along `up`, local +X toward `out`.
export function frameMatrix(position, up, out, scale = 1) {
  const y = up.clone().normalize();
  const x = out.clone().sub(y.clone().multiplyScalar(out.dot(y))).normalize();
  const z = new THREE.Vector3().crossVectors(x, y).normalize();
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  if (scale !== 1) m.scale(new THREE.Vector3(scale, scale, scale));
  m.setPosition(position);
  return m;
}

// Catmull-Rom path sampler from control points.
export function curve(points, { tension = 0.5 } = {}) {
  const c = new THREE.CatmullRomCurve3(points.map((p) => (p.isVector3 ? p : new THREE.Vector3(...p))), false, 'catmullrom', tension);
  const f = (t, out) => c.getPointAt(Math.min(1, Math.max(0, t)), out || new THREE.Vector3());
  f.curve = c;
  f.tangent = (t, out) => c.getTangentAt(Math.min(1, Math.max(0, t)), out || new THREE.Vector3());
  f.len = c.getLength();
  return f;
}
