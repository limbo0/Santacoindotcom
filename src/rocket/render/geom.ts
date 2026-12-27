import * as THREE from "three";

export type UvMode = "world" | "local" | "none";

const tmpN = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const tmpM3 = new THREE.Matrix3();

export class GeoBuilder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  color: [number, number, number] = [1, 1, 1];

  get vertexCount() {
    return this.pos.length / 3;
  }

  setColor(r: number, g: number, b: number) {
    this.color = [r, g, b];
    return this;
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, shade = 1) {
    this.pos.push(x, y, z);
    this.nor.push(nx, ny, nz);
    this.uv.push(u, v);
    const c = this.color;
    this.col.push(c[0] * shade, c[1] * shade, c[2] * shade);
    return this.vertexCount - 1;
  }

  worldUv(x: number, y: number, z: number, nx: number, ny: number, nz: number): [number, number] {
    const ax = Math.abs(nx);
    const ay = Math.abs(ny);
    const az = Math.abs(nz);
    if (ax >= ay && ax >= az) return [nx > 0 ? -z : z, y];
    if (ay >= az) return [x, -z];
    return [nz > 0 ? x : -x, y];
  }

  quad(
    a: THREE.Vector3Like,
    b: THREE.Vector3Like,
    c: THREE.Vector3Like,
    d: THREE.Vector3Like,
    shades: [number, number, number, number] = [1, 1, 1, 1],
    uvs?: [number, number][],
  ) {
    tmpN.set(b.x - a.x, b.y - a.y, b.z - a.z).cross(tmpP.set(d.x - a.x, d.y - a.y, d.z - a.z)).normalize();
    const n = tmpN;
    const pts = [a, b, c, d];
    const base = this.vertexCount;
    for (let i = 0; i < 4; i++) {
      const p = pts[i];
      const [u, v] = uvs ? uvs[i] : this.worldUv(p.x, p.y, p.z, n.x, n.y, n.z);
      this.vertex(p.x, p.y, p.z, n.x, n.y, n.z, u, v, shades[i]);
    }
    this.tri(base, base + 1, base + 2);
    this.tri(base, base + 2, base + 3);
  }

  rectX(x: number, y0: number, y1: number, z0: number, z1: number, facing: 1 | -1, shades?: [number, number, number, number]) {
    if (facing === 1) this.quad({ x, y: y0, z: z1 }, { x, y: y0, z: z0 }, { x, y: y1, z: z0 }, { x, y: y1, z: z1 }, shades);
    else this.quad({ x, y: y0, z: z0 }, { x, y: y0, z: z1 }, { x, y: y1, z: z1 }, { x, y: y1, z: z0 }, shades);
  }

  rectY(y: number, x0: number, x1: number, z0: number, z1: number, facing: 1 | -1, shades?: [number, number, number, number]) {
    if (facing === 1) this.quad({ x: x0, y, z: z1 }, { x: x1, y, z: z1 }, { x: x1, y, z: z0 }, { x: x0, y, z: z0 }, shades);
    else this.quad({ x: x0, y, z: z0 }, { x: x1, y, z: z0 }, { x: x1, y, z: z1 }, { x: x0, y, z: z1 }, shades);
  }

  rectZ(z: number, x0: number, x1: number, y0: number, y1: number, facing: 1 | -1, shades?: [number, number, number, number]) {
    if (facing === 1) this.quad({ x: x0, y: y0, z }, { x: x1, y: y0, z }, { x: x1, y: y1, z }, { x: x0, y: y1, z }, shades);
    else this.quad({ x: x1, y: y0, z }, { x: x0, y: y0, z }, { x: x0, y: y1, z }, { x: x1, y: y1, z }, shades);
  }

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c = 0, bottomShade = 1, skip = "") {
    if (c <= 0) {
      const s4 = (lo: number): [number, number, number, number] => [lo, lo, 1, 1];
      if (!skip.includes("px")) this.rectX(x1, y0, y1, z0, z1, 1, s4(bottomShade));
      if (!skip.includes("nx")) this.rectX(x0, y0, y1, z0, z1, -1, s4(bottomShade));
      if (!skip.includes("py")) this.rectY(y1, x0, x1, z0, z1, 1);
      if (!skip.includes("ny")) this.rectY(y0, x0, x1, z0, z1, -1, [bottomShade, bottomShade, bottomShade, bottomShade]);
      if (!skip.includes("pz")) this.rectZ(z1, x0, x1, y0, y1, 1, s4(bottomShade));
      if (!skip.includes("nz")) this.rectZ(z0, x0, x1, y0, y1, -1, s4(bottomShade));
      return;
    }
    this.chamferBox(x0, y0, z0, x1, y1, z1, c, bottomShade);
  }

  chamferBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number, bottomShade = 1) {
    c = Math.min(c, (x1 - x0) / 2.01, (y1 - y0) / 2.01, (z1 - z0) / 2.01);
    const lo = [x0, y0, z0];
    const hi = [x1, y1, z1];
    const corner = (sx: number, sy: number, sz: number, ax: number): number[] => {
      const p = [sx ? hi[0] : lo[0], sy ? hi[1] : lo[1], sz ? hi[2] : lo[2]];
      const inset = [sx ? -c : c, sy ? -c : c, sz ? -c : c];
      const q = p.slice();
      for (let k = 0; k < 3; k++) if (k !== ax) q[k] += inset[k];
      return q;
    };
    const faceN = (ax: number, s: number) => {
      const n = [0, 0, 0];
      n[ax] = s ? 1 : -1;
      return n;
    };
    const push = (p: number[], n: number[]) => {
      const shade = p[1] <= y0 + c + 1e-6 ? bottomShade : 1;
      const [u, v] = this.worldUv(p[0], p[1], p[2], n[0], n[1], n[2]);
      return this.vertex(p[0], p[1], p[2], n[0], n[1], n[2], u, v, shade);
    };
    const vid: Record<string, number> = {};
    for (let ax = 0; ax < 3; ax++) {
      for (let s = 0; s < 2; s++) {
        const n = faceN(ax, s);
        const a1 = (ax + 1) % 3;
        const a2 = (ax + 2) % 3;
        const ids: number[] = [];
        for (const [t1, t2] of [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ]) {
          const bits = [0, 0, 0];
          bits[ax] = s;
          bits[a1] = t1;
          bits[a2] = t2;
          const id = push(corner(bits[0], bits[1], bits[2], ax), n);
          vid[`${ax}${bits.join("")}`] = id;
          ids.push(id);
        }
        this.tri(ids[0], ids[1], ids[2]);
        this.tri(ids[0], ids[2], ids[3]);
      }
    }
    for (let ax = 0; ax < 3; ax++) {
      const a1 = (ax + 1) % 3;
      const a2 = (ax + 2) % 3;
      for (let s1 = 0; s1 < 2; s1++) {
        for (let s2 = 0; s2 < 2; s2++) {
          const bitsA = [0, 0, 0];
          const bitsB = [0, 0, 0];
          bitsA[a1] = s1;
          bitsA[a2] = s2;
          bitsA[ax] = 0;
          bitsB[a1] = s1;
          bitsB[a2] = s2;
          bitsB[ax] = 1;
          const p0 = this.vtx(vid[`${a1}${bitsA.join("")}`]);
          const p1 = this.vtx(vid[`${a1}${bitsB.join("")}`]);
          const p2 = this.vtx(vid[`${a2}${bitsB.join("")}`]);
          const p3 = this.vtx(vid[`${a2}${bitsA.join("")}`]);
          const n1 = faceN(a1, s1);
          const n2 = faceN(a2, s2);
          const i0 = push(p0, n1);
          const i1 = push(p1, n1);
          const i2 = push(p2, n2);
          const i3 = push(p3, n2);
          this.tri(i0, i1, i2);
          this.tri(i0, i2, i3);
        }
      }
    }
    for (let sx = 0; sx < 2; sx++) {
      for (let sy = 0; sy < 2; sy++) {
        for (let sz = 0; sz < 2; sz++) {
          const bits = `${sx}${sy}${sz}`;
          const ps = [0, 1, 2].map((ax) => this.vtx(vid[`${ax}${bits}`]));
          const ids = [0, 1, 2].map((ax) => push(ps[ax], faceN(ax, [sx, sy, sz][ax])));
          this.tri(ids[0], ids[1], ids[2]);
        }
      }
    }
  }

  tri(a: number, b: number, c: number) {
    const P = this.pos;
    const N = this.nor;
    const ux = P[b * 3] - P[a * 3];
    const uy = P[b * 3 + 1] - P[a * 3 + 1];
    const uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3];
    const vy = P[c * 3 + 1] - P[a * 3 + 1];
    const vz = P[c * 3 + 2] - P[a * 3 + 2];
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    const nx = N[a * 3] + N[b * 3] + N[c * 3];
    const ny = N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1];
    const nz = N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2];
    if (cx * nx + cy * ny + cz * nz >= 0) this.idx.push(a, b, c);
    else this.idx.push(a, c, b);
  }

  extrude(
    profile: [number, number][],
    origin: THREE.Vector3Like,
    axisU: THREE.Vector3Like,
    axisV: THREE.Vector3Like,
    axisL: THREE.Vector3Like,
    length: number,
    opts: { crease?: number; caps?: boolean; closed?: boolean; shadeLow?: number } = {},
  ) {
    const crease = Math.cos(((opts.crease ?? 35) * Math.PI) / 180);
    const n = profile.length;
    const closed = opts.closed ?? false;
    const segs = closed ? n : n - 1;
    const segN: [number, number][] = [];
    for (let i = 0; i < segs; i++) {
      const a = profile[i];
      const b = profile[(i + 1) % n];
      const tu = b[0] - a[0];
      const tv = b[1] - a[1];
      const len = Math.hypot(tu, tv) || 1;
      segN.push([tv / len, -tu / len]);
    }
    let area = 0;
    for (let i = 0; i < n; i++) {
      const a = profile[i];
      const b = profile[(i + 1) % n];
      area += a[0] * b[1] - b[0] * a[1];
    }
    if (area < 0) for (const sn of segN) {
      sn[0] = -sn[0];
      sn[1] = -sn[1];
    }
    const world = (u: number, v: number, l: number) => ({
      x: origin.x + axisU.x * u + axisV.x * v + axisL.x * l,
      y: origin.y + axisU.y * u + axisV.y * v + axisL.y * l,
      z: origin.z + axisU.z * u + axisV.z * v + axisL.z * l,
    });
    const worldN = (nu: number, nv: number) => {
      const x = axisU.x * nu + axisV.x * nv;
      const y = axisU.y * nu + axisV.y * nv;
      const z = axisU.z * nu + axisV.z * nv;
      const k = Math.hypot(x, y, z) || 1;
      return [x / k, y / k, z / k];
    };
    const lo = opts.shadeLow ?? 1;
    const vMin = Math.min(...profile.map((p) => p[1]));
    const vMax = Math.max(...profile.map((p) => p[1]));
    const shadeAt = (v: number) => (vMax > vMin ? lo + (1 - lo) * ((v - vMin) / (vMax - vMin)) : 1);
    for (let i = 0; i < segs; i++) {
      const ia = i;
      const ib = (i + 1) % n;
      const ends: number[][] = [];
      for (const [pi, side] of [
        [ia, 0],
        [ib, 1],
      ] as const) {
        let nn = segN[i];
        const neighbour = side === 0 ? (i > 0 || closed ? segN[(i - 1 + segs) % segs] : null) : i < segs - 1 || closed ? segN[(i + 1) % segs] : null;
        if (neighbour && nn[0] * neighbour[0] + nn[1] * neighbour[1] > crease) {
          const ax = nn[0] + neighbour[0];
          const ay = nn[1] + neighbour[1];
          const k = Math.hypot(ax, ay) || 1;
          nn = [ax / k, ay / k];
        }
        const wn = worldN(nn[0], nn[1]);
        const p = profile[pi];
        const ids: number[] = [];
        for (const l of [0, length]) {
          const w = world(p[0], p[1], l);
          const [u, v] = this.worldUv(w.x, w.y, w.z, wn[0], wn[1], wn[2]);
          ids.push(this.vertex(w.x, w.y, w.z, wn[0], wn[1], wn[2], u, v, shadeAt(p[1])));
        }
        ends.push(ids);
      }
      const [a0, a1] = ends[0];
      const [b0, b1] = ends[1];
      this.tri(a0, b0, b1);
      this.tri(a0, b1, a1);
    }
    if (opts.caps !== false) {
      for (const [l, sgn] of [
        [0, -1],
        [length, 1],
      ] as const) {
        const nx = axisL.x * sgn;
        const ny = axisL.y * sgn;
        const nz = axisL.z * sgn;
        const ids = profile.map((p) => {
          const w = world(p[0], p[1], l);
          const [u, v] = this.worldUv(w.x, w.y, w.z, nx, ny, nz);
          return this.vertex(w.x, w.y, w.z, nx, ny, nz, u, v, shadeAt(p[1]));
        });
        let cx = 0;
        let cy = 0;
        for (const p of profile) {
          cx += p[0];
          cy += p[1];
        }
        const w = world(cx / n, cy / n, l);
        const [u, v] = this.worldUv(w.x, w.y, w.z, nx, ny, nz);
        const c = this.vertex(w.x, w.y, w.z, nx, ny, nz, u, v, 1);
        for (let i = 0; i < n; i++) this.tri(c, ids[i], ids[(i + 1) % n]);
      }
    }
  }

  private vtx(i: number): number[] {
    return [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]];
  }

  addGeometry(g: THREE.BufferGeometry, m: THREE.Matrix4, shade = 1, uvMode: UvMode = "local", uvScale = 1) {
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    const t = g.getAttribute("uv");
    const vc = g.getAttribute("color");
    tmpM3.getNormalMatrix(m);
    const base = this.vertexCount;
    const c0 = this.color;
    for (let i = 0; i < p.count; i++) {
      tmpP.fromBufferAttribute(p, i).applyMatrix4(m);
      tmpN.fromBufferAttribute(n, i).applyMatrix3(tmpM3).normalize();
      let u = 0;
      let v = 0;
      if (uvMode === "world") [u, v] = this.worldUv(tmpP.x, tmpP.y, tmpP.z, tmpN.x, tmpN.y, tmpN.z);
      else if (uvMode === "local" && t) {
        u = t.getX(i) * uvScale;
        v = t.getY(i) * uvScale;
      }
      this.pos.push(tmpP.x, tmpP.y, tmpP.z);
      this.nor.push(tmpN.x, tmpN.y, tmpN.z);
      this.uv.push(u, v);
      const k = vc ? vc.getX(i) : 1;
      this.col.push(c0[0] * shade * k, c0[1] * shade * (vc ? vc.getY(i) : 1), c0[2] * shade * (vc ? vc.getZ(i) : 1));
    }
    const index = g.getIndex();
    if (index) for (let i = 0; i < index.count; i++) this.idx.push(base + index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    const big = this.vertexCount > 65535;
    g.setIndex(big ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }

  get empty() {
    return this.idx.length === 0;
  }
}

export function mulberry(seed: number) {
  let a = seed | 0;
  return () => {
    let t = (a = (a + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
