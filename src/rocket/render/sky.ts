import * as THREE from "three";
import { STREET_LENGTH } from "../level";
import { mulberry } from "./geom";
import { NOISE_GLSL } from "./materials";

const SKY = {
  warm: { horizon: "0.05, 0.03, 0.022", low: "0.02, 0.016, 0.024", under: "0.07, 0.04, 0.028" },
  neon: { horizon: "0.05, 0.026, 0.05", low: "0.02, 0.014, 0.03", under: "0.064, 0.032, 0.06" },
};

export function buildSky(time: { value: number }, palette: keyof typeof SKY = "warm") {
  const P = SKY[palette];
  const uniforms = {
    uTime: time,
    uFlash: { value: new THREE.Color(0, 0, 0) },
    uFlashDir: { value: new THREE.Vector3(0, 1, 0) },
    uHaze: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uFlash;
      uniform vec3 uFlashDir;
      uniform float uHaze;
      varying vec3 vDir;
      ${NOISE_GLSL}
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        float t = clamp(h, 0.0, 1.0);
        vec3 horizon = vec3(${P.horizon});
        vec3 low = vec3(${P.low});
        vec3 mid = vec3(0.008, 0.011, 0.03);
        vec3 zenith = vec3(0.002, 0.004, 0.016);
        vec3 col = mix(horizon, low, smoothstep(0.0, 0.08, t));
        col = mix(col, mid, smoothstep(0.06, 0.35, t));
        col = mix(col, zenith, smoothstep(0.3, 0.95, t));
        vec2 cp = d.xz / max(0.05, d.y + 0.06);
        float cl = rkFbm(vec3(cp * 0.35 + vec2(uTime * 0.006, uTime * 0.002), uTime * 0.008));
        float cl2 = rkFbm(vec3(cp * 1.1 - vec2(uTime * 0.01, 0.0), 3.0));
        float cloud = smoothstep(0.38, 0.75, cl * 0.75 + cl2 * 0.35) * smoothstep(0.0, 0.18, h);
        vec3 under = vec3(${P.under}) * (1.0 - smoothstep(0.05, 0.6, h)) + vec3(0.022, 0.018, 0.022);
        float nearFlash = pow(max(dot(d, uFlashDir), 0.0), 7.0);
        vec3 cloudCol = under * (0.55 + 0.6 * cl2) + uFlash * (0.12 + 0.2 * cl2 + 1.8 * nearFlash * (0.5 + cl2));
        col = mix(col, cloudCol, cloud * 0.9);
        col += uFlash * (0.02 * (1.0 - t) + 0.12 * nearFlash);
        col = mix(col, horizon * 1.2, uHaze * (1.0 - t) * 0.5);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1800, 48, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, uniforms };
}

