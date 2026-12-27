import * as THREE from "three";
import { mulberry } from "./geom";

function wrapTexture(displayFont: string): THREE.CanvasTexture {
  const W = 1024;
  const H = 512;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f3e9d6";
  g.fillRect(0, 0, W, H);
  const stripes = ["#c8161f", "#f3e9d6", "#e9ae1f", "#f3e9d6", "#0f7f3f", "#f3e9d6"];
  const sw = 74;
  g.save();
  g.translate(0, 0);
  for (let i = -12; i < 30; i++) {
    g.fillStyle = stripes[((i % stripes.length) + stripes.length) % stripes.length];
    g.beginPath();
    g.moveTo(i * sw, 0);
    g.lineTo(i * sw + sw, 0);
    g.lineTo(i * sw + sw - H * 0.55, H);
    g.lineTo(i * sw - H * 0.55, H);
    g.closePath();
    g.fill();
  }
  g.restore();
  g.fillStyle = "#1d0f0f";
  g.fillRect(0, H * 0.36, W, H * 0.28);
  g.fillStyle = "#e9ae1f";
  g.fillRect(0, H * 0.36, W, 6);
  g.fillRect(0, H * 0.64 - 6, W, 6);
  g.font = `400 ${Math.round(H * 0.19)}px ${displayFont}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#fff6e6";
  for (const x of [W * 0.25, W * 0.75]) g.fillText("MIDNIGHT", x, H * 0.505);
  const grain = document.createElement("canvas");
  grain.width = grain.height = 128;
  const gg = grain.getContext("2d")!;
  const img = gg.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 18 + (Math.random() < 0.004 ? -30 : 0);
    img.data[i] = img.data[i + 1] = 128 + n;
    img.data[i + 2] = 128 + n * 0.8;
    img.data[i + 3] = 255;
  }
  gg.putImageData(img, 0, 0);
  g.save();
  g.globalCompositeOperation = "overlay";
  g.fillStyle = g.createPattern(grain, "repeat")!;
  g.fillRect(0, 0, W, H);
  g.restore();
  const wr = mulberry(77);
  for (let i = 0; i < 26; i++) {
    const x = wr() * W;
    const y = wr() < 0.6 ? (wr() < 0.5 ? wr() * H * 0.12 : H - wr() * H * 0.12) : wr() * H;
    const r = 8 + wr() * 40;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(40,25,15,${0.12 + wr() * 0.2})`);
    grd.addColorStop(1, "rgba(40,25,15,0)");
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.strokeStyle = "rgba(255,250,235,0.35)";
  for (let i = 0; i < 40; i++) {
    const x = wr() * W;
    const y = wr() * H;
    g.lineWidth = 0.5 + wr();
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (wr() - 0.5) * 30, y + (wr() - 0.5) * 8);
    g.stroke();
  }
  const edge = g.createLinearGradient(0, 0, 0, H);
  edge.addColorStop(0, "rgba(30,18,10,0.45)");
  edge.addColorStop(0.06, "rgba(30,18,10,0)");
  edge.addColorStop(0.92, "rgba(30,18,10,0)");
  edge.addColorStop(1, "rgba(20,12,8,0.6)");
  g.fillStyle = edge;
  g.fillRect(0, 0, W, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

function paperBump(): THREE.CanvasTexture {
  const S = 128;
  const k = 256 / S;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const wr = Math.sin(y * k * 0.21 + Math.sin(x * k * 0.05) * 2) * 14 + Math.sin(y * k * 0.9 + x * k * 0.02) * 4;
      const v = 128 + wr + (Math.random() - 0.5) * 22;
      const i = (y * S + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.max(0, Math.min(255, v));
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

export interface RocketModel {
  group: THREE.Group;
  body: THREE.Group;
  nozzle: THREE.Vector3;
  flame: THREE.Mesh;
  flameMat: THREE.ShaderMaterial;
  halo: THREE.Mesh;
  dispose(): void;
}

function crinkleBump(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const r = mulberry(4242);
  g.fillStyle = "rgb(128,128,128)";
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 520; i++) {
    const x = r() * S;
    const y = r() * S;
    const s = 6 + r() * 30;
    const v = Math.floor(50 + r() * 160);
    g.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
    g.beginPath();
    g.moveTo(x + (r() - 0.5) * s, y + (r() - 0.5) * s);
    g.lineTo(x + (r() - 0.5) * s, y + (r() - 0.5) * s);
    g.lineTo(x + (r() - 0.5) * s, y + (r() - 0.5) * s);
    g.closePath();
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 1);
  return t;
}

export function buildRocket(displayFont: string): RocketModel {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const R = 0.16;
  const L = 1.15;
  const wrap = wrapTexture(displayFont);
  const bump = paperBump();
  const paper = new THREE.MeshPhysicalMaterial({
    map: wrap,
    bumpMap: bump,
    bumpScale: 0.6,
    roughness: 0.62,
    sheen: 0.4,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color(1, 0.95, 0.85),
  });
  const tubePts: THREE.Vector2[] = [];
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = t * L;
    const lip = Math.exp(-((t - 0) ** 2) / 0.0006) * 0.006 + Math.exp(-((t - 1) ** 2) / 0.0006) * 0.006;
    tubePts.push(new THREE.Vector2(R + lip + Math.sin(t * 23 + 1.3) * 0.0008 + Math.sin(t * 57 + 0.4) * 0.0004, y));
  }
  const tube = new THREE.LatheGeometry(tubePts, 48);
  const tubeMesh = new THREE.Mesh(tube, paper);
  tubeMesh.rotation.x = -Math.PI / 2;
  body.add(tubeMesh);

  const crinkle = crinkleBump();
  const foil = new THREE.MeshPhysicalMaterial({ color: 0xffc95a, metalness: 1, roughness: 0.3, clearcoat: 0.3, bumpMap: crinkle, bumpScale: 2.4 });
  const conePts: THREE.Vector2[] = [];
  for (let i = 0; i <= 28; i++) {
    const t = i / 28;
    const r = (R + 0.012) * Math.pow(1 - t, 0.9) * (1 - 0.05 * Math.sin(t * Math.PI));
    conePts.push(new THREE.Vector2(Math.max(0.002, r), t * 0.42));
  }
  const coneGeo = new THREE.LatheGeometry(conePts, 72);
  const cr = mulberry(1234);
  const bumps = Array.from({ length: 16 }, () => [cr() * 6.28, 3 + Math.floor(cr() * 13), 0.004 + cr() * 0.014, 6 + cr() * 34]);
  const cp = coneGeo.getAttribute("position");
  for (let i = 0; i < cp.count; i++) {
    const x = cp.getX(i);
    const z = cp.getZ(i);
    const y = cp.getY(i);
    const r = Math.hypot(x, z);
    if (r < 1e-4) continue;
    const a = Math.atan2(z, x);
    let k = 0;
    for (const [ph, f, amp, fy] of bumps) k += amp * Math.sin(a * f + ph + y * fy);
    const crinkle = 1 + k * Math.sin((y / 0.42) * Math.PI) * 1.6;
    cp.setXYZ(i, x * crinkle, y, z * crinkle);
  }
  coneGeo.computeVertexNormals();
  const cone = new THREE.Mesh(coneGeo, foil);
  cone.rotation.x = -Math.PI / 2;
  cone.position.z = -L;
  body.add(cone);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), new THREE.MeshPhysicalMaterial({ color: 0xc8161f, roughness: 0.4, clearcoat: 0.6 }));
  tip.position.z = -L - 0.41;
  body.add(tip);

  const clay = new THREE.MeshStandardMaterial({ color: 0x3a2a20, roughness: 0.95 });
  const nozPts: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const r = R * (0.72 + 0.28 * Math.sin(t * Math.PI * 0.5)) + 0.004;
    nozPts.push(new THREE.Vector2(r, -t * 0.1));
  }
  const noz = new THREE.LatheGeometry(nozPts, 48);
  const pa = noz.getAttribute("position");
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i);
    const z = pa.getZ(i);
    const y = pa.getY(i);
    const ang = Math.atan2(z, x);
    const crimp = 1 + 0.07 * Math.max(0, Math.sin(ang * 9)) * Math.min(1, -y / 0.06);
    pa.setXYZ(i, x * crimp, y, z * crimp);
  }
  noz.computeVertexNormals();
  const nozMesh = new THREE.Mesh(noz, clay);
  nozMesh.rotation.x = -Math.PI / 2;
  body.add(nozMesh);
  const throat = new THREE.Mesh(new THREE.CircleGeometry(R * 0.42, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 3.2, 1.2) }));
  throat.position.z = 0.101;
  body.add(throat);

  const wood = new THREE.MeshStandardMaterial({ color: 0xc09060, roughness: 0.72, bumpMap: bump, bumpScale: 0.8 });
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 2.9, 10), wood);
  stick.rotation.x = Math.PI / 2;
  stick.position.set(0, -(R + 0.018), 0.95);
  body.add(stick);
  const binding = new THREE.MeshStandardMaterial({ color: 0x6b5236, roughness: 0.95 });
  for (const z of [-0.85, -0.25]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.05, 10), binding);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, -(R + 0.018), z);
    body.add(band);
  }

  const flameMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPower: { value: 1 } },
    vertexShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uPower;
      void main() {
        vUv = uv;
        vec3 p = position;
        float w = 1.0 + 0.12 * sin(uTime * 53.0 + p.y * 30.0) + 0.08 * sin(uTime * 31.0);
        p.xy *= w;
        p.z *= (0.8 + 0.35 * uPower) * (1.0 + 0.15 * sin(uTime * 41.0));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uPower;
      void main() {
        float along = vUv.y;
        float core = pow(1.0 - along, 1.6);
        vec3 hot = vec3(9.0, 7.5, 5.0);
        vec3 mid = vec3(7.0, 2.6, 0.5);
        vec3 c = mix(mid, hot, pow(1.0 - along, 4.0)) * core * (0.5 + 0.5 * uPower);
        gl_FragColor = vec4(c, 1.0);
      }`,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    side: THREE.DoubleSide,
  });
  const flameGeo = new THREE.ConeGeometry(R * 0.55, 0.9, 20, 6, true);
  flameGeo.translate(0, 0.45, 0);
  flameGeo.rotateX(Math.PI / 2);
  const flame = new THREE.Mesh(flameGeo, flameMat);
  flame.position.z = 0.1;
  body.add(flame);

  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(2.4, 1.1, 0.35) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(0.0,0.0,0.0,1.0); vec2 s = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz)); mv.xy += position.xy * s; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec2 vUv; uniform vec3 uColor; void main(){ float r = length(vUv - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - r), 2.5); gl_FragColor = vec4(uColor * a, 1.0); }`,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    }),
  );
  halo.position.z = 0.15;
  group.add(halo);

  return {
    group,
    body,
    nozzle: new THREE.Vector3(0, 0, 0.12),
    flame,
    flameMat,
    halo,
    dispose() {
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      wrap.dispose();
      bump.dispose();
      crinkle.dispose();
    },
  };
}
