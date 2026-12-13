// An Element is one botanical part (a stem, a leaf, a tepal, a cluster of florets…).
// It owns a wire mesh + a surface mesh over the same geometry and a little schedule:
//   wire: [t0, t1]   the blueprint sweeps from aGrow=0 to 1
//   surf: [t0, t1]   the painted surface prints in behind it
//   fade: [t0, t1]   the blueprint dissolves away
import * as THREE from 'three';
import { wireMaterial, surfaceMaterial } from './materials.js';
import { remap, easeInOutSine } from './util.js';

const FRONT_PAD = 0.06;

export class Element {
  constructor(opts) {
    const {
      geometry, shade, uniforms, wireColor = '#9effa0', grid = [8, 16], glow = 1,
      wire = [0, 1], surf = [1, 2], fade, edge = '#ffffff', sss = 0.5,
      instances = null, parent, matrix = null, sparks = 1, sparkColor, frontNoise = 0.04, fill = 0.012,
      nodes = 1, name = 'part', growMax = 1, defines = {}, noWire = false, noSurf = false, renderOrder = 0,
    } = opts;
    this.name = name;
    this.geometry = geometry;
    this.wire = wire;
    this.surf = surf;
    this.fade = fade || [surf[1] + 0.2, surf[1] + 1.6];
    this.growMax = growMax;
    this.sparkRate = sparks;
    this.sparkColor = new THREE.Color(sparkColor || wireColor);
    this.instances = instances;
    const instGrow = !!instances;

    this.wireMat = noWire ? null : wireMaterial({ color: wireColor, grid, glow, instGrow, fill, nodes });
    this.surfMat = noSurf ? null : surfaceMaterial({ shade, uniforms, edge, instGrow, sss, frontNoise, extraDefines: defines });

    const make = (mat) => {
      if (!mat) return null;
      let mesh;
      if (instGrow) {
        mesh = new THREE.InstancedMesh(geometry, mat, instances.length);
        instances.forEach((inst, i) => mesh.setMatrixAt(i, inst.matrix));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.frustumCulled = false;
      } else {
        mesh = new THREE.Mesh(geometry, mat);
        if (matrix) {
          mesh.matrixAutoUpdate = false;
          mesh.matrix.copy(matrix);
        }
      }
      mesh.renderOrder = renderOrder;
      parent.add(mesh);
      return mesh;
    };
    if (instGrow) {
      const ig = new Float32Array(instances.length * 2);
      instances.forEach((inst, i) => { ig[i * 2] = inst.grow[0]; ig[i * 2 + 1] = inst.grow[1]; });
      geometry.setAttribute('aIGrow', new THREE.InstancedBufferAttribute(ig, 2));
    }
    this.wireMesh = make(this.wireMat);
    this.surfMesh = make(this.surfMat);
    if (this.wireMesh) this.wireMesh.renderOrder = renderOrder + 10;

    // vertex order by grow (for spark emission)
    const g = geometry.attributes.aGrow.array;
    this.order = Array.from(g.keys()).sort((a, b) => g[a] - g[b]);
    this.sortedGrow = Float32Array.from(this.order.map((i) => g[i]));
    this.lastWireFront = -1;
    this.wireFront = -1;
    this.surfFront = -1;
  }

  front(t, [a, b]) {
    if (t <= a) return -FRONT_PAD;
    if (t >= b) return this.growMax + FRONT_PAD * 2;
    return -FRONT_PAD + (this.growMax + FRONT_PAD * 3) * easeInOutSine(remap(t, a, b));
  }

  update(t) {
    this.lastWireFront = this.wireFront;
    this.wireFront = this.front(t, this.wire);
    this.surfFront = this.front(t, this.surf);
    const fadeA = 1 - remap(t, this.fade[0], this.fade[1]);
    if (this.wireMat) {
      this.wireMat.uniforms.uFront.value = this.wireFront;
      this.wireMat.uniforms.uAlpha.value = fadeA;
      this.wireMesh.visible = (this.wireFront > -FRONT_PAD && fadeA > 0.002) || this.wireMat.uniforms.uBlueprint.value > 0.01;
    }
    if (this.surfMat) {
      this.surfMat.uniforms.uFront.value = this.surfFront;
      this.surfMesh.visible = this.surfFront > -FRONT_PAD;
    }
  }

  setInstanceMatrix(i, m) {
    for (const mesh of [this.wireMesh, this.surfMesh]) if (mesh) mesh.setMatrixAt(i, m);
  }
  commitInstances() {
    for (const mesh of [this.wireMesh, this.surfMesh]) if (mesh) mesh.instanceMatrix.needsUpdate = true;
  }

  // Pick a world-space point near the current wire front (for sparks).
  sampleFront(out, rand) {
    const f = this.wireFront;
    if (this.instances) {
      // choose an instance whose grow range covers the front
      const n = this.instances.length;
      for (let tries = 0; tries < 6; tries++) {
        const i = Math.floor(rand() * n);
        const [o, s] = this.instances[i].grow;
        if (f < o || f > o + s) continue;
        const local = (f - o) / s;
        if (!this._pickLocal(local, out, rand)) return false;
        const mesh = this.wireMesh || this.surfMesh;
        mesh.getMatrixAt(i, _m);
        out.applyMatrix4(_m).applyMatrix4(mesh.matrixWorld);
        return true;
      }
      return false;
    }
    if (f < 0 || f > this.growMax) return false;
    if (!this._pickLocal(f, out, rand)) return false;
    out.applyMatrix4((this.wireMesh || this.surfMesh).matrixWorld);
    return true;
  }

  _pickLocal(f, out, rand) {
    const sg = this.sortedGrow;
    let lo = 0, hi = sg.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sg[mid] < f - 0.03) lo = mid + 1; else hi = mid; }
    let lo2 = lo, hi2 = sg.length;
    while (lo2 < hi2) { const mid = (lo2 + hi2) >> 1; if (sg[mid] <= f) lo2 = mid + 1; else hi2 = mid; }
    if (lo2 <= lo) return false;
    const vi = this.order[lo + Math.floor(rand() * (lo2 - lo))];
    const p = this.geometry.attributes.position.array;
    out.set(p[vi * 3], p[vi * 3 + 1], p[vi * 3 + 2]);
    return true;
  }

  vertexCount() {
    const n = this.geometry.attributes.position.count;
    return this.instances ? n * this.instances.length : n;
  }

  dispose() {
    for (const mesh of [this.wireMesh, this.surfMesh]) {
      if (!mesh) continue;
      mesh.parent?.remove(mesh);
      mesh.material.dispose();
      if (mesh.isInstancedMesh) mesh.dispose();
    }
  }
}

const _m = new THREE.Matrix4();
