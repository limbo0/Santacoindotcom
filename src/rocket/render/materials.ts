import * as THREE from "three";
import type { Surface, SurfaceName, TextureBank } from "./textures";

const blackTexture = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
blackTexture.needsUpdate = true;

export const shared = {
  uTime: { value: 0 },
  uSnow: { value: 1 },
  uInterior: { value: 1 },
  uRefl: { value: blackTexture as THREE.Texture },
  uReflMatrix: { value: new THREE.Matrix4() },
  uReflOn: { value: 0 },
  blackTexture,
};

export const NOISE_GLSL = `
float rkHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float rkNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(rkHash(i), rkHash(i + vec3(1, 0, 0)), f.x), mix(rkHash(i + vec3(0, 1, 0)), rkHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(rkHash(i + vec3(0, 0, 1)), rkHash(i + vec3(1, 0, 1)), f.x), mix(rkHash(i + vec3(0, 1, 1)), rkHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float rkFbm(vec3 p) {
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * rkNoise(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return s;
}
`;

const WORLD_VARYINGS_VERT = `
varying vec3 vRkWorld;
varying vec3 vRkNormal;
`;

const WORLD_POS_VERT = `
#include <begin_vertex>
{
  vec4 rkW = vec4(transformed, 1.0);
  vec3 rkN = objectNormal;
  #ifdef USE_INSTANCING
    rkW = instanceMatrix * rkW;
    rkN = mat3(instanceMatrix) * rkN;
  #endif
  vRkWorld = (modelMatrix * rkW).xyz;
  vRkNormal = normalize(mat3(modelMatrix) * rkN);
}
`;

export interface SurfaceOptions {
  surface: SurfaceName | null;
  roughness?: number;
  metalness?: number;
  normalScale?: number;
  variation?: number;
  grime?: number;
  snow?: boolean;
  wet?: "street" | "pavement" | "wall" | null;
  side?: THREE.Side;
  key: string;
}

