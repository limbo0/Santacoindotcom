import * as THREE from "three";
import type { GeoBuilder } from "./geom";

const SHOPS = ["BAKERY", "PHARMACY", "CAFÉ", "LAUNDROMAT", "DELI", "BOOKS", "FLOWERS", "PIZZA", "NOODLE BAR", "HARDWARE", "BARBER", "WINE & SPIRITS", "TAILOR", "GROCERY", "OPTICIAN", "RECORDS"];
const BLADES = ["HOTEL", "BAR", "DINER", "JAZZ", "CINEMA", "OPEN", "TATTOO", "DANCE"];
const NEON = ["#ff3b4a", "#3bffb0", "#ffd04a", "#58a8ff", "#ff6ad5", "#ff8c3b", "#9dff5a", "#fff2d6"];
const FASCIA_FONTS = ["700 40px Georgia, serif", "800 38px Arial, Helvetica, sans-serif", "700 36px 'Courier New', monospace", "italic 700 40px Georgia, serif"];

const FASCIA_ROWS = 16;
const ATLAS = 1024;

export class SignAtlas {
  readonly texture: THREE.CanvasTexture;
  readonly material: THREE.MeshBasicMaterial;

  constructor(displayFont: string) {
    const c = document.createElement("canvas");
    c.width = c.height = ATLAS;
    const g = c.getContext("2d")!;
    g.fillStyle = "#000";
    g.fillRect(0, 0, ATLAS, ATLAS);
    const rowH = ATLAS / 2 / FASCIA_ROWS;
    for (let i = 0; i < FASCIA_ROWS; i++) {
      const y = i * rowH;
      g.fillStyle = i % 3 === 0 ? "#0d0f12" : i % 3 === 1 ? "#1a0d0b" : "#0b130e";
      g.fillRect(0, y, ATLAS, rowH);
      g.font = FASCIA_FONTS[i % FASCIA_FONTS.length];
      g.textAlign = "center";
      g.textBaseline = "middle";
      const col = i % 4 === 0 ? "#fff1d0" : i % 4 === 1 ? "#ffd27a" : i % 4 === 2 ? "#f5f5f0" : NEON[i % NEON.length];
      g.shadowColor = col;
      g.shadowBlur = 6;
      g.fillStyle = col;
      g.fillText(SHOPS[i % SHOPS.length], ATLAS / 2, y + rowH / 2 + 1, ATLAS * 0.9);
      g.shadowBlur = 0;
    }
    const bladeW = ATLAS / 2 / BLADES.length;
    for (let i = 0; i < BLADES.length; i++) {
      const x = i * bladeW;
      const y = ATLAS / 2;
      g.fillStyle = "#07080a";
      g.fillRect(x, y, bladeW, ATLAS / 2);
      g.strokeStyle = NEON[(i + 3) % NEON.length];
      g.lineWidth = 3;
      g.shadowColor = g.strokeStyle;
      g.shadowBlur = 10;
      g.strokeRect(x + 6, y + 6, bladeW - 12, ATLAS / 2 - 12);
      const word = BLADES[i];
      g.font = "800 46px Arial, Helvetica, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillStyle = NEON[i % NEON.length];
      g.shadowColor = NEON[i % NEON.length];
      g.shadowBlur = 14;
      const step = (ATLAS / 2 - 40) / word.length;
      for (let k = 0; k < word.length; k++) g.fillText(word[k], x + bladeW / 2, y + 20 + step * (k + 0.5));
      g.shadowBlur = 0;
    }
    const bx = ATLAS / 2;
    const bh = ATLAS / 2 / 3;
    const banners = ["HAPPY NEW YEAR", "2027", "CHEERS TO 2027"];
    for (let i = 0; i < 3; i++) {
      const y = ATLAS / 2 + i * bh;
      g.clearRect(bx, y, ATLAS / 2, bh);
      g.font = `400 64px ${displayFont}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineWidth = 8;
      g.strokeStyle = "rgba(20,10,10,0.85)";
      g.strokeText(banners[i], bx + ATLAS / 4, y + bh / 2 + 4, ATLAS / 2 - 30);
      g.fillStyle = i === 1 ? "#ffc531" : "#fff6e6";
      g.fillText(banners[i], bx + ATLAS / 4, y + bh / 2 + 4, ATLAS / 2 - 30);
    }
    this.texture = new THREE.CanvasTexture(c);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.texture.generateMipmaps = true;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.material = new THREE.MeshBasicMaterial({ map: this.texture, vertexColors: true, alphaTest: 0.35, fog: true, side: THREE.DoubleSide });
  }

  private uvFascia(i: number): [number, number, number, number] {
    const r = i % FASCIA_ROWS;
    const v1 = 1 - (r * (ATLAS / 2 / FASCIA_ROWS)) / ATLAS;
    const v0 = v1 - ATLAS / 2 / FASCIA_ROWS / ATLAS;
    return [0.02, v0 + 0.001, 0.98, v1 - 0.001];
  }

  fascia(B: GeoBuilder, i: number, side: 1 | -1, x: number, y0: number, y1: number, d0: number, d1: number) {
    const [u0, v0, u1, v1] = this.uvFascia(i);
    B.setColor(2.2, 2.2, 2.2);
    const zA = -d1;
    const zB = -d0;
    if (side === 1)
      B.quad({ x, y: y0, z: zA }, { x, y: y0, z: zB }, { x, y: y1, z: zB }, { x, y: y1, z: zA }, [1, 1, 1, 1], [
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v1],
      ]);
    else
      B.quad({ x, y: y0, z: zB }, { x, y: y0, z: zA }, { x, y: y1, z: zA }, { x, y: y1, z: zB }, [1, 1, 1, 1], [
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v1],
      ]);
  }

  blade(B: GeoBuilder, i: number, xa: number, xb: number, y0: number, y1: number, zA: number, zB: number) {
    const k = i % BLADES.length;
    const u0 = (k * (ATLAS / 2 / BLADES.length)) / ATLAS;
    const u1 = u0 + ATLAS / 2 / BLADES.length / ATLAS;
    const v0 = 0.0;
    const v1 = 0.5;
    const x0 = Math.min(xa, xb);
    const x1 = Math.max(xa, xb);
    B.setColor(3.2, 3.2, 3.2);
    const uv: [number, number][] = [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ];
    B.quad({ x: x0, y: y0, z: zB + 0.002 }, { x: x1, y: y0, z: zB + 0.002 }, { x: x1, y: y1, z: zB + 0.002 }, { x: x0, y: y1, z: zB + 0.002 }, [1, 1, 1, 1], [
      [uv[0][0], uv[0][1]],
      [uv[1][0], uv[1][1]],
      [uv[1][0], uv[2][1]],
      [uv[0][0], uv[3][1]],
    ]);
    B.quad({ x: x1, y: y0, z: zA - 0.002 }, { x: x0, y: y0, z: zA - 0.002 }, { x: x0, y: y1, z: zA - 0.002 }, { x: x1, y: y1, z: zA - 0.002 }, [1, 1, 1, 1], [
      [uv[0][0], uv[0][1]],
      [uv[1][0], uv[1][1]],
      [uv[1][0], uv[2][1]],
      [uv[0][0], uv[3][1]],
    ]);
  }

  bannerUV(variant: number): [number, number, number, number] {
    const bh = 1 / 2 / 3;
    const v1 = 0.5 - variant * bh;
    return [0.5, v1 - bh, 1, v1];
  }
}
