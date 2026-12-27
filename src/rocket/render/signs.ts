import * as THREE from "three";
import type { CityId } from "../cities";
import type { GeoBuilder } from "./geom";

const SHOPS = ["BAKERY", "PHARMACY", "CAFÉ", "LAUNDROMAT", "DELI", "BOOKS", "FLOWERS", "PIZZA", "NOODLE BAR", "HARDWARE", "BARBER", "WINE & SPIRITS", "TAILOR", "GROCERY", "OPTICIAN", "RECORDS"];
const BLADES = ["HOTEL", "BAR", "DINER", "JAZZ", "CINEMA", "OPEN", "TATTOO", "DANCE"];
const NEON = ["#ff3b4a", "#3bffb0", "#ffd04a", "#58a8ff", "#ff6ad5", "#ff8c3b", "#9dff5a", "#fff2d6"];
const FASCIA_FONTS = ["700 40px Georgia, serif", "800 38px Arial, Helvetica, sans-serif", "700 36px 'Courier New', monospace", "italic 700 40px Georgia, serif"];

const FASCIA_ROWS = 16;
const ATLAS = 1024;

export const JP_FONT_FAMILY = "RocketJP";
export const JP_FONT = `"${JP_FONT_FAMILY}", "Hiragino Kaku Gothic ProN", "Hiragino Sans", "Yu Gothic", "Noto Sans CJK JP", "Noto Sans JP", Meiryo, sans-serif`;
const JP_FONT_URL = "/rocket/fonts/rocket-jp.woff";
let jpFont: Promise<void> | null = null;

export function loadJapaneseFont(): Promise<void> {
  jpFont ??= new FontFace(JP_FONT_FAMILY, `url(${JP_FONT_URL}) format("woff")`, { weight: "800" })
    .load()
    .then((f) => {
      document.fonts.add(f);
    })
    .catch(() => {
      jpFont = null;
    });
  return jpFont;
}

export const JP_BLADES = ["カラオケ", "居酒屋", "ラーメン", "焼肉", "寿司", "ホテル", "珈琲", "麻雀", "古着", "漫画喫茶", "餃子", "くすり"];
export const JP_SHOPS = ["ラーメン 一番", "居酒屋 さくら", "回転寿司", "ドラッグストア", "コーヒー", "牛丼", "そば・うどん", "古着屋", "書店", "百円ショップ", "焼鳥", "たこ焼き", "花屋", "パン工房", "めがね", "靴"];
export const JP_BOARDS = ["カラオケ", "英会話", "歯科", "美容室", "ネイル", "整体", "ダーツ BAR", "麻雀", "まんが喫茶", "焼鳥", "占い", "ジム 24h", "居酒屋", "BAR", "カフェ", "ゲーム", "学習塾", "スナック", "鍼灸", "写真館", "ホテル"];
export const JP_BANNERS = ["謹賀新年", "2027", "あけましておめでとう"];
export const JP_EXTRA = "渋谷SHIBUYAカウントダウンつめたいあたたかい0123456789:";

const SIGN_PAL: [string, string, string, boolean][] = [
  ["#f6f2e8", "#d91c1c", "#d91c1c", false],
  ["#c9121c", "#fff4e0", "#ffd23c", false],
  ["#ffd21f", "#141414", "#141414", false],
  ["#08080b", "#ff4fb8", "#ff4fb8", true],
  ["#1640a8", "#ffffff", "#ffffff", false],
  ["#07090b", "#45f0ff", "#45f0ff", true],
  ["#0e7a3e", "#ffffff", "#ffe066", false],
  ["#ff7a1a", "#ffffff", "#5a1d00", false],
  ["#f6f2e8", "#1640a8", "#1640a8", false],
  ["#08080b", "#ffd23c", "#ffd23c", true],
];

type Rect = [number, number, number, number];
export type PanelKind = "board" | "vend" | "screen" | "blade";

const SW = 2048;
const SH = 1280;
const JP_LAYOUT = {
  blade: (i: number): Rect => [i * 170, 0, 170, 420],
  fascia: (i: number): Rect => [(i % 2) * 512, 420 + Math.floor(i / 2) * 56, 512, 56],
  board: (i: number): Rect => [1024 + (i % 3) * 256, 420 + Math.floor(i / 3) * 64, 256, 64],
  vend: (i: number): Rect => [1792 + (i % 2) * 128, 420 + Math.floor(i / 2) * 224, 128, 224],
  banner: (i: number): Rect => [i * 682, 868, 682, 78],
  screen: (i: number): Rect => [i * 512, 1024, 512, 256],
};
const JP_COUNT = { blade: JP_BLADES.length, fascia: JP_SHOPS.length, board: JP_BOARDS.length, vend: 4, banner: JP_BANNERS.length, screen: 4 };

