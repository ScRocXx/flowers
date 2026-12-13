// Shaders: every part is drawn twice from the same geometry.
//   wire  — additive glowing grid lines that sweep in along aGrow (the "blueprint")
//   surf  — the painted, lit surface that prints in behind it (discard-based, so depth stays correct)
// Lighting is camera-relative (key + back rim) so the specimen always looks lit like a product shot.
import * as THREE from 'three';

// Shared uniforms: one object, referenced by every material.
export const shared = {
  uTime: { value: 0 },
  uKeyDir: { value: new THREE.Vector3(-0.4, 0.8, 0.5).normalize() },
  uKeyCol: { value: new THREE.Color(1.0, 0.97, 0.94).multiplyScalar(1.15) },
  uRimDir: { value: new THREE.Vector3(0.6, 0.3, -0.8).normalize() },
  uRimCol: { value: new THREE.Color(0.75, 0.82, 1.0).multiplyScalar(0.9) },
  uFillDir: { value: new THREE.Vector3(0.7, -0.1, 0.6).normalize() },
  uFillCol: { value: new THREE.Color(1.0, 0.85, 0.9).multiplyScalar(0.22) },
  uAmbTop: { value: new THREE.Color(0.16, 0.17, 0.2) },
  uAmbBot: { value: new THREE.Color(0.03, 0.03, 0.035) },
  uBlueprint: { value: 0 },
  uPR: { value: 1 },
};

export const GLSL_NOISE = /* glsl */ `
float hash1(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float hash1(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
vec2 hash2(vec2 p){ return vec2(hash1(p), hash1(p + 17.31)); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash1(i), hash1(i+vec2(1,0)), u.x), mix(hash1(i+vec2(0,1)), hash1(i+vec2(1,1)), u.x), u.y);
}
float vnoise(vec3 p){
  vec3 i = floor(p), f = fract(p); vec3 u = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash1(i), hash1(i+vec3(1,0,0)), u.x), mix(hash1(i+vec3(0,1,0)), hash1(i+vec3(1,1,0)), u.x), u.y),
             mix(mix(hash1(i+vec3(0,0,1)), hash1(i+vec3(1,0,1)), u.x), mix(hash1(i+vec3(0,1,1)), hash1(i+vec3(1,1,1)), u.x), u.y), u.z);
}
float fbm(vec2 p){ float a = 0.5, s = 0.0; for(int i=0;i<4;i++){ s += a*vnoise(p); p = p*2.03 + 7.1; a *= 0.5; } return s; }
float fbm(vec3 p){ float a = 0.5, s = 0.0; for(int i=0;i<4;i++){ s += a*vnoise(p); p = p*2.03 + 7.1; a *= 0.5; } return s; }
// round spots on a jittered grid: returns coverage 0..1. density = fraction of cells with a spot
float spots(vec2 p, float density, float rmin, float rmax){
  vec2 i = floor(p), f = fract(p); float m = 0.0;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec2 n = vec2(x,y); vec2 c = i + n;
    if (hash1(c + 3.7) > density) continue;
    vec2 o = 0.2 + 0.6*hash2(c);
    float r = mix(rmin, rmax, hash1(c + 11.3));
    float d = length(n + o - f);
    m = max(m, 1.0 - smoothstep(r*0.55, r, d));
  }
  return m;
}
// distance to the nearest cell point (for cell / pore patterns)
float cells(vec2 p){
  vec2 i = floor(p), f = fract(p); float d = 8.0;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 n = vec2(x,y); d = min(d, length(n + hash2(i+n) - f)); }
  return d;
}
`;

