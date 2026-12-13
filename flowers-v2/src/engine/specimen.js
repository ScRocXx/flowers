// Runtime wrapper around a species definition. Builds its parts through a small kit,
// owns their particles, and advances everything from a single specimen clock `t`
// (so regrowing, pausing and scrubbing are all just "set t").
import * as THREE from 'three';
import * as geo from './geometry.js';
import * as util from './util.js';
import { Element } from './element.js';
import { Motes, Seekers } from './particles.js';
import { wireMaterial } from './materials.js';

const _p = new THREE.Vector3();

export class Specimen {
  constructor(def, ctx) {
    this.def = def;
    this.ctx = ctx;
    this.root = new THREE.Group();
    this.root.name = def.id;
    ctx.scene.add(this.root);
    this.elements = [];
    this.disposables = [];
    this.updaters = [];
    this.rand = util.rng(1234);
    const seekReq = [];

    const kit = {
      THREE, geo, util, root: this.root, renderer: ctx.renderer, camera: ctx.camera,
      rng: util.rng(def.seed || 1),
      group: (parent = this.root) => { const g = new THREE.Group(); parent.add(g); return g; },
      element: (opts) => {
        const e = new Element({ parent: this.root, ...opts });
        this.elements.push(e);
        if (!opts.shareGeometry) this.disposables.push(opts.geometry);
        return e;
      },
      seek: (element, count, opts = {}) => seekReq.push({ element, count, opts }),
      onUpdate: (fn) => this.updaters.push(fn),
      track: (d) => { this.disposables.push(d); return d; },
    };

    if (def.plate !== false) this._plate(def.plate || {});
    this.api = def.build(kit) || {};
    this.update(0, 0, 0);
    this.root.updateMatrixWorld(true);

    const items = [];
    for (const req of seekReq) items.push(...this._seekItems(req));
    if (items.length) this.seekers = new Seekers(this.root, items);
    this.motes = new Motes(this.root, def.motes || {});
    this.vertexCount = this.elements.reduce((s, e) => s + e.vertexCount(), 0);
  }

  _plate({ radius = 1.3, y = 0, color = '#7fe0b0', t = [0.0, 1.6] } = {}) {
    const g = geo.polarGeometry((u, v) => {
      const a = u * Math.PI * 2, r = radius * (0.15 + 0.85 * v);
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    }, { nu: 96, nv: 4, grow: (u, v) => (u + v * 0.15) / 1.15 });
    const mat = wireMaterial({ color, grid: [48, 4], glow: 0.16, fill: 0.0, nodes: 0.5, frontK: 12 });
    const mesh = new THREE.Mesh(g, mat);
    this.root.add(mesh);
    this.disposables.push(g, mat);
    this.updaters.push((tt) => {
      const k = util.remap(tt, t[0], t[1]);
      mat.uniforms.uFront.value = -0.05 + 1.2 * util.easeInOutSine(k);
      mesh.visible = tt > t[0];
    });
  }

  // Particles that fly in and land on the structure exactly when the wire front reaches them.
  _seekItems({ element, count, opts }) {
    const r = this.rand;
    const { spread = 1.6, travel = [0.9, 2.0], color = element.sparkColor, size = [1.6, 3.4] } = opts;
    const col = new THREE.Color(color);
    const pos = element.geometry.attributes.position.array;
    const grow = element.geometry.attributes.aGrow.array;
    const n = grow.length;
    const out = [];
    const mesh = element.wireMesh || element.surfMesh;
    const m = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
      const vi = Math.floor(r() * n);
      let g = grow[vi];
      _p.set(pos[vi * 3], pos[vi * 3 + 1], pos[vi * 3 + 2]);
      if (element.instances) {
        const ii = Math.floor(r() * element.instances.length);
        const [o, s] = element.instances[ii].grow;
        g = o + s * g;
        mesh.getMatrixAt(ii, m);
        _p.applyMatrix4(m);
      }
      _p.applyMatrix4(mesh.matrixWorld);
      // root-local
      this.root.worldToLocal(_p);
      const t1 = this._timeAtFront(element, g);
      const t0 = t1 - util.lerp(travel[0], travel[1], r());
      const dir = new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize();
      const d = spread * (0.35 + r() * 0.9);
      out.push({
        start: [_p.x + dir.x * d, _p.y + dir.y * d * 0.8 + 0.25, _p.z + dir.z * d],
        target: [_p.x, _p.y, _p.z], t0, t1,
        color: [col.r, col.g, col.b],
        size: util.lerp(size[0], size[1], r()),
      });
    }
    return out;
  }

  _timeAtFront(e, g) {
    let lo = e.wire[0], hi = e.wire[1];
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (e.front(mid, e.wire) < g) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  update(t, life, dt) {
    if (this.api.update) this.api.update(t, life, dt);
    for (const u of this.updaters) u(t, life, dt);
    for (const e of this.elements) e.update(t);
    if (this.seekers) this.seekers.update(t);
    if (this.motes) this.motes.update(util.smooth(util.remap(t, 0.2, 2.5)) * (this.def.moteAlpha ?? 1), life);
  }

  emitSparks(sparks, dt) {
    if (dt <= 0) return;
    for (const e of this.elements) {
      if (!e.sparkRate || !e.wireMesh) continue;
      if (e.wireFront <= e.lastWireFront || e.wireFront < 0 || e.wireFront > e.growMax) continue;
      let n = e.sparkRate * dt * 26;
      while (n > 0) {
        if (n < 1 && this.rand() > n) break;
        n -= 1;
        if (e.sampleFront(_p, this.rand)) sparks.emit(_p, e.sparkColor, this.def.sparks || {});
      }
    }
  }

  dispose() {
    for (const e of this.elements) e.dispose();
    this.seekers?.dispose();
    this.motes?.dispose();
    this.api.dispose?.();
    for (const d of this.disposables) d?.dispose?.();
    this.ctx.scene.remove(this.root);
  }
}