function uvOf([x, y, w, h]: Rect, e = 2): Rect {
  return [(x + e) / SW, 1 - (y + h - e) / SH, (x + w - e) / SW, 1 - (y + e) / SH];
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

function verticalText(g: CanvasRenderingContext2D, word: string, cx: number, top: number, height: number, size: number) {
  const chars = [...word];
  const step = height / chars.length;
  chars.forEach((ch, k) => {
    const cy = top + step * (k + 0.5);
    if (ch === "ー") {
      g.save();
      g.translate(cx, cy);
      g.rotate(Math.PI / 2);
      g.fillText(ch, 0, 0);
      g.restore();
    } else g.fillText(ch, cx, cy, size * 1.1);
  });
}

function paintShibuya(g: CanvasRenderingContext2D, displayFont: string) {
  g.fillStyle = "#050507";
  g.fillRect(0, 0, SW, SH);
  g.textAlign = "center";
  g.textBaseline = "middle";

  JP_BLADES.forEach((word, i) => {
    const [x, y, w, h] = JP_LAYOUT.blade(i);
    const [bg, fg, edge, neon] = SIGN_PAL[i % SIGN_PAL.length];
    g.fillStyle = bg;
    roundRect(g, x + 4, y + 4, w - 8, h - 8, 10);
    g.fill();
    g.strokeStyle = edge;
    g.lineWidth = 5;
    roundRect(g, x + 13, y + 13, w - 26, h - 26, 6);
    g.stroke();
    const n = [...word].length;
    const size = Math.min(w * 0.6, ((h - 60) / n) * 0.9);
    g.font = `800 ${Math.round(size)}px ${JP_FONT}`;
    g.fillStyle = fg;
    if (neon) {
      g.shadowColor = fg;
      g.shadowBlur = 12;
    }
    verticalText(g, word, x + w / 2, y + 30, h - 60, size);
    g.shadowBlur = 0;
  });

  JP_SHOPS.forEach((word, i) => {
    const [x, y, w, h] = JP_LAYOUT.fascia(i);
    const [bg, fg, edge, neon] = SIGN_PAL[(i + 3) % SIGN_PAL.length];
    g.fillStyle = bg;
    g.fillRect(x + 2, y + 2, w - 4, h - 4);
    g.fillStyle = edge;
    g.fillRect(x + 2, y + 2, w - 4, 4);
    g.fillRect(x + 2, y + h - 6, w - 4, 4);
    g.font = `800 36px ${JP_FONT}`;
    g.fillStyle = fg;
    if (neon) {
      g.shadowColor = fg;
      g.shadowBlur = 8;
    }
    g.fillText(word, x + w / 2, y + h / 2 + 1, w * 0.86);
    g.shadowBlur = 0;
  });

  JP_BOARDS.forEach((word, i) => {
    const [x, y, w, h] = JP_LAYOUT.board(i);
    const [bg, fg, edge, neon] = SIGN_PAL[(i * 7 + 1) % SIGN_PAL.length];
    g.fillStyle = bg;
    g.fillRect(x + 2, y + 2, w - 4, h - 4);
    g.strokeStyle = edge;
    g.lineWidth = 3;
    g.strokeRect(x + 7, y + 7, w - 14, h - 14);
    g.font = `800 34px ${JP_FONT}`;
    g.fillStyle = fg;
    if (neon) {
      g.shadowColor = fg;
      g.shadowBlur = 8;
    }
    g.fillText(word, x + w / 2, y + h / 2 + 1, w * 0.84);
    g.shadowBlur = 0;
  });

  const bodies = ["#eeeeec", "#c8141e", "#1a54c8", "#eeeeec"];
  const cans = ["#d91c1c", "#1640a8", "#f2b705", "#0e7a3e", "#8a4b1f", "#ff7a1a", "#ffffff", "#5a2dff"];
  for (let i = 0; i < JP_COUNT.vend; i++) {
    const [x, y, w, h] = JP_LAYOUT.vend(i);
    g.fillStyle = bodies[i];
    g.fillRect(x + 2, y + 2, w - 4, h - 4);
    g.fillStyle = "#eef6ff";
    g.fillRect(x + 9, y + 10, w - 18, 118);
    for (let r = 0; r < 3; r++) {
      for (let k = 0; k < 5; k++) {
        g.fillStyle = cans[(i * 3 + r * 5 + k * 2) % cans.length];
        roundRect(g, x + 14 + k * 21, y + 16 + r * 38, 15, 26, 4);
        g.fill();
        g.fillStyle = "#c9ced6";
        g.fillRect(x + 15 + k * 21, y + 16 + r * 38, 13, 4);
      }
      g.fillStyle = "#30343a";
      g.fillRect(x + 12, y + 44 + r * 38, w - 24, 3);
    }
    g.fillStyle = i === 3 ? "#d91c1c" : "#2a6be0";
    g.fillRect(x + 9, y + 132, w - 18, 16);
    g.font = `800 12px ${JP_FONT}`;
    g.fillStyle = "#ffffff";
    g.fillText(i === 3 ? "あたたかい" : "つめたい", x + w / 2, y + 140.5);
    g.fillStyle = "#1c1e22";
    g.fillRect(x + 76, y + 156, 34, 30);
    g.fillStyle = "#3df07a";
    g.fillRect(x + 80, y + 160, 26, 8);
    g.fillStyle = "#0a0b0d";
    g.fillRect(x + 14, y + 196, w - 28, 18);
  }

  JP_BANNERS.forEach((word, i) => {
    const [x, y, w, h] = JP_LAYOUT.banner(i);
    g.clearRect(x, y, w, h);
    const latin = /^[0-9 ]+$/.test(word);
    g.font = latin ? `400 60px ${displayFont}` : `800 54px ${JP_FONT}`;
    g.lineWidth = 8;
    g.strokeStyle = "rgba(20,10,10,0.85)";
    g.strokeText(word, x + w / 2, y + h / 2 + 3, w - 30);
    g.fillStyle = i === 1 ? "#ffc531" : "#fff6e6";
    g.fillText(word, x + w / 2, y + h / 2 + 3, w - 30);
  });

  const screen = (i: number, a: string, b: string, draw: (x: number, y: number, w: number, h: number) => void) => {
    const [x, y, w, h] = JP_LAYOUT.screen(i);
    const gr = g.createLinearGradient(x, y, x + w, y + h);
    gr.addColorStop(0, a);
    gr.addColorStop(1, b);
    g.fillStyle = gr;
    g.fillRect(x + 2, y + 2, w - 4, h - 4);
    draw(x, y, w, h);
  };
  screen(0, "#ff3fa4", "#4b2dff", (x, y, w, h) => {
    g.font = `400 58px ${displayFont}`;
    g.fillStyle = "#ffffff";
    g.fillText("HAPPY NEW YEAR", x + w / 2, y + h * 0.33, w - 40);
    g.font = `400 104px ${displayFont}`;
    g.fillStyle = "#ffd23c";
    g.fillText("2027", x + w / 2, y + h * 0.7);
  });
  screen(1, "#170b33", "#020206", (x, y, w, h) => {
    g.strokeStyle = "rgba(255,197,49,0.55)";
    g.lineWidth = 3;
    for (let k = 0; k < 24; k++) {
      const t = (k / 24) * Math.PI * 2;
      g.beginPath();
      g.moveTo(x + w / 2 + Math.cos(t) * 40, y + h / 2 + Math.sin(t) * 40);
      g.lineTo(x + w / 2 + Math.cos(t) * 240, y + h / 2 + Math.sin(t) * 240);
      g.stroke();
    }
    g.font = `400 140px ${displayFont}`;
    g.fillStyle = "#ffc531";
    g.shadowColor = "#ffc531";
    g.shadowBlur = 16;
    g.fillText("2027", x + w / 2, y + h / 2 + 6);
    g.shadowBlur = 0;
  });
  screen(2, "#ff5a1f", "#b8101a", (x, y, w, h) => {
    g.font = `800 132px ${JP_FONT}`;
    g.fillStyle = "#ffffff";
    g.fillText("渋谷", x + w / 2, y + h * 0.43);
    g.font = `400 40px ${displayFont}`;
    g.fillText("SHIBUYA", x + w / 2, y + h * 0.83);
  });
  screen(3, "#00b3a4", "#0a3d91", (x, y, w, h) => {
    g.font = `800 52px ${JP_FONT}`;
    g.fillStyle = "#ffffff";
    g.fillText("カウントダウン", x + w / 2, y + h * 0.3, w - 40);
    g.font = `400 100px ${displayFont}`;
    g.fillStyle = "#e9fffb";
    g.fillText("00:00", x + w / 2, y + h * 0.68);
  });
}

function paintClassic(g: CanvasRenderingContext2D, displayFont: string) {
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
}

export class SignAtlas {
  readonly texture: THREE.CanvasTexture;
  readonly material: THREE.MeshBasicMaterial;
  readonly japanese: boolean;

  constructor(displayFont: string, city: CityId = "newyork") {
    this.japanese = city === "shibuya";
    const c = document.createElement("canvas");
    if (this.japanese) {
      c.width = SW;
      c.height = SH;
      paintShibuya(c.getContext("2d")!, displayFont);
    } else {
      c.width = c.height = ATLAS;
      paintClassic(c.getContext("2d")!, displayFont);
    }
    this.texture = new THREE.CanvasTexture(c);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.texture.generateMipmaps = true;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.material = new THREE.MeshBasicMaterial({ map: this.texture, vertexColors: true, alphaTest: 0.35, fog: true, side: THREE.DoubleSide });
  }

  private faceX(B: GeoBuilder, [u0, v0, u1, v1]: Rect, side: 1 | -1, x: number, y0: number, y1: number, d0: number, d1: number) {
    const zA = -d1;
    const zB = -d0;
    const uv: [number, number][] = [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ];
    if (side === 1) B.quad({ x, y: y0, z: zA }, { x, y: y0, z: zB }, { x, y: y1, z: zB }, { x, y: y1, z: zA }, [1, 1, 1, 1], uv);
    else B.quad({ x, y: y0, z: zB }, { x, y: y0, z: zA }, { x, y: y1, z: zA }, { x, y: y1, z: zB }, [1, 1, 1, 1], uv);
  }

  panel(B: GeoBuilder, kind: PanelKind, i: number, side: 1 | -1, x: number, y0: number, y1: number, d0: number, d1: number, glow: number) {
    B.setColor(glow, glow, glow);
    this.faceX(B, uvOf(JP_LAYOUT[kind](i % JP_COUNT[kind])), side, x, y0, y1, d0, d1);
  }

  panelZ(B: GeoBuilder, kind: PanelKind, i: number, z: number, xa: number, xb: number, y0: number, y1: number, facing: 1 | -1, glow: number) {
    const [u0, v0, u1, v1] = uvOf(JP_LAYOUT[kind](i % JP_COUNT[kind]));
    const x0 = Math.min(xa, xb);
    const x1 = Math.max(xa, xb);
    B.setColor(glow, glow, glow);
    if (facing === 1)
      B.quad({ x: x0, y: y0, z }, { x: x1, y: y0, z }, { x: x1, y: y1, z }, { x: x0, y: y1, z }, [1, 1, 1, 1], [
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v1],
      ]);
    else
      B.quad({ x: x1, y: y0, z }, { x: x0, y: y0, z }, { x: x0, y: y1, z }, { x: x1, y: y1, z }, [1, 1, 1, 1], [
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v1],
      ]);
  }


  private uvFascia(i: number): [number, number, number, number] {
    const r = i % FASCIA_ROWS;
    const v1 = 1 - (r * (ATLAS / 2 / FASCIA_ROWS)) / ATLAS;
    const v0 = v1 - ATLAS / 2 / FASCIA_ROWS / ATLAS;
    return [0.02, v0 + 0.001, 0.98, v1 - 0.001];
  }

  fascia(B: GeoBuilder, i: number, side: 1 | -1, x: number, y0: number, y1: number, d0: number, d1: number) {
    if (this.japanese) {
      B.setColor(1.9, 1.9, 1.9);
      this.faceX(B, uvOf(JP_LAYOUT.fascia(i % JP_COUNT.fascia)), side, x, y0, y1, d0, d1);
      return;
    }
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
    const k = i % (this.japanese ? JP_COUNT.blade : BLADES.length);
    const [u0, v0, u1, v1] = this.japanese ? uvOf(JP_LAYOUT.blade(k)) : [(k * (ATLAS / 2 / BLADES.length)) / ATLAS, 0, (k * (ATLAS / 2 / BLADES.length)) / ATLAS + ATLAS / 2 / BLADES.length / ATLAS, 0.5];
    const x0 = Math.min(xa, xb);
    const x1 = Math.max(xa, xb);
    const glow = this.japanese ? 1.7 : 3.2;
    B.setColor(glow, glow, glow);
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
    if (this.japanese) return uvOf(JP_LAYOUT.banner(variant % JP_COUNT.banner));
    const bh = 1 / 2 / 3;
    const v1 = 0.5 - variant * bh;
    return [0.5, v1 - bh, 1, v1];
  }
}
