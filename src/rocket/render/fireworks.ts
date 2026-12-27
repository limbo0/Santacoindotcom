import * as THREE from "three";
import { sparkPosition, type SmokeSystem, type SparkSpawn, type SparkSystem } from "./particles";

export type ShellType = "peony" | "chrysanthemum" | "willow" | "crossette" | "crackle";

export const PALETTE: [number, number, number][] = [
  [1.0, 0.55, 0.08],
  [1.0, 0.06, 0.05],
  [0.05, 0.85, 0.2],
  [1.0, 0.9, 0.75],
  [0.15, 0.35, 1.0],
  [0.75, 0.15, 1.0],
];

export interface BurstLight {
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
  peak: number;
  born: number;
  decay: number;
}

export interface Boom {
  x: number;
  y: number;
  z: number;
  t: number;
  size: number;
  type: ShellType;
}

export class Fireworks {
  lights: BurstLight[] = [];
  booms: Boom[] = [];
  private rnd: () => number;
  private tmp = new THREE.Vector3();

  constructor(
    private sparks: SparkSystem,
    private smoke: SmokeSystem,
    seed: number,
    private quality = 1,
  ) {
    let a = seed | 0;
    this.rnd = () => {
      let t = (a = (a + 0x6d2b79f5) | 0);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  random() {
    return this.rnd();
  }

  private dir(i: number, n: number, jitter: number): [number, number, number] {
    const y = 1 - ((i + 0.5) / n) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const phi = i * 2.399963229728653 + this.rnd() * jitter;
    const jx = (this.rnd() - 0.5) * jitter * 0.3;
    const jy = (this.rnd() - 0.5) * jitter * 0.3;
    const jz = (this.rnd() - 0.5) * jitter * 0.3;
    return [Math.cos(phi) * r + jx, y + jy, Math.sin(phi) * r + jz];
  }

  shell(type: ShellType, x: number, y: number, z: number, t: number, power: number, color: [number, number, number], color2?: [number, number, number]) {
    const q = this.quality;
    const P = Math.max(0.35, power);
    const hdr = 11;
    const ph1 = this.rnd() * 6.28;
    const ph2 = this.rnd() * 6.28;
    const lobes = 0.08 + this.rnd() * 0.1;
    const push = (s: Partial<SparkSpawn> & { vx: number; vy: number; vz: number }) => {
      const sp: SparkSpawn = {
        x,
        y,
        z,
        birth: t,
        life: 1.8,
        drag: 1.1,
        gravity: 4,
        r: color[0] * hdr,
        g: color[1] * hdr,
        b: color[2] * hdr,
        size: 0.09,
        trail: 0.07,
        flicker: 0,
        fade: 1.3,
        seed: this.rnd() * 100,
        ...s,
      } as SparkSpawn;
      const len = Math.hypot(sp.vx, sp.vy, sp.vz) || 1;
      const m = 1 + lobes * Math.sin((3 * sp.vx) / len + ph1) * Math.sin((2 * sp.vy) / len + ph2) + (this.rnd() - 0.5) * 0.12;
      sp.vx *= m;
      sp.vy *= m;
      sp.vz *= m;
      const bright = 0.45 + this.rnd() * 0.9;
      sp.r *= bright;
      sp.g *= bright;
      sp.b *= bright;
      sp.size *= 0.6 + this.rnd() * 0.75;
      sp.trail *= 0.55 + this.rnd() * 0.9;
      sp.life *= this.rnd() < 0.18 ? 0.4 + this.rnd() * 0.35 : 0.85 + this.rnd() * 0.3;
      this.sparks.spawn(sp);
    };
    const glitter = (count: number, radius: number, c: [number, number, number]) => {
      for (let i = 0; i < count * q; i++) {
        const [dx, dy, dz] = this.dir(i, count, 2);
        const r = radius * (0.5 + this.rnd() * 0.55);
        this.sparks.spawn({
          x: x + dx * r,
          y: y + dy * r - this.rnd() * 3,
          z: z + dz * r,
          vx: 0,
          vy: -1.5,
          vz: 0,
          birth: t + 0.5 + this.rnd() * 1.6,
          life: 0.08 + this.rnd() * 0.25,
          drag: 0.5,
          gravity: 2,
          r: c[0] * 8 + 4,
          g: c[1] * 8 + 3.5,
          b: c[2] * 8 + 2.5,
          size: 0.06 + this.rnd() * 0.06,
          trail: 0.02,
          flicker: 40,
          fade: 1.5,
          seed: this.rnd() * 100,
        });
      }
    };
    const c2 = color2 ?? color;
    if (type === "peony") {
      const n = Math.round(230 * P * q);
      const sp = 15 * Math.sqrt(P);
      for (let i = 0; i < n; i++) {
        const [dx, dy, dz] = this.dir(i, n, 0.6);
        const v = sp * (0.85 + this.rnd() * 0.3);
        const cc = i % 5 === 0 ? c2 : color;
        push({ vx: dx * v, vy: dy * v, vz: dz * v, life: 1.6 + this.rnd() * 0.7, r: cc[0] * hdr, g: cc[1] * hdr, b: cc[2] * hdr, size: 0.13 * Math.sqrt(P), trail: 0.24 });
      }
      for (let i = 0; i < 30 * q; i++) {
        const [dx, dy, dz] = this.dir(i, 30, 1);
        push({ vx: dx * 5, vy: dy * 5, vz: dz * 5, life: 0.9, r: 14, g: 13, b: 12, size: 0.07 });
      }
      glitter(70, (sp / 1.1) * 0.9, color);
    } else if (type === "chrysanthemum") {
      const n = Math.round(240 * P * q);
      const sp = 16 * Math.sqrt(P);
      for (let i = 0; i < n; i++) {
        const [dx, dy, dz] = this.dir(i, n, 0.5);
        const v = sp * (0.9 + this.rnd() * 0.2);
        push({ vx: dx * v, vy: dy * v, vz: dz * v, life: 2.2 + this.rnd() * 0.5, trail: 0.38, size: 0.09 * Math.sqrt(P) });
        if (i % 2 === 0)
          push({ vx: dx * v * 0.97, vy: dy * v * 0.97, vz: dz * v * 0.97, life: 2.8, trail: 0.6, drag: 1.25, r: 7, g: 3.6, b: 0.8, size: 0.05, flicker: 33, fade: 0.8 });
      }
      glitter(50, (sp / 1.1) * 0.85, [1, 0.6, 0.2]);
    } else if (type === "willow") {
      const n = Math.round(170 * P * q);
      const sp = 12 * Math.sqrt(P);
      for (let i = 0; i < n; i++) {
        const [dx, dy, dz] = this.dir(i, n, 0.5);
        const v = sp * (0.85 + this.rnd() * 0.3);
        push({
          vx: dx * v,
          vy: dy * v + 2,
          vz: dz * v,
          life: 3.6 + this.rnd() * 1.2,
          drag: 1.7,
          gravity: 6.5,
          trail: 0.9,
          r: 7.5,
          g: 3.8,
          b: 0.9,
          size: 0.06,
          flicker: 24,
          fade: 0.7,
        });
      }
    } else if (type === "crossette") {
      const n = Math.round(26 * Math.max(1, P) * q);
      const sp = 17 * Math.sqrt(P);
      const split = 0.75;
      for (let i = 0; i < n; i++) {
        const [dx, dy, dz] = this.dir(i, n, 0.8);
        const v = sp;
        const star: SparkSpawn = {
          x,
          y,
          z,
          vx: dx * v,
          vy: dy * v,
          vz: dz * v,
          birth: t,
          life: split,
          drag: 0.9,
          gravity: 4,
          r: 12,
          g: 10,
          b: 7,
          size: 0.12,
          trail: 0.12,
          flicker: 0,
          fade: 0.2,
          seed: this.rnd() * 100,
        };
        this.sparks.spawn(star);
        const p = sparkPosition(star, split, this.tmp);
        const e = Math.exp(-0.9 * split);
        const vvx = star.vx * e;
        const vvy = star.vy * e - (4 / 0.9) * (1 - e);
        const vvz = star.vz * e;
        const len = Math.hypot(vvx, vvy, vvz) || 1;
        const ax = vvx / len;
        const ay = vvy / len;
        const az = vvz / len;
        let ux = -ay;
        let uy = ax;
        let uz = 0;
        const ul = Math.hypot(ux, uy, uz) || 1;
        ux /= ul;
        uy /= ul;
        uz /= ul;
        const wx = ay * uz - az * uy;
        const wy = az * ux - ax * uz;
        const wz = ax * uy - ay * ux;
        for (let k = 0; k < 4; k++) {
          const ang = (k / 4) * Math.PI * 2 + this.rnd() * 0.3;
          const cx = Math.cos(ang);
          const sx = Math.sin(ang);
          const cv = 7.5;
          this.sparks.spawn({
            x: p.x,
            y: p.y,
            z: p.z,
            vx: (ux * cx + wx * sx) * cv + vvx * 0.4,
            vy: (uy * cx + wy * sx) * cv + vvy * 0.4,
            vz: (uz * cx + wz * sx) * cv + vvz * 0.4,
            birth: t + split,
            life: 1.1 + this.rnd() * 0.3,
            drag: 1.4,
            gravity: 5,
            r: color[0] * hdr,
            g: color[1] * hdr,
            b: color[2] * hdr,
            size: 0.08,
            trail: 0.14,
            flicker: 0,
            fade: 1.2,
            seed: this.rnd() * 100,
          });
        }
      }
    } else {
      const n = Math.round(150 * P * q);
      const sp = 13 * Math.sqrt(P);
      for (let i = 0; i < n; i++) {
        const [dx, dy, dz] = this.dir(i, n, 0.7);
        const v = sp * (0.8 + this.rnd() * 0.4);
        const life = 1.0 + this.rnd() * 0.5;
        const star: SparkSpawn = {
          x,
          y,
          z,
          vx: dx * v,
          vy: dy * v,
          vz: dz * v,
          birth: t,
          life,
          drag: 1.3,
          gravity: 4,
          r: 7,
          g: 5,
          b: 2.2,
          size: 0.07,
          trail: 0.1,
          flicker: 0,
          fade: 0.6,
          seed: this.rnd() * 100,
        };
        this.sparks.spawn(star);
        const p = sparkPosition(star, life, this.tmp);
        const pops = q > 0.6 ? 3 : 1;
        for (let k = 0; k < pops; k++) {
          this.sparks.spawn({
            x: p.x + (this.rnd() - 0.5) * 0.8,
            y: p.y + (this.rnd() - 0.5) * 0.8,
            z: p.z + (this.rnd() - 0.5) * 0.8,
            vx: 0,
            vy: -0.5,
            vz: 0,
            birth: t + life + this.rnd() * 0.35,
            life: 0.07 + this.rnd() * 0.06,
            drag: 0,
            gravity: 0,
            r: 30,
            g: 29,
            b: 26,
            size: 0.16,
            trail: 0,
            flicker: 0,
            fade: 2,
            seed: this.rnd() * 100,
          });
        }
      }
    }
    this.sparks.spawn({ x, y, z, vx: 0, vy: 0, vz: 0, birth: t, life: 0.06, drag: 0, gravity: 0, r: 7, g: 6, b: 4.5, size: 0.55 * Math.sqrt(P), trail: 0, flicker: 0, fade: 3, seed: 0 });
    const lc = type === "willow" || type === "crackle" ? [1, 0.7, 0.3] : color;
    this.lights.push({ x, y, z, r: lc[0], g: lc[1], b: lc[2], peak: 2600 * P, born: t, decay: type === "willow" ? 1.6 : 0.9 });
    this.booms.push({ x, y, z, t, size: P, type });
    const puffs = Math.round(8 * P * q);
    for (let i = 0; i < puffs; i++) {
      const [dx, dy, dz] = this.dir(i, puffs, 1);
      const v = 2 + this.rnd() * 3;
      this.smoke.spawn({
        x: x + dx * 2,
        y: y + dy * 2,
        z: z + dz * 2,
        vx: dx * v,
        vy: dy * v,
        vz: dz * v,
        birth: t + 0.05,
        life: 9 + this.rnd() * 5,
        drag: 0.6,
        rise: 0.25,
        flashR: lc[0] * 2.2,
        flashG: lc[1] * 2.2,
        flashB: lc[2] * 2.2,
        size: 3 + this.rnd() * 3,
        growth: 0.3,
        opacity: 0.1,
        flashDecay: 3,
        seed: this.rnd(),
      });
    }
  }

  launchTrail(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, t0: number, dur: number) {
    const n = Math.round(60 * this.quality);
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const e = 1 - (1 - u) * (1 - u);
      this.sparks.spawn({
        x: x0 + (x1 - x0) * e,
        y: y0 + (y1 - y0) * e,
        z: z0 + (z1 - z0) * e,
        vx: (this.rnd() - 0.5) * 1.5,
        vy: -2 - this.rnd() * 2,
        vz: (this.rnd() - 0.5) * 1.5,
        birth: t0 + u * dur,
        life: 0.5 + this.rnd() * 0.5,
        drag: 2,
        gravity: 3,
        r: 7,
        g: 4.5,
        b: 1.6,
        size: 0.05,
        trail: 0.05,
        flicker: 40,
        fade: 1,
        seed: this.rnd() * 100,
      });
    }
  }

  exhaust(x: number, y: number, z: number, vx: number, vy: number, vz: number, t: number, dt: number, rate: number, power: number) {
    const n = Math.floor(rate * dt * this.quality + this.rnd());
    for (let i = 0; i < n; i++) {
      const sp = 6 + this.rnd() * 6;
      const a = this.rnd() * Math.PI * 2;
      const c = this.rnd() * 0.55;
      const hot = this.rnd() < 0.25;
      this.sparks.spawn({
        x: x + (this.rnd() - 0.5) * 0.06,
        y: y + (this.rnd() - 0.5) * 0.06,
        z: z + this.rnd() * 0.05,
        vx: vx * 0.25 + Math.cos(a) * c * sp,
        vy: vy * 0.25 + Math.sin(a) * c * sp + 0.6,
        vz: vz * 0.2 + sp,
        birth: t - this.rnd() * dt,
        life: 0.22 + this.rnd() * 0.45 * power,
        drag: 3.2,
        gravity: 5,
        r: hot ? 16 : 11,
        g: hot ? 10 : 4.6,
        b: hot ? 4.5 : 0.9,
        size: hot ? 0.017 : 0.013,
        trail: 0.05,
        flicker: hot ? 0 : 45,
        fade: 1,
        seed: this.rnd() * 100,
      });
    }
  }

  trailSmoke(x: number, y: number, z: number, t: number, dt: number, rate: number) {
    const n = Math.floor(rate * dt * this.quality + this.rnd());
    for (let i = 0; i < n; i++) {
      this.smoke.spawn({
        x: x + (this.rnd() - 0.5) * 0.1,
        y: y + (this.rnd() - 0.5) * 0.1,
        z: z + 0.2,
        vx: (this.rnd() - 0.5) * 0.8,
        vy: (this.rnd() - 0.5) * 0.5 + 0.2,
        vz: 1 + this.rnd(),
        birth: t,
        life: 2.6 + this.rnd() * 1.6,
        drag: 1.2,
        rise: 0.35,
        flashR: 1.6,
        flashG: 0.7,
        flashB: 0.25,
        size: 0.22,
        growth: 1.5,
        opacity: 0.2,
        flashDecay: 3.5,
        seed: this.rnd(),
      });
    }
  }

  glint(x: number, y: number, z: number, t: number, nx: number, strength: number) {
    const n = Math.round(10 * this.quality);
    for (let i = 0; i < n; i++) {
      const a = this.rnd() * Math.PI * 2;
      const sp = 1.5 + this.rnd() * 2.5;
      this.sparks.spawn({
        x,
        y,
        z,
        vx: nx * (1 + this.rnd() * 2) + Math.cos(a) * sp * 0.4,
        vy: Math.sin(a) * sp * 0.6 + 0.8,
        vz: (this.rnd() - 0.5) * sp,
        birth: t,
        life: 0.35 + this.rnd() * 0.35,
        drag: 2.5,
        gravity: 3,
        r: 9 * strength,
        g: 6.5 * strength,
        b: 2 * strength,
        size: 0.03,
        trail: 0.06,
        flicker: 30,
        fade: 1,
        seed: this.rnd() * 100,
      });
    }
  }

  impact(x: number, y: number, z: number, t: number) {
    for (let i = 0; i < 28 * this.quality; i++) {
      const [dx, dy, dz] = this.dir(i, 28, 1);
      const sp = 4 + this.rnd() * 6;
      this.sparks.spawn({
        x,
        y,
        z,
        vx: dx * sp,
        vy: dy * sp + 2,
        vz: dz * sp + 6,
        birth: t,
        life: 0.4 + this.rnd() * 0.5,
        drag: 2,
        gravity: 9,
        r: 10,
        g: 5,
        b: 1.4,
        size: 0.04,
        trail: 0.06,
        flicker: 30,
        fade: 1,
        seed: this.rnd() * 100,
      });
    }
    for (let i = 0; i < 6; i++) {
      this.smoke.spawn({
        x,
        y,
        z,
        vx: (this.rnd() - 0.5) * 2,
        vy: (this.rnd() - 0.5) * 1.5,
        vz: 1 + this.rnd() * 2,
        birth: t,
        life: 2.5,
        drag: 1,
        rise: 0.4,
        flashR: 2,
        flashG: 1,
        flashB: 0.3,
        size: 0.6,
        growth: 1.2,
        opacity: 0.4,
        flashDecay: 4,
        seed: this.rnd(),
      });
    }
  }

  fizzle(x: number, y: number, z: number, t: number) {
    for (let i = 0; i < 18; i++) {
      const [dx, dy, dz] = this.dir(i, 18, 1);
      this.sparks.spawn({
        x,
        y,
        z,
        vx: dx * 2,
        vy: dy * 2 + 0.5,
        vz: dz * 2,
        birth: t + this.rnd() * 0.3,
        life: 0.3 + this.rnd() * 0.3,
        drag: 2,
        gravity: 6,
        r: 5,
        g: 2.2,
        b: 0.6,
        size: 0.03,
        trail: 0.03,
        flicker: 50,
        fade: 1,
        seed: this.rnd() * 100,
      });
    }
    for (let i = 0; i < 10; i++) {
      this.smoke.spawn({
        x: x + (this.rnd() - 0.5) * 0.4,
        y: y + (this.rnd() - 0.5) * 0.4,
        z: z + (this.rnd() - 0.5) * 0.4,
        vx: (this.rnd() - 0.5) * 1.6,
        vy: this.rnd() * 1.2,
        vz: (this.rnd() - 0.5) * 1.6,
        birth: t + this.rnd() * 0.25,
        life: 4 + this.rnd() * 2,
        drag: 1.4,
        rise: 0.5,
        flashR: 0.5,
        flashG: 0.25,
        flashB: 0.1,
        size: 0.6 + this.rnd() * 0.5,
        growth: 0.9,
        opacity: 0.55,
        flashDecay: 2,
        seed: this.rnd(),
      });
    }
  }
}