export function surfaceMaterial(bank: TextureBank, o: SurfaceOptions): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: o.roughness ?? 1,
    metalness: o.metalness ?? 0,
    side: o.side ?? THREE.FrontSide,
  });
  if (o.surface) {
    const ns = o.normalScale ?? 1;
    bank.use(o.surface, (s: Surface) => {
      m.map = s.map;
      m.normalMap = s.normalMap;
      m.normalScale.set(ns, ns);
      m.roughnessMap = s.arm;
      m.metalnessMap = s.arm;
      m.aoMap = s.arm;
      m.aoMapIntensity = 0.85;
    });
  }
  const variation = (o.variation ?? 1).toFixed(3);
  const grime = (o.grime ?? 1).toFixed(3);
  const wet = o.wet ?? "wall";
  if (wet === "street" || wet === "pavement") m.envMapIntensity = 3.5;
  const reflective = wet === "street" || wet === "pavement";
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uSnow = shared.uSnow;
    shader.uniforms.uRefl = shared.uRefl;
    shader.uniforms.uReflMatrix = shared.uReflMatrix;
    shader.uniforms.uReflOn = shared.uReflOn;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${WORLD_VARYINGS_VERT}`)
      .replace("#include <begin_vertex>", WORLD_POS_VERT);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\n${WORLD_VARYINGS_VERT}\nuniform float uTime;\nuniform float uSnow;\nuniform sampler2D uRefl;\nuniform mat4 uReflMatrix;\nuniform float uReflOn;\n${NOISE_GLSL}`,
      )
      .replace(
        "#include <color_fragment>",
 `#include <color_fragment>
        {
          float n1 = rkNoise(vRkWorld * 0.23);
          float n2 = rkNoise(vRkWorld * 1.7 + 3.1);
          float n3 = rkFbm(vRkWorld * 0.08 + 7.3);
          float vertical = step(abs(vRkNormal.y), 0.5);
          diffuseColor.rgb *= mix(1.0 - 0.24 * ${variation}, 1.0 + 0.14 * ${variation}, n1) * mix(0.93, 1.07, n2) * mix(0.82, 1.12, n3 * ${variation} + (1.0 - ${variation}) * 0.6);
          float streak = rkNoise(vec3(vRkWorld.x * 2.3, vRkWorld.y * 0.12, vRkWorld.z * 2.3));
          float streak2 = rkNoise(vec3(vRkWorld.x * 7.1, vRkWorld.y * 0.35, vRkWorld.z * 7.1));
          float stains = smoothstep(0.5, 0.95, streak) * (0.6 + 0.4 * streak2);
          diffuseColor.rgb *= 1.0 - 0.32 * ${grime} * stains * vertical;
          float patchN = rkNoise(floor(vRkWorld * vec3(0.9, 0.7, 0.9)) + 11.0);
          diffuseColor.rgb *= 1.0 - 0.07 * ${grime} * step(0.78, patchN) * vertical;
          diffuseColor.rgb *= mix(1.0 - 0.35 * ${grime}, 1.0, smoothstep(0.0, 1.6, vRkWorld.y));
          diffuseColor.rgb *= mix(0.86, 1.0, smoothstep(2.0, 9.0, vRkWorld.y)) * mix(1.0, 0.9, ${grime} * vertical * smoothstep(14.0, 30.0, vRkWorld.y));
        }`,
      )
      .replace(
        "#include <metalnessmap_fragment>",
 `#include <metalnessmap_fragment>
        float rkWet = 0.0;
        {
          ${
            wet === "street" || wet === "pavement"
              ? `float pud = smoothstep(${wet === "street" ? "0.5, 0.62" : "0.6, 0.7"}, rkFbm(vec3(vRkWorld.x * 0.16, 0.0, vRkWorld.z * 0.16)) + 0.08 * rkNoise(vRkWorld * 2.0));
                 rkWet = pud;
                 diffuseColor.rgb *= mix(0.62, 0.32, pud);
                 roughnessFactor = mix(roughnessFactor * 0.62, 0.09, pud);`
              : `float wetBase = 1.0 - smoothstep(0.0, 0.9, vRkWorld.y);
                 diffuseColor.rgb *= 1.0 - 0.35 * wetBase;
                 roughnessFactor *= 1.0 - 0.45 * wetBase;`
          }
          ${
            o.snow
              ? `float up = smoothstep(0.6, 0.92, vRkNormal.y) * uSnow;
                 float sn = up * smoothstep(0.35, 0.65, rkNoise(vRkWorld * 5.0) * 0.7 + 0.45);
                 diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.81, 0.88), sn);
                 roughnessFactor = mix(roughnessFactor, 0.55, sn);
                 metalnessFactor = mix(metalnessFactor, 0.0, sn);`
              : ""
          }
        }`,
      )
      .replace(
        "#include <normal_fragment_maps>",
 `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, rkWet * 0.92));`,
      )
      .replace(
        "#include <opaque_fragment>",
        reflective
          ? `{
          vec4 rc = uReflMatrix * vec4(vRkWorld, 1.0);
          vec2 ruv = rc.xy / rc.w + (normal.xy - nonPerturbedNormal.xy) * 0.05;
          float cosV = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
          float fr = 0.02 + 0.98 * pow(1.0 - cosV, 5.0);
          vec3 sharp = texture(uRefl, ruv, 0.0).rgb;
          vec3 soft = texture(uRefl, ruv, 3.5).rgb;
          vec3 refl = mix(soft, sharp, rkWet);
          float amount = mix(0.1 + 0.5 * fr, 0.55 + 0.45 * fr, rkWet) * ${wet === "street" ? "1.0" : "0.55"};
          outgoingLight += refl * amount * uReflOn * (1.0 - metalnessFactor);
        }
        #include <opaque_fragment>`
          : "#include <opaque_fragment>",
      );
  };
  m.customProgramCacheKey = () => `rk-surface-${o.key}-${reflective ? 1 : 0}`;
  return m;
}

const ROOM_VERT_HEAD = `
attribute vec4 aRoom;
attribute vec4 aDims;
varying vec4 vRoom;
varying vec4 vDims;
varying vec3 vRay;
varying vec2 vPane;
`;

const ROOM_VERT = `
#include <begin_vertex>
{
  vRoom = aRoom;
  vDims = aDims;
  vPane = uv;
  vec4 wpos = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
  vec3 r = wpos.xyz - cameraPosition;
  vRay = vec3(r.z * aRoom.z, r.y, r.x * aRoom.z);
}
`;