export function buildSkyline(seed: number, time: { value: number }) {
  const rnd = mulberry(seed ^ 0x5eed);
  const towers: { x: number; z: number; w: number; dpt: number; h: number; s: number }[] = [];
  for (let d = -200; d < STREET_LENGTH + 500; d += 18 + rnd() * 26) {
    for (const side of [-1, 1]) {
      if (rnd() < 0.35) continue;
      const x = side * (62 + rnd() * 150);
      const far = Math.abs(x) > 110;
      const h = (far ? 50 : 32) + Math.pow(rnd(), 1.6) * (far ? 150 : 80);
      towers.push({ x, z: -d - rnd() * 10, w: 14 + rnd() * 22, dpt: 14 + rnd() * 22, h, s: rnd() });
    }
  }
  for (let i = 0; i < 26; i++) {
    const x = (rnd() - 0.5) * 260;
    const z = -(STREET_LENGTH + 260 + rnd() * 600);
    towers.push({ x, z, w: 18 + rnd() * 26, dpt: 18 + rnd() * 26, h: 60 + rnd() * 190, s: rnd() });
  }
  for (let i = 0; i < 26; i++) {
    const x = (rnd() - 0.5) * 260;
    const z = 260 + rnd() * 600;
    towers.push({ x, z, w: 18 + rnd() * 26, dpt: 18 + rnd() * 26, h: 60 + rnd() * 190, s: rnd() });
  }
  const base = towers.length;
  for (let i = 0; i < base; i++) {
    const t = towers[i];
    if (t.h < 70 || rnd() < 0.45) continue;
    const k = 0.45 + rnd() * 0.3;
    const h2 = t.h * (0.18 + rnd() * 0.3);
    towers.push({ x: t.x + (rnd() - 0.5) * t.w * 0.2, z: t.z + (rnd() - 0.5) * t.dpt * 0.2, w: t.w * k, dpt: t.dpt * k, h: t.h + h2, s: t.s + 0.0001 });
  }
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  const seeds = new Float32Array(towers.length * 4);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: time },
    fog: false,
    vertexShader: `
      attribute vec4 aTower;
      varying vec3 vLocal;
      varying vec3 vSize;
      varying vec4 vTower;
      varying vec3 vN;
      varying float vDist;
      void main() {
        vLocal = position;
        vTower = aTower;
        vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vN = normal;
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        vDist = -mvPosition.z;
      }`,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vLocal;
      varying vec3 vSize;
      varying vec4 vTower;
      varying vec3 vN;
      varying float vDist;
      ${NOISE_GLSL}
      void main() {
        vec3 p = vLocal * vSize;
        vec2 f = abs(vN.x) > 0.5 ? p.zy : p.xy;
        float style = floor(vTower.x * 3.0);
        vec2 cell = style < 1.0 ? vec2(1.6, 3.6) : style < 2.0 ? vec2(3.2, 3.8) : vec2(2.2, 3.4);
        vec2 id = floor(f / cell);
        vec2 g = fract(f / cell);
        vec2 frame = style < 1.0 ? vec2(0.12, 0.2) : style < 2.0 ? vec2(0.06, 0.32) : vec2(0.2, 0.25);
        float win = step(frame.x, g.x) * step(g.x, 1.0 - frame.x) * step(frame.y, g.y) * step(g.y, 0.86);
        float floorBand = rkHash(vec3(id.y, vTower.x * 17.0, 1.0));
        float towerLit = mix(0.08, 0.55, rkHash(vec3(vTower.x * 61.0, 4.0, 9.0)));
        float darkFloor = step(0.72, floorBand) * (1.0 - step(1.0, style) * step(style, 1.5) * 0.5);
        float lit = step(1.0 - towerLit, rkHash(vec3(id, vTower.x * 91.0 + vN.x * 3.0 + vN.z * 7.0))) * (1.0 - darkFloor);
        float officeRow = step(1.0, style) * step(style, 1.5) * step(0.82, rkHash(vec3(id.y, vTower.x * 29.0, 5.0)));
        lit = max(lit, officeRow * win);
        float warm = rkHash(vec3(id.yx, vTower.x * 13.0));
        vec3 wc = mix(vec3(1.0, 0.6, 0.28), vec3(0.7, 0.82, 1.0), step(0.72 - 0.4 * step(1.0, style) * step(style, 1.5), warm));
        float dimmer = 0.2 + 0.8 * rkHash(vec3(id, vTower.x * 7.0 + 2.0));
        float hgt = clamp(p.y / max(vSize.y, 1.0), 0.0, 1.0);
        vec3 body = mix(vec3(0.03, 0.022, 0.02), vec3(0.008, 0.009, 0.013), smoothstep(0.0, 0.6, hgt));
        body *= 0.8 + 0.4 * rkHash(vec3(vTower.x * 33.0));
        vec3 unlitWin = vec3(0.004, 0.005, 0.008);
        float topMask = step(vSize.y - 2.5, p.y);
        vec3 col = mix(body, unlitWin, win * 0.7) + wc * win * lit * 0.85 * dimmer * (1.0 - topMask);
        float crown = step(0.72, vTower.y) * step(vSize.y - 4.0, p.y) * step(p.y, vSize.y - 1.2);
        col += mix(vec3(1.0, 0.75, 0.45), vec3(0.6, 0.8, 1.0), step(0.86, vTower.y)) * crown * 1.6;
        if (vN.y > 0.5) col = vec3(0.008, 0.008, 0.011);
        float beacon = step(0.7, vTower.x) * step(vSize.y - 0.8, p.y) * step(0.5, fract(uTime * 0.5 + vTower.x * 3.0));
        col += vec3(6.0, 0.2, 0.1) * beacon * step(length(f - vec2(0.0, vSize.y)), 1.2);
        float haze = 1.0 - exp(-vDist * 0.0016);
        vec3 hazeCol = mix(vec3(0.05, 0.032, 0.03), vec3(0.016, 0.016, 0.03), hgt * 0.6);
        col = mix(col, hazeCol, haze * 0.85);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, towers.length);
  const m = new THREE.Matrix4();
  towers.forEach((t, i) => {
    m.makeScale(t.w, t.h, t.dpt);
    m.setPosition(t.x, -0.2, t.z);
    mesh.setMatrixAt(i, m);
    seeds.set([t.s, rnd(), 0, 0], i * 4);
  });
  geo.setAttribute("aTower", new THREE.InstancedBufferAttribute(seeds, 4));
  mesh.computeBoundingSphere();
  mesh.frustumCulled = false;
  return mesh;
}

export function buildSnow(count: number, time: { value: number }) {
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(count * 3);
  const s = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    p[i * 3] = (Math.random() - 0.5) * 40;
    p[i * 3 + 1] = Math.random() * 40;
    p[i * 3 + 2] = (Math.random() - 0.5) * 80;
    s[i] = Math.random();
  }
  g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  g.setAttribute("aSeed", new THREE.BufferAttribute(s, 1));
  const uniforms = { uTime: time, uCenter: { value: new THREE.Vector3() }, uScale: { value: 300 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute float aSeed;
      uniform float uTime;
      uniform vec3 uCenter;
      uniform float uScale;
      varying float vA;
      void main() {
        vec3 box = vec3(40.0, 40.0, 80.0);
        vec3 p = position;
        p.y -= uTime * (0.6 + aSeed * 0.6);
        p.x += sin(uTime * 0.7 + aSeed * 30.0) * 0.6;
        vec3 rel = mod(p - uCenter + box * 0.5, box) - box * 0.5;
        vec3 w = uCenter + rel;
        vec4 mv = viewMatrix * vec4(w, 1.0);
        gl_Position = projectionMatrix * mv;
        float dist = -mv.z;
        gl_PointSize = clamp(uScale * (0.018 + 0.014 * aSeed) / dist, 1.0, 4.0);
        vA = smoothstep(60.0, 10.0, dist) * smoothstep(2.0, 6.0, dist);
      }`,
    fragmentShader: `
      varying float vA;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float a = smoothstep(0.5, 0.0, length(q)) * vA;
        gl_FragColor = vec4(vec3(0.11, 0.115, 0.13) * a, 1.0);
      }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  return { points: pts, uniforms };
}
