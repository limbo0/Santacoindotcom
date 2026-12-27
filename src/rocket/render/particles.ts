import * as THREE from "three";

export interface SparkSpawn {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  birth: number;
  life: number;
  drag: number;
  gravity: number;
  r: number;
  g: number;
  b: number;
  size: number;
  trail: number;
  flicker: number;
  fade: number;
  seed: number;
}

const SPARK_VERT = `
attribute vec2 corner;
attribute vec3 aP0;
attribute vec3 aV0;
attribute vec4 aT;
attribute vec4 aC;
attribute vec4 aX;
uniform float uTime;
varying vec2 vCorner;
varying vec3 vColor;
varying float vFade;
varying float vLen;
void main() {
  float age = uTime - aT.x;
  if (age < 0.0 || age > aT.y) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float k = aT.z;
  float g = aT.w;
  float e = exp(-k * age);
  float fk = k > 1e-3 ? (1.0 - e) / k : age;
  vec3 p = aP0 + aV0 * fk;
  vec3 v = aV0 * e;
  if (k > 1e-3) {
    float vt = g / k;
    p.y -= vt * (age - fk);
    v.y -= vt * (1.0 - e);
  } else {
    p.y -= 0.5 * g * age * age;
    v.y -= g * age;
  }
  float u = age / aT.y;
  vec4 a = viewMatrix * vec4(p, 1.0);
  vec4 b = viewMatrix * vec4(p - v * aX.x, 1.0);
  if (b.z > -0.25) b = mix(a, b, clamp((-0.25 - a.z) / max(b.z - a.z, 1e-4), 0.0, 1.0));
  vec2 d = b.xy - a.xy;
  float L = length(d);
  vec2 t = L > 1e-5 ? d / L : vec2(0.0, 1.0);
  vec2 n = vec2(-t.y, t.x);
  float size = aC.w * (1.0 - 0.5 * u);
  vec4 pos = mix(a, b, corner.y);
  pos.xy += n * corner.x * size + t * (corner.y * 2.0 - 1.0) * size;
  gl_Position = projectionMatrix * pos;
  vCorner = corner;
  float fl = aX.y > 0.0 ? mix(1.0, step(0.45, fract(sin((uTime + aX.w) * aX.y) * 43758.5453)), 0.75) : 1.0;
  float spread = length(p - aP0);
  float settle = aT.z > 0.0 ? clamp(spread / 0.9, 0.12, 1.0) : 1.0;
  vFade = pow(max(0.0, 1.0 - u), aX.z) * fl * settle * smoothstep(0.5, 2.5, -a.z);
  vLen = L / max(size, 1e-4);
  vColor = aC.rgb;
}
`;

const SPARK_FRAG = `
varying vec2 vCorner;
varying vec3 vColor;
varying float vFade;
varying float vLen;
void main() {
  float sAlong = vCorner.y * (vLen + 2.0) - 1.0;
  float dAlong = sAlong < 0.0 ? -sAlong : max(0.0, sAlong - vLen);
  float w = 1.0 - clamp(sAlong / max(vLen, 0.001), 0.0, 1.0);
  float taper = mix(1.0, mix(0.28, 1.0, w), step(0.5, vLen));
  float d = length(vec2(vCorner.x / taper, dAlong));
  float core = smoothstep(1.0, 0.15, d);
  float a = core * core * mix(1.0, 0.15 + 0.85 * pow(w, 1.6), step(0.5, vLen));
  gl_FragColor = vec4(vColor * a * vFade, 1.0);
}
`;