const ROOM_FRAG = `
uniform float uTime;
uniform float uInterior;
varying vec4 vRoom;
varying vec4 vDims;
varying vec3 vRay;
varying vec2 vPane;
${NOISE_GLSL}
float rkH1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
vec3 kelvin(float k) {
  float t = k / 100.0;
  vec3 c;
  c.r = t <= 66.0 ? 1.0 : clamp(1.292936 * pow(t - 60.0, -0.1332047592), 0.0, 1.0);
  c.g = t <= 66.0 ? clamp(0.3900816 * log(t) - 0.6318414, 0.0, 1.0) : clamp(1.1298909 * pow(t - 60.0, -0.0755148492), 0.0, 1.0);
  c.b = t >= 66.0 ? 1.0 : (t <= 19.0 ? 0.0 : clamp(0.5432068 * log(t - 10.0) - 1.1962541, 0.0, 1.0));
  return c * c;
}
vec3 roomRadiance() {
  float seed = vRoom.x;
  float litT = vRoom.y;
  float kind = vRoom.w;
  float W = max(vDims.x * 1.35, 2.6);
  float Hc = kind > 1.5 ? 3.6 : 2.85;
  float D = vDims.z;
  float sill = vDims.w;
  vec3 ro = vec3((vPane.x - 0.5) * vDims.x, (vPane.y - 0.5) * vDims.y, 0.0);
  vec3 rd = normalize(vRay);
  rd.z = max(rd.z, 0.02);
  float yF = -(sill + vDims.y * 0.5);
  float yC = yF + Hc;
  float tx = ((rd.x > 0.0 ? W * 0.5 : -W * 0.5) - ro.x) / (abs(rd.x) < 1e-4 ? 1e-4 : rd.x);
  float ty = ((rd.y > 0.0 ? yC : yF) - ro.y) / (abs(rd.y) < 1e-4 ? 1e-4 : rd.y);
  float tz = (D - ro.z) / rd.z;
  float t = min(min(tx, ty), tz);
  vec3 p = ro + rd * t;

  float h1 = rkH1(seed * 91.7 + 1.0);
  float h2 = rkH1(seed * 53.3 + 2.0);
  float h3 = rkH1(seed * 17.9 + 3.0);
  float h4 = rkH1(seed * 71.1 + 4.0);
  float h5 = rkH1(seed * 33.7 + 5.0);

  vec3 wallC = mix(vec3(0.55, 0.48, 0.4), vec3(0.62, 0.6, 0.55), h1);
  if (h2 > 0.7) wallC = mix(vec3(0.42, 0.18, 0.15), vec3(0.2, 0.32, 0.28), h3);
  if (kind > 0.5 && kind < 1.5) wallC = vec3(0.6, 0.62, 0.64);
  vec3 floorC = mix(vec3(0.32, 0.2, 0.12), vec3(0.45, 0.33, 0.22), h3);
  vec3 ceilC = vec3(0.78, 0.76, 0.72);
  vec3 alb;
  vec3 n;
  if (t == tz) {
    alb = wallC;
    n = vec3(0.0, 0.0, -1.0);
    float fx = (h4 - 0.5) * W * 0.5;
    if (p.y < yF + 0.85 && abs(p.x - fx) < W * 0.3) alb = mix(vec3(0.18, 0.14, 0.12), vec3(0.3, 0.12, 0.1), h5);
    if (h5 > 0.55 && abs(p.x + fx * 0.6) < 0.35 && p.y > yF + 1.3 && p.y < yF + 1.9) alb = vec3(0.12, 0.1, 0.08) + 0.4 * vec3(h1, h3, h2);
    if (kind > 1.5 && fract((p.y - yF) * 2.2) < 0.12) alb *= 0.45;
  } else if (t == tx) {
    alb = wallC * 0.92;
    n = vec3(rd.x > 0.0 ? -1.0 : 1.0, 0.0, 0.0);
    if (p.y < yF + 1.9 && p.z > D * 0.25 && p.z < D * 0.25 + 0.9 && h4 > 0.4) alb = vec3(0.2, 0.15, 0.1);
  } else if (rd.y < 0.0) {
    alb = floorC * (0.85 + 0.15 * step(0.5, fract(p.x * 2.3)));
    n = vec3(0.0, 1.0, 0.0);
    if (kind > 0.5 && kind < 1.5) alb = vec3(0.22, 0.23, 0.25);
  } else {
    alb = ceilC;
    n = vec3(0.0, -1.0, 0.0);
  }

  float warm = litT >= 0.0 ? clamp((uTime - litT) / 0.7, 0.0, 1.0) : 0.0;
  float on = warm * warm * (3.0 - 2.0 * warm);
  float pre = step(0.9, h2) * 0.18;
  float kel = kind > 0.5 && kind < 1.5 ? 4100.0 : mix(2700.0, 3600.0, h3);
  vec3 lampC = kelvin(kel);
  if (h4 > 0.82 && kind < 0.5) lampC = mix(lampC, vec3(1.0, 0.25, 0.2), 0.35);
  if (h4 < 0.12 && kind < 0.5) lampC = mix(lampC, vec3(0.35, 1.0, 0.45), 0.3);
  vec3 L = vec3((h1 - 0.5) * W * 0.4, yC - 0.4, D * (0.35 + 0.3 * h5));
  vec3 toL = L - p;
  float dist2 = dot(toL, toL);
  float lambert = max(dot(n, normalize(toL)), 0.0) * 0.75 + 0.25;
  float lampI = (on * 2.1 + pre * 1.2) * (kind > 1.5 ? 1.2 : 1.0);
  vec3 irr = lampC * lampI * lambert / (1.0 + dist2);
  if (kind > 0.5 && kind < 1.5) {
    if (t == ty && rd.y > 0.0) {
      vec2 g = fract(vec2(p.x, p.z) / 1.6);
      float panel = step(0.15, g.x) * step(g.x, 0.85) * step(0.3, g.y) * step(g.y, 0.7);
      irr += lampC * panel * on * 2.0;
    }
    irr += lampC * on * 0.35;
  }
  float tv = step(0.86, h5) * (1.0 - on);
  if (tv > 0.0) {
    float f = rkNoise(vec3(uTime * 6.0, seed * 40.0, 0.0));
    irr += vec3(0.35, 0.5, 1.0) * (0.25 + 0.6 * f) * tv / (1.0 + dot(p - vec3(0.0, yF + 0.8, D * 0.8), p - vec3(0.0, yF + 0.8, D * 0.8)) * 0.5);
  }
  irr += vec3(0.02, 0.025, 0.04);
  vec3 col = alb * irr;
  if (t == ty && rd.y > 0.0) {
    float dl = length(p.xz - L.xz);
    col += lampC * smoothstep(0.32, 0.12, dl) * lampI * 1.4;
  }

  if (h3 > 0.86 && on > 0.0) {
    float zp = D * 0.45;
    float tp = (zp - ro.z) / rd.z;
    if (tp < t) {
      vec3 q = ro + rd * tp;
      float px = (h2 - 0.5) * W * 0.5;
      vec2 a = vec2(px, yF + 0.95);
      vec2 b = vec2(px, yF + 1.45);
      vec2 pa = q.xy - a;
      vec2 ba = b - a;
      float hc = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
      float body = length(pa - ba * hc) - 0.21;
      float head = length(q.xy - vec2(px, yF + 1.68)) - 0.12;
      if (min(body, head) < 0.0) col = mix(col, vec3(0.012, 0.01, 0.01), 0.92);
    }
  }

  float cw = h1 > 0.35 ? (0.12 + 0.22 * h4) : 0.0;
  if (kind < 0.5 && cw > 0.0) {
    float tc = (0.07 - ro.z) / rd.z;
    vec3 c = ro + rd * tc;
    float edge = vDims.x * 0.5;
    if (c.x < -edge + cw * vDims.x || c.x > edge - cw * vDims.x) {
      vec3 fab = mix(vec3(0.55, 0.12, 0.1), vec3(0.85, 0.75, 0.55), h5);
      float fold = 0.75 + 0.25 * sin(c.x * 38.0 + h2 * 6.0);
      vec3 glow = lampC * lampI * 0.16 + vec3(0.02, 0.025, 0.04);
      col = fab * fold * glow;
    }
  }
  if (kind < 0.5 && h1 <= 0.35 && h3 > 0.5) {
    float tb = (0.05 - ro.z) / rd.z;
    vec3 c = ro + rd * tb;
    float slat = fract(c.y * 11.0);
    if (slat < 0.55 + 0.4 * h4) col = vec3(0.7, 0.68, 0.62) * (lampC * lampI * 0.13 + vec3(0.02, 0.025, 0.04)) * (0.8 + 0.4 * slat);
  }
  return col * uInterior;
}
`;

