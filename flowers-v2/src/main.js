import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { shared } from './engine/materials.js';
import { Sparks } from './engine/particles.js';
import { Specimen } from './engine/specimen.js';
import { clamp, lerp } from './engine/util.js';
import { HUD } from './hud.js';

import lily from './species/lily.js';
import lotus from './species/lotus.js';
import rose from './species/rose.js';
import sunflower from './species/sunflower.js';
import sakura from './species/sakura.js';

const SPECIES = [lily, lotus, rose, sunflower, sakura];
const params = new URLSearchParams(location.search);

/* ---------------------------- renderer ---------------------------- */
const canvas = document.getElementById('gl');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('capture') });
} catch (e) {
  document.getElementById('fail').hidden = false;
  throw e;
}
const maxPR = parseFloat(params.get('pr') || '2');
let pixelRatio = Math.min(window.devicePixelRatio || 1, maxPR);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.setClearColor(0x000000, 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.05, 200);
camera.position.set(0, 3, 10);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = false;
controls.rotateSpeed = 0.6;
controls.zoomSpeed = 0.7;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.45;
controls.minPolarAngle = 0.25;
controls.maxPolarAngle = Math.PI * 0.62;

/* -------------------------- post-processing -------------------------- */
const rt = new THREE.WebGLRenderTarget(innerWidth * pixelRatio, innerHeight * pixelRatio, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.setPixelRatio(pixelRatio);
composer.setSize(innerWidth, innerHeight);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.85, 0.55, 0.92);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(innerWidth, innerHeight) }, uGrain: { value: 0.022 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime, uGrain; uniform vec2 uRes; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y;
      float vig = smoothstep(1.25, 0.2, length(q));
      c *= mix(0.5, 1.0, vig);
      float n = fract(sin(dot(floor(vUv * uRes) + fract(uTime) * 91.7, vec2(12.9898, 78.233))) * 43758.5453);
      c += (n - 0.5) * uGrain;
      gl_FragColor = vec4(c, 1.0);
    }`,
});
composer.addPass(grade);

const sparks = new Sparks(scene);

/* ------------------------------ state ------------------------------ */
const state = {
  index: clamp(parseInt(params.get('s') || '1', 10) - 1, 0, SPECIES.length - 1),
  specimen: null,
  t: 0,
  life: 0,
  playing: true,
  speed: parseFloat(params.get('speed') || '1'),
  rewinding: false,
  pending: -1,
  scrubbing: false,
  blueprint: 0,
  blueprintTarget: 0,
  frameTarget: new THREE.Vector3(),
  frameDist: 10,
  framing: 0,
  lastInteract: -1e9,
};

const hud = new HUD(SPECIES, {
  onSelect: (i) => switchTo(i),
  onScrub: (k, phase) => {
    if (!state.specimen || state.rewinding) return;
    state.scrubbing = phase !== 'end';
    state.t = k * state.specimen.def.duration;
  },
});

function load(i) {
  if (state.specimen) state.specimen.dispose();
  sparks.clear();
  const def = SPECIES[i];
  state.index = i;
  state.specimen = new Specimen(def, { scene, renderer, camera });
  state.t = 0;
  hud.setSpecimen(def, i, state.specimen.vertexCount);
  applyLook(def);
  frameCamera(def, true);
  history.replaceState(null, '', `?s=${i + 1}${params.has('pr') ? `&pr=${params.get('pr')}` : ''}`);
}

function applyLook(def) {
  const L = def.look || {};
  bloom.strength = L.bloom ?? 0.55;
  bloom.radius = L.bloomRadius ?? 0.55;
  bloom.threshold = L.threshold ?? 1.0;
  renderer.toneMappingExposure = L.exposure ?? 1.0;
  document.documentElement.style.setProperty('--accent', def.accent || '#ff8fb8');
}

function frameCamera(def, snap) {
  const c = def.camera;
  state.frameTarget.set(...c.target);
  const aspect = innerWidth / innerHeight;
  state.frameDist = c.dist * (aspect < 1 ? Math.pow(1 / aspect, 0.72) : 1);
  state.framing = 1;
  if (snap) {
    const el = (c.elev ?? 8) * Math.PI / 180, az = (c.az ?? 0) * Math.PI / 180;
    controls.target.copy(state.frameTarget);
    camera.position.set(
      state.frameTarget.x + Math.sin(az) * Math.cos(el) * state.frameDist * 1.08,
      state.frameTarget.y + Math.sin(el) * state.frameDist * 1.08,
      state.frameTarget.z + Math.cos(az) * Math.cos(el) * state.frameDist * 1.08,
    );
  }
}

function switchTo(i) {
  i = (i + SPECIES.length) % SPECIES.length;
  if (state.rewinding) { state.pending = i; return; }
  if (i === state.index && !state.rewinding) { regrow(); return; }
  state.pending = i;
  state.rewinding = true;
  state.playing = true;
  hud.select(i);
}

function regrow() {
  state.pending = state.index;
  state.rewinding = true;
  state.playing = true;
}

/* ------------------------------ input ------------------------------ */
controls.addEventListener('start', () => { state.lastInteract = performance.now(); controls.autoRotate = false; state.framing = 0; });
controls.addEventListener('end', () => { state.lastInteract = performance.now(); });
canvas.addEventListener('dblclick', regrow);
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key;
  if (k === ' ') { state.playing = !state.playing; hud.flash(state.playing ? 'play' : 'paused'); e.preventDefault(); }
  else if (k === 'ArrowRight') switchTo(state.index + 1);
  else if (k === 'ArrowLeft') switchTo(state.index - 1);
  else if (k === 'r' || k === 'R') regrow();
  else if (k === 'b' || k === 'B') { state.blueprintTarget = state.blueprintTarget ? 0 : 1; hud.flash(state.blueprintTarget ? 'blueprint on' : 'blueprint off'); }
  else if (k >= '1' && k <= String(SPECIES.length)) switchTo(parseInt(k, 10) - 1);
});

function onResize() {
  const w = innerWidth, h = innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  grade.uniforms.uRes.value.set(w, h);
  shared.uPR.value = pixelRatio * (h / 900);
  if (state.specimen) frameCamera(state.specimen.def, false);
}
addEventListener('resize', onResize);

/* --------------------------- lights follow the camera --------------------------- */
const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _b = new THREE.Vector3();
function updateLights() {
  camera.matrixWorld.extractBasis(_r, _u, _b);
  const L = state.specimen?.def.look || {};
  const key = L.key || [-0.55, 0.75, 0.5];
  const rim = L.rim || [0.55, 0.4, -0.75];
  const fill = L.fill || [0.75, -0.1, 0.6];
  const mix = (o, v) => o.set(0, 0, 0).addScaledVector(_r, v[0]).addScaledVector(_u, v[1]).addScaledVector(_b, v[2]).normalize();
  mix(shared.uKeyDir.value, key);
  mix(shared.uRimDir.value, rim);
  mix(shared.uFillDir.value, fill);
}

/* ------------------------------ loop ------------------------------ */
let last = performance.now();
let fps = 60;
function tick(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  fps = lerp(fps, 1 / Math.max(dt, 1e-3), 0.05);
  step(dt);
  composer.render();
  requestAnimationFrame(tick);
}

function step(dt) {
  const sp = state.specimen;
  let dtSpec = 0;
  if (state.rewinding) {
    const rate = Math.max(sp.def.duration, 6) / 1.1;
    state.t = Math.min(state.t, sp.def.duration + 0.5) - dt * rate;
    if (state.t <= 0) {
      state.rewinding = false;
      const i = state.pending; state.pending = -1;
      if (i !== state.index) load(i); else { state.t = 0; sparks.clear(); frameCamera(sp.def, false); }
    }
  } else if (state.playing && !state.scrubbing) {
    dtSpec = dt * state.speed;
    state.t += dtSpec;
  }
  if (state.scrubbing) dtSpec = 1 / 60;
  if (state.playing) state.life += dt;

  shared.uTime.value = state.life;
  grade.uniforms.uTime.value = state.life;
  state.blueprint = lerp(state.blueprint, state.blueprintTarget, 1 - Math.exp(-dt * 6));
  shared.uBlueprint.value = state.blueprint > 0.02 ? state.blueprint : 0;

  // camera framing ease after a load / regrow, until the user takes over
  if (state.framing > 0) {
    controls.target.lerp(state.frameTarget, 1 - Math.exp(-dt * 2.2));
    const off = camera.position.clone().sub(controls.target);
    off.setLength(lerp(off.length(), state.frameDist, 1 - Math.exp(-dt * 2.2)));
    camera.position.copy(controls.target).add(off);
    state.framing = Math.max(0, state.framing - dt * 0.35);
  }
  if (!controls.autoRotate && performance.now() - state.lastInteract > 6000) controls.autoRotate = true;
  controls.update(dt);
  updateLights();

  const s = state.specimen;
  s.update(Math.max(0, state.t), state.life, dtSpec);
  s.emitSparks(sparks, state.rewinding ? 0 : dtSpec);
  sparks.update(state.playing ? dt : 0);
  hud.update(Math.max(0, state.t), s.def, fps, state.playing);
}

/* ------------------------------ boot ------------------------------ */
shared.uPR.value = pixelRatio * (innerHeight / 900);
load(state.index);
if (params.has('t')) state.t = parseFloat(params.get('t'));
if (params.has('paused')) state.playing = false;
requestAnimationFrame(tick);
setTimeout(() => document.getElementById('h-hint').classList.add('gone'), 9000);

// hooks for automated checks
window.__fv2 = {
  state, scene, camera, controls, renderer, composer, SPECIES, bloom,
  seek(i, t, { az, elev, dist, ty } = {}) {
    if (i !== state.index) load(i);
    state.rewinding = false;
    state.playing = false;
    state.t = t;
    state.life = t;
    const c = state.specimen.def.camera;
    controls.autoRotate = false;
    state.framing = 0;
    const tgt = new THREE.Vector3(...c.target);
    if (ty !== undefined) tgt.y = ty;
    const d = dist ?? state.frameDist;
    const e = (elev ?? c.elev ?? 8) * Math.PI / 180, a = (az ?? c.az ?? 0) * Math.PI / 180;
    controls.target.copy(tgt);
    camera.position.set(tgt.x + Math.sin(a) * Math.cos(e) * d, tgt.y + Math.sin(e) * d, tgt.z + Math.cos(a) * Math.cos(e) * d);
    controls.update(0);
    // run a few sim steps so sparks exist near the fronts
    state.t = Math.max(0, t - 0.5);
    for (let k = 0; k < 30; k++) { state.t += 0.5 / 30; step(0); state.specimen.emitSparks(sparks, 1 / 60); sparks.update(1 / 60); }
    state.t = t;
    step(0);
    composer.render();
    return true;
  },
};