const SMOKE_VERT = `
attribute vec2 corner;
attribute vec3 aP0;
attribute vec3 aV0;
attribute vec4 aT;
attribute vec4 aC;
attribute vec4 aX;
uniform float uTime;
uniform float uSpan;
uniform float uNear;
varying vec2 vUv;
varying vec3 vFlash;
varying float vAlpha;
varying float vSeed;
varying float vAge;
void main() {
  float age = uTime - aT.x;
  if (age < 0.0 || age > aT.y) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float k = aT.z;
  float e = exp(-k * age);
  float fk = (1.0 - e) / max(k, 1e-3);
  vec3 p = aP0 + aV0 * fk;
  p.y += aT.w * age;
  float u = age / aT.y;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float size = min(aC.w * (1.0 + aX.x * age), uSpan * max(-mv.z, 0.0));
  float alpha = aX.y * smoothstep(0.0, 0.08, u) * pow(1.0 - u, 1.3) * smoothstep(0.8, uNear, -mv.z);
  if (alpha < 0.004) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float ang = aX.w * 6.28 + age * (aX.w - 0.5) * 0.6;
  mat2 R = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
  vec2 q = vec2(corner.x, corner.y * 2.0 - 1.0);
  mv.xy += R * q * size;
  gl_Position = projectionMatrix * mv;
  vUv = q * 0.5 + 0.5;
  vAlpha = alpha;
  vFlash = aC.rgb * exp(-age * aX.z);
  vSeed = aX.w;
  vAge = age;
}
`;

const SMOKE_FRAG = `
uniform sampler2D uNoise;
uniform vec3 uAmbient;
varying vec2 vUv;
varying vec3 vFlash;
varying float vAlpha;
varying float vSeed;
varying float vAge;
void main() {
  vec2 q = vUv - 0.5;
  float r = length(q) * 2.0;
  float n = texture2D(uNoise, vUv * 0.7 + vec2(vSeed * 3.1, vSeed * 1.7) + vAge * 0.02).r;
  float m = smoothstep(1.0, 0.25, r + (n - 0.5) * 0.7) * smoothstep(1.0, 0.55, r);
  float a = m * vAlpha;
  vec3 c = uAmbient * (0.6 + 0.6 * n) + vFlash * (0.5 + n);
  gl_FragColor = vec4(c * a, a);
}
`;

function makeGeometry(capacity: number) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("corner", new THREE.Float32BufferAttribute([-1, 0, 1, 0, 1, 1, -1, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const mk = (n: number) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * n), n);
    a.setUsage(THREE.DynamicDrawUsage);
    return a;
  };
  const attrs = { aP0: mk(3), aV0: mk(3), aT: mk(4), aC: mk(4), aX: mk(4) };
  for (const [k, v] of Object.entries(attrs)) g.setAttribute(k, v);
  const t = attrs.aT.array as Float32Array;
  for (let i = 0; i < capacity; i++) t[i * 4] = -1e9;
  g.instanceCount = capacity;
  return { g, attrs };
}

export class SparkSystem {
  readonly mesh: THREE.Mesh;
  readonly capacity: number;
  private cursor = 0;
  private attrs: ReturnType<typeof makeGeometry>["attrs"];
  private dirty0 = Infinity;
  private dirty1 = -1;
  readonly material: THREE.ShaderMaterial;