export function windowMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.05, metalness: 0, envMapIntensity: 4 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uInterior = shared.uInterior;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${ROOM_VERT_HEAD}`)
      .replace("#include <begin_vertex>", ROOM_VERT);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${ROOM_FRAG}`)
      .replace(
        "#include <emissivemap_fragment>",
 `#include <emissivemap_fragment>
        {
          float cosT = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
          float fres = 0.04 + 0.96 * pow(1.0 - cosT, 5.0);
          float dirt = rkNoise(vec3(vPane * 9.0, vRoom.x * 50.0));
          totalEmissiveRadiance += roomRadiance() * (1.0 - fres) * (0.9 + 0.1 * dirt);
        }`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
 `#include <roughnessmap_fragment>
        roughnessFactor = 0.03 + 0.08 * rkNoise(vec3(vPane * 6.0, vRoom.x * 31.0));`,
      )
      .replace(
        "#include <lights_fragment_begin>",
 `float rkSharp = material.roughness;
        material.roughness = max(material.roughness, 0.3);
        #include <lights_fragment_begin>
        material.roughness = rkSharp;`,
      );
  };
  m.customProgramCacheKey = () => "rk-window";
  return m;
}

export function glowMaterial(map: THREE.Texture | null = null): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    map,
    fog: true,
    toneMapped: true,
  });
}