const VERT = /* glsl */ `
attribute float aGrow;
attribute vec2 aPhys;
#ifdef INST_GROW
attribute vec2 aIGrow;
#endif
varying vec2 vUv;
varying vec2 vPhys;
varying float vGrow;
varying vec3 vWN;
varying vec3 vWP;
varying vec3 vLocal;
#ifdef INST_GROW
varying float vInst;
#endif
void main(){
  vUv = uv; vPhys = aPhys; vLocal = position;
  float g = aGrow;
  #ifdef INST_GROW
    g = aIGrow.x + aIGrow.y * aGrow;
    vInst = aIGrow.x;
  #endif
  vGrow = g;
  vec4 p = vec4(position, 1.0);
  vec3 n = normal;
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
    n = mat3(instanceMatrix) * n;
  #endif
  vec4 wp = modelMatrix * p;
  vWP = wp.xyz;
  vWN = normalize(mat3(modelMatrix) * n);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const VARY = /* glsl */ `
varying vec2 vUv; varying vec2 vPhys; varying float vGrow; varying vec3 vWN; varying vec3 vWP; varying vec3 vLocal;
#ifdef INST_GROW
varying float vInst;
#endif
`;

/* ------------------------------- wire ------------------------------- */
export function wireMaterial({ color = '#9effa0', grid = [8, 16], glow = 1, frontK = 28, fill = 0.012, nodes = 1, instGrow = false } = {}) {
  const m = new THREE.ShaderMaterial({
    defines: instGrow ? { INST_GROW: '' } : {},
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uFront: { value: -1 },
      uAlpha: { value: 1 },
      uGrid: { value: new THREE.Vector2(grid[0], grid[1]) },
      uGlow: { value: glow },
      uFrontK: { value: frontK },
      uFill: { value: fill },
      uNodes: { value: nodes },
      uBlueprint: shared.uBlueprint,
    },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uFront, uAlpha, uGlow, uFrontK, uFill, uNodes, uBlueprint; uniform vec2 uGrid;
      ${VARY}
      void main(){
        float alpha = max(uAlpha, uBlueprint * 0.3);
        float k = uFront - vGrow;
        if (uBlueprint > 0.5) k = max(k, 1.0);
        if (k < 0.0 || alpha < 0.003) discard;
        vec2 g = vUv * uGrid;
        vec2 fw = max(fwidth(g), vec2(1e-4));
        vec2 d = abs(fract(g + 0.5) - 0.5) / fw;
        vec2 l = 1.0 - clamp(d - 0.35, 0.0, 1.0);
        l *= clamp(1.6 - fw * 2.2, 0.0, 1.0);           // fade lines that get denser than the pixels
        float line = max(l.x, l.y);
        float node = l.x * l.y;
        vec3 V = normalize(cameraPosition - vWP);
        float fres = 1.0 - abs(dot(normalize(vWN), V));
        float front = exp(-k * uFrontK);
        float a = line * (0.55 + 0.45 * fres) + node * 1.2 * uNodes + pow(fres, 4.0) * 0.06 + uFill;
        vec3 col = uColor * a * (0.75 + front * 1.6) * uGlow;
        col += vec3(1.0) * front * (line + 0.05) * 0.7;
        gl_FragColor = vec4(col * alpha, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  return m;
}

/* ------------------------------ surface ------------------------------ */
// `shade` is GLSL that fills a Surf struct. Available: vUv, vPhys, vGrow, vLocal, vWP, s.N, s.V, s.back.
export function surfaceMaterial({ shade, uniforms = {}, edge = '#ffffff', edgeK = 34, frontNoise = 0.04, instGrow = false, sss = 0.5, extraDefines = {} } = {}) {
  const u = {
    uFront: { value: -1 },
    uEdge: { value: new THREE.Color(edge) },
    uEdgeK: { value: edgeK },
    uFrontNoise: { value: frontNoise },
    uSSS: { value: sss },
    uFade: { value: 1 },
  };
  for (const k of ['uTime', 'uKeyDir', 'uKeyCol', 'uRimDir', 'uRimCol', 'uFillDir', 'uFillCol', 'uAmbTop', 'uAmbBot']) u[k] = shared[k];
  for (const [k, v] of Object.entries(uniforms)) {
    u[k] = { value: typeof v === 'string' ? new THREE.Color(v) : v };
  }
  const decl = Object.entries(uniforms).map(([k, v]) => {
    const t = typeof v === 'string' || v?.isColor ? 'vec3' : v?.isVector2 ? 'vec2' : v?.isVector3 ? 'vec3' : v?.isVector4 ? 'vec4' : 'float';
    return `uniform ${t} ${k};`;
  }).join('\n');

  return new THREE.ShaderMaterial({
    defines: { ...(instGrow ? { INST_GROW: '' } : {}), ...extraDefines },
    uniforms: u,
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      uniform float uFront, uEdgeK, uFrontNoise, uSSS, uTime, uFade;
      uniform vec3 uEdge, uKeyDir, uKeyCol, uRimDir, uRimCol, uFillDir, uFillCol, uAmbTop, uAmbBot;
      ${decl}
      ${VARY}
      ${GLSL_NOISE}
      struct Surf { vec3 albedo; vec3 sss; float spec; float shin; float sheen; vec3 sheenCol; vec3 emissive; vec3 N; vec3 V; bool back; float ao; };
      void shade(inout Surf s){
        ${shade}
      }
      void main(){
        float nz = vnoise(vPhys * 22.0 + vGrow * 3.0);
        float k = uFront - vGrow - uFrontNoise * (nz - 0.5);
        if (k < 0.0) discard;
        Surf s;
        s.N = normalize(vWN);
        s.V = normalize(cameraPosition - vWP);
        s.back = !gl_FrontFacing;
        if (s.back) s.N = -s.N;
        s.albedo = vec3(0.8); s.sss = vec3(0.0); s.spec = 0.2; s.shin = 32.0; s.sheen = 0.0; s.sheenCol = vec3(1.0); s.emissive = vec3(0.0); s.ao = 1.0;
        shade(s);
        vec3 N = s.N, V = s.V;
        float hemi = N.y * 0.5 + 0.5;
        vec3 col = s.albedo * mix(uAmbBot, uAmbTop, hemi) * s.ao;
        // key: half wrapped diffuse
        float ndl = dot(N, uKeyDir);
        col += s.albedo * uKeyCol * mix(max(ndl, 0.0), max((ndl + 0.45) / 1.45, 0.0), 0.5) * mix(0.6, 1.0, s.ao);
        // transmission through thin tissue (light arriving from the other side)
        col += s.sss * uKeyCol * max(-ndl, 0.0) * uSSS;
        col += s.sss * uKeyCol * pow(max(dot(V, -uKeyDir), 0.0), 3.0) * uSSS * 0.6;
        // fill
        col += s.albedo * uFillCol * max(dot(N, uFillDir), 0.0);
        // back rim
        float ndl2 = dot(N, uRimDir);
        col += s.albedo * uRimCol * max(ndl2, 0.0) * 0.55;
        col += s.sss * uRimCol * max(-ndl2, 0.0) * uSSS * 1.2;
        // specular
        vec3 H = normalize(uKeyDir + V);
        col += uKeyCol * s.spec * pow(max(dot(N, H), 0.0), s.shin);
        vec3 H2 = normalize(uRimDir + V);
        col += uRimCol * s.spec * 0.8 * pow(max(dot(N, H2), 0.0), s.shin * 0.7);
        // sheen at grazing angles (velvet, waxy blooms)
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        col += s.sheenCol * fres * s.sheen;
        col += s.emissive;
        // print-head glow at the reveal front
        col += uEdge * exp(-k * uEdgeK) * 1.8;
        gl_FragColor = vec4(col * uFade, 1.0);
      }
    `,
    side: THREE.DoubleSide,
  });
}

/* ------------------------------ points ------------------------------ */
export function pointsMaterial({ vertex, uniforms = {} } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uPR: shared.uPR, uScale: { value: 22 }, ...uniforms },
    vertexShader: vertex,
    fragmentShader: /* glsl */ `
      varying vec3 vColor; varying float vAlpha;
      void main(){
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float a = exp(-d * d * 5.0) * 0.7 + (1.0 - smoothstep(0.0, 0.32, d)) * 0.9;
        gl_FragColor = vec4(vColor * a * vAlpha, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}
