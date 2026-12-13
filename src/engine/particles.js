// Three kinds of light-dust:
//   Motes   — ambient floating specks around the specimen (GPU, time-driven)
//   Seekers — particles that fly in and assemble into the structure as it compiles (GPU, scrubbable)
//   Sparks  — embers thrown off the build front (CPU pool)
import * as THREE from 'three';
import { pointsMaterial, shared } from './materials.js';
import { rng } from './util.js';

export class Motes {
  constructor(parent, { count = 220, center = [0, 2.5, 0], box = [2.6, 3.2, 2.6], color = '#fff2e8', seed = 7 } = {}) {
    const r = rng(seed);
    const base = new Float32Array(count * 3), rand = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      // denser near the centre axis
      const a = r() * Math.PI * 2, d = Math.pow(r(), 0.7);
      base[i * 3] = Math.cos(a) * d * box[0];
      base[i * 3 + 1] = (r() * 2 - 1) * box[1];
      base[i * 3 + 2] = Math.sin(a) * d * box[2];
      rand[i * 4] = r(); rand[i * 4 + 1] = 0.3 + r() * 0.9;
      rand[i * 4 + 2] = r() < 0.08 ? 5 + r() * 4 : 1.2 + r() * 2.6;
      rand[i * 4 + 3] = r();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(base, 3));
    g.setAttribute('aRand', new THREE.BufferAttribute(rand, 4));
    this.mat = pointsMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uCenter: { value: new THREE.Vector3(...center) },
        uBox: { value: new THREE.Vector3(...box) },
        uAlpha: { value: 0 },
        uLife: { value: 0 },
      },
      vertex: /* glsl */ `
        attribute vec4 aRand;
        uniform float uTime, uPR, uScale, uAlpha, uLife; uniform vec3 uColor, uCenter, uBox;
        varying vec3 vColor; varying float vAlpha;
        void main(){
          vec3 p = position;
          float t = uLife * aRand.y;
          p.y = mod(position.y + uBox.y + t * 0.18, uBox.y * 2.0) - uBox.y;
          p.x += sin(t * 0.7 + aRand.x * 6.28) * 0.22;
          p.z += cos(t * 0.55 + aRand.x * 4.0) * 0.22;
          float edge = 1.0 - smoothstep(uBox.y * 0.65, uBox.y, abs(p.y));
          p += uCenter;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float tw = 0.45 + 0.55 * sin(uTime * (0.8 + aRand.w * 2.4) + aRand.x * 40.0);
          gl_PointSize = aRand.z * uPR * uScale / -mv.z;
          vColor = uColor;
          vAlpha = tw * edge * uAlpha * (aRand.z > 5.0 ? 0.55 : 0.9);
        }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    parent.add(this.points);
  }
  update(alpha, life) {
    this.mat.uniforms.uAlpha.value = alpha;
    this.mat.uniforms.uLife.value = life;
  }
  dispose() {
    this.points.parent?.remove(this.points);
    this.points.geometry.dispose();
    this.mat.dispose();
  }
}

export class Seekers {
  constructor(parent, items) {
    const n = items.length;
    const start = new Float32Array(n * 3), target = new Float32Array(n * 3), times = new Float32Array(n * 2);
    const color = new Float32Array(n * 3), size = new Float32Array(n);
    items.forEach((it, i) => {
      start.set(it.start, i * 3);
      target.set(it.target, i * 3);
      times[i * 2] = it.t0; times[i * 2 + 1] = it.t1;
      color.set(it.color, i * 3);
      size[i] = it.size;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(target, 3));
    g.setAttribute('aStart', new THREE.BufferAttribute(start, 3));
    g.setAttribute('aTimes', new THREE.BufferAttribute(times, 2));
    g.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    this.mat = pointsMaterial({
      uniforms: { uT: { value: 0 } },
      vertex: /* glsl */ `
        attribute vec3 aStart; attribute vec2 aTimes; attribute vec3 aColor; attribute float aSize;
        uniform float uT, uPR, uScale, uTime;
        varying vec3 vColor; varying float vAlpha;
        void main(){
          float k = clamp((uT - aTimes.x) / (aTimes.y - aTimes.x), 0.0, 1.0);
          float e = 1.0 - pow(1.0 - k, 3.0);
          vec3 p = mix(aStart, position, e);
          float sw = (1.0 - e);
          p += sw * vec3(sin(k * 7.0 + aStart.y * 3.0), cos(k * 5.0 + aStart.x * 2.0), sin(k * 6.0 + aStart.z)) * 0.18;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float a = smoothstep(0.0, 0.18, k) * (1.0 - smoothstep(aTimes.y, aTimes.y + 0.5, uT));
          a += exp(-abs(uT - aTimes.y) * 9.0) * 1.4 * step(aTimes.x, uT);
          if (uT < aTimes.x) a = 0.0;
          gl_PointSize = aSize * uPR * uScale / -mv.z * (1.0 + exp(-abs(uT - aTimes.y) * 9.0) * 0.8);
          vColor = aColor;
          vAlpha = a;
        }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    parent.add(this.points);
  }
  update(t) { this.mat.uniforms.uT.value = t; }
  dispose() {
    this.points.parent?.remove(this.points);
    this.points.geometry.dispose();
    this.mat.dispose();
  }
}

export class Sparks {
  constructor(scene, count = 1600) {
    this.n = count;
    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.max = new Float32Array(count).fill(1);
    this.size = new Float32Array(count);
    this.alpha = new Float32Array(count);
    this.head = 0;
    this.r = rng(99);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = pointsMaterial({
      vertex: /* glsl */ `
        attribute vec3 aColor; attribute float aSize; attribute float aAlpha;
        uniform float uPR, uScale;
        varying vec3 vColor; varying float vAlpha;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uPR * uScale / -mv.z;
          vColor = aColor; vAlpha = aAlpha;
        }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  emit(p, color, { speed = 0.35, life = 1.2, size = 2.2, up = 0.25 } = {}) {
    const i = this.head; this.head = (this.head + 1) % this.n;
    const r = this.r;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    const a = r() * Math.PI * 2, z = r() * 2 - 1, s = Math.sqrt(1 - z * z) * speed * (0.3 + r());
    this.vel[i * 3] = Math.cos(a) * s; this.vel[i * 3 + 1] = z * speed * 0.6 + up * r(); this.vel[i * 3 + 2] = Math.sin(a) * s;
    this.col[i * 3] = color.r; this.col[i * 3 + 1] = color.g; this.col[i * 3 + 2] = color.b;
    this.max[i] = life * (0.5 + r());
    this.life[i] = this.max[i];
    this.size[i] = size * (0.6 + r() * 0.9);
  }
  update(dt) {
    const drag = Math.exp(-dt * 1.6);
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      this.vel[i * 3] *= drag; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * drag + 0.05 * dt; this.vel[i * 3 + 2] *= drag;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const k = Math.max(0, this.life[i] / this.max[i]);
      this.alpha[i] = k * k * (1.0 + 0.6 * Math.sin(this.life[i] * 30 + i));
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.aAlpha.needsUpdate = a.aColor.needsUpdate = a.aSize.needsUpdate = true;
  }
  clear() { this.life.fill(0); this.alpha.fill(0); }
}

export { shared };