export function emissiveMaterial(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ vertexColors: true, fog: true });
}

export function radialTexture(size = 128, falloff = 2.2): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      const r = Math.min(1, Math.hypot(dx, dy) * 2);
      const v = Math.pow(1 - r, falloff);
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(v * 255);
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

export interface MaterialSet {
  brick: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  plaster: THREE.MeshStandardMaterial;
  spandrel: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  frame: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  roof: THREE.MeshStandardMaterial;
  asphalt: THREE.MeshStandardMaterial;
  pavement: THREE.MeshStandardMaterial;
  curb: THREE.MeshStandardMaterial;
  paint: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  cloth: THREE.MeshStandardMaterial;
  window: THREE.MeshStandardMaterial;
  emissive: THREE.MeshBasicMaterial;
  glow: THREE.MeshBasicMaterial;
  radial: THREE.CanvasTexture;
}

export function createMaterials(bank: TextureBank): MaterialSet {
  const radial = radialTexture(128, 2.4);
  return {
    brick: surfaceMaterial(bank, { key: "brick", surface: "brick", snow: true, normalScale: 1.1 }),
    concrete: surfaceMaterial(bank, { key: "concrete", surface: "concrete", snow: true }),
    plaster: surfaceMaterial(bank, { key: "plaster", surface: "plaster", snow: true, normalScale: 0.8 }),
    spandrel: surfaceMaterial(bank, { key: "spandrel", surface: "metal", roughness: 0.55, metalness: 0.6, variation: 0.4, grime: 0.4 }),
    trim: surfaceMaterial(bank, { key: "trim", surface: "concrete", snow: true, variation: 0.6 }),
    frame: surfaceMaterial(bank, { key: "frame", surface: null, roughness: 0.42, variation: 0.3, grime: 0.6, snow: true }),
    metal: surfaceMaterial(bank, { key: "metal", surface: "metal", roughness: 0.6, metalness: 0.55, snow: true, grime: 0.5 }),
    roof: surfaceMaterial(bank, { key: "roof", surface: "asphalt", roughness: 0.95, snow: true, variation: 0.6 }),
    asphalt: surfaceMaterial(bank, { key: "asphalt", surface: "asphalt", wet: "street", normalScale: 0.9, grime: 0 }),
    pavement: surfaceMaterial(bank, { key: "pavement", surface: "pavement", wet: "pavement", grime: 0 }),
    curb: surfaceMaterial(bank, { key: "curb", surface: "concrete", wet: "pavement", grime: 0.3 }),
    paint: surfaceMaterial(bank, { key: "paint", surface: null, roughness: 0.38, wet: "street", grime: 0 }),
    rubber: surfaceMaterial(bank, { key: "rubber", surface: null, roughness: 0.55, variation: 0.2, grime: 0, snow: true }),
    cloth: surfaceMaterial(bank, { key: "cloth", surface: null, roughness: 0.85, variation: 0.3, grime: 0.2, side: THREE.DoubleSide }),
    window: windowMaterial(),
    emissive: emissiveMaterial(),
    glow: glowMaterial(radial),
    radial,
  };
}