  constructor(capacity: number, time: { value: number }) {
    this.capacity = capacity;
    const { g, attrs } = makeGeometry(capacity);
    this.attrs = attrs;
    this.material = new THREE.ShaderMaterial({
      uniforms: { uTime: time },
      vertexShader: SPARK_VERT,
      fragmentShader: SPARK_FRAG,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  spawn(s: SparkSpawn) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    const A = this.attrs;
    (A.aP0.array as Float32Array).set([s.x, s.y, s.z], i * 3);
    (A.aV0.array as Float32Array).set([s.vx, s.vy, s.vz], i * 3);
    (A.aT.array as Float32Array).set([s.birth, s.life, s.drag, s.gravity], i * 4);
    (A.aC.array as Float32Array).set([s.r, s.g, s.b, s.size], i * 4);
    (A.aX.array as Float32Array).set([s.trail, s.flicker, s.fade, s.seed], i * 4);
    if (i < this.dirty0) this.dirty0 = i;
    if (i > this.dirty1) this.dirty1 = i;
  }

  flush() {
    if (this.dirty1 < 0) return;
    const a = this.dirty0;
    const b = this.dirty1;
    for (const [name, attr] of Object.entries(this.attrs)) {
      const n = name === "aP0" || name === "aV0" ? 3 : 4;
      attr.clearUpdateRanges();
      attr.addUpdateRange(a * n, (b - a + 1) * n);
      attr.needsUpdate = true;
    }
    this.dirty0 = Infinity;
    this.dirty1 = -1;
  }
}

export interface SmokeSpawn {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  birth: number;
  life: number;
  drag: number;
  rise: number;
  flashR: number;
  flashG: number;
  flashB: number;
  size: number;
  growth: number;
  opacity: number;
  flashDecay: number;
  seed: number;
}

function noiseTexture(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const img = g.createImageData(S, S);
  const grid = (f: number) => {
    const n = f + 1;
    const v: number[] = [];
    for (let i = 0; i < n * n; i++) v.push(Math.random());
    return (x: number, y: number) => {
      const gx = (x / S) * f;
      const gy = (y / S) * f;
      const x0 = Math.floor(gx) % f;
      const y0 = Math.floor(gy) % f;
      const x1 = (x0 + 1) % f;
      const y1 = (y0 + 1) % f;
      const tx = gx - Math.floor(gx);
      const ty = gy - Math.floor(gy);
      const sx = tx * tx * (3 - 2 * tx);
      const sy = ty * ty * (3 - 2 * ty);
      const a = v[y0 * n + x0];
      const b = v[y0 * n + x1];
      const cc = v[y1 * n + x0];
      const d = v[y1 * n + x1];
      return a + (b - a) * sx + (cc - a) * sy + (a - b - cc + d) * sx * sy;
    };
  };
  const octaves = [grid(4), grid(8), grid(16), grid(32)];
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let v = 0;
      let amp = 0.5;
      for (const o of octaves) {
        v += o(x, y) * amp;
        amp *= 0.5;
      }
      const i = (y * S + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(Math.min(1, v / 0.94) * 255);
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

export class SmokeSystem {
  readonly mesh: THREE.Mesh;
  readonly capacity: number;
  private cursor = 0;
  private attrs: ReturnType<typeof makeGeometry>["attrs"];
  private dirty0 = Infinity;
  private dirty1 = -1;
  readonly material: THREE.ShaderMaterial;

  constructor(capacity: number, time: { value: number }, span = 1e4, near = 3) {
    this.capacity = capacity;
    const { g, attrs } = makeGeometry(capacity);
    this.attrs = attrs;
    this.material = new THREE.ShaderMaterial({
      uniforms: { uTime: time, uSpan: { value: span }, uNear: { value: near }, uNoise: { value: noiseTexture() }, uAmbient: { value: new THREE.Color(0.018, 0.02, 0.028) } },
      vertexShader: SMOKE_VERT,
      fragmentShader: SMOKE_FRAG,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      depthWrite: false,
      transparent: true,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }

  spawn(s: SmokeSpawn) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    const A = this.attrs;
    (A.aP0.array as Float32Array).set([s.x, s.y, s.z], i * 3);
    (A.aV0.array as Float32Array).set([s.vx, s.vy, s.vz], i * 3);
    (A.aT.array as Float32Array).set([s.birth, s.life, s.drag, s.rise], i * 4);
    (A.aC.array as Float32Array).set([s.flashR, s.flashG, s.flashB, s.size], i * 4);
    (A.aX.array as Float32Array).set([s.growth, s.opacity, s.flashDecay, s.seed], i * 4);
    if (i < this.dirty0) this.dirty0 = i;
    if (i > this.dirty1) this.dirty1 = i;
  }

  flush() {
    if (this.dirty1 < 0) return;
    const a = this.dirty0;
    const b = this.dirty1;
    for (const [name, attr] of Object.entries(this.attrs)) {
      const n = name === "aP0" || name === "aV0" ? 3 : 4;
      attr.clearUpdateRanges();
      attr.addUpdateRange(a * n, (b - a + 1) * n);
      attr.needsUpdate = true;
    }
    this.dirty0 = Infinity;
    this.dirty1 = -1;
  }
}

export function sparkPosition(s: SparkSpawn, age: number, out: THREE.Vector3) {
  const k = s.drag;
  const e = Math.exp(-k * age);
  const fk = k > 1e-3 ? (1 - e) / k : age;
  out.set(s.x + s.vx * fk, s.y + s.vy * fk, s.z + s.vz * fk);
  if (k > 1e-3) out.y -= (s.gravity / k) * (age - fk);
  else out.y -= 0.5 * s.gravity * age * age;
  return out;
}
