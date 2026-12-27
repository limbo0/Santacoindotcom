import { clockAt, GAME_TICKS, TICK_RATE, type RocketState } from "../sim";

export type HudMode = "all" | "clock" | "none";

export interface HudFonts {
  display: string;
  body: string;
}

interface Popup {
  text: string;
  total: number;
  born: number;
  x: number;
  y: number;
  color: string;
  scale: number;
}

const GOLD = "#ffc531";
const SNOW = "#fff6e6";
const CANDY = "#e8222e";

export class Hud {
  readonly canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private popups: Popup[] = [];
  private comboPulse = -10;
  private hitFlash = -10;
  private fizzleAt = -1;
  private midnightAt = -1;
  private shownScore = 0;
  private frozenClock: string | null = null;

  constructor(
    private fonts: HudFonts,
    width: number,
    height: number,
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = width;
    this.canvas.height = height;
    this.g = this.canvas.getContext("2d")!;
  }

  resize(width: number, height: number) {
    this.canvas.width = width;
    this.canvas.height = height;
  }

  freezeClock(text: string | null) {
    this.frozenClock = text;
  }

  onLight(points: number, sx: number, sy: number, t: number) {
    const last = this.popups[this.popups.length - 1];
    if (last && t - last.born < 0.35) {
      last.total += points;
      last.text = `+${last.total}`;
      last.born = t;
      last.x += (sx - last.x) * 0.5;
      last.y += (sy - last.y) * 0.5;
      return;
    }
    this.popups.push({ text: `+${points}`, total: points, born: t, x: sx, y: sy, color: GOLD, scale: 1 });
    if (this.popups.length > 12) this.popups.shift();
  }

  onCombo(t: number) {
    this.comboPulse = t;
  }

  onHit(t: number) {
    this.hitFlash = t;
  }

  onFizzle(t: number) {
    this.fizzleAt = t;
  }

  onMidnight(t: number) {
    this.midnightAt = t;
  }

  reset() {
    this.popups = [];
    this.comboPulse = this.hitFlash = -10;
    this.fizzleAt = this.midnightAt = -1;
    this.shownScore = 0;
  }

  private text(s: string, x: number, y: number, size: number, color: string, font: string, align: CanvasTextAlign = "center", stroke = 0.14) {
    const g = this.g;
    g.font = `400 ${Math.round(size)}px ${font}`;
    g.textAlign = align;
    g.textBaseline = "middle";
    g.lineJoin = "round";
    g.lineWidth = Math.max(2, size * stroke);
    g.strokeStyle = "rgba(11,18,48,0.82)";
    g.strokeText(s, x, y);
    g.fillStyle = color;
    g.fillText(s, x, y);
  }

  draw(s: RocketState, t: number, mode: HudMode, started: boolean) {
    const g = this.g;
    const W = this.canvas.width;
    const H = this.canvas.height;
    g.clearRect(0, 0, W, H);
    if (mode === "none") return;
    const u = Math.min(W, H * 0.75);
    const top = Math.max(H * 0.035, u * 0.05);
    const clock = this.frozenClock ?? clockAt(s.tick);
    const left = GAME_TICKS - s.tick;
    const urgent = left <= TICK_RATE * 10 && !s.over;
    const beat = urgent ? 1 + 0.06 * Math.max(0, Math.cos(((s.tick % TICK_RATE) / TICK_RATE) * Math.PI * 2)) : 1;
    const clockSize = u * 0.135 * beat;
    const g1 = g.createLinearGradient(0, top, 0, top + clockSize);
    g1.addColorStop(0, "#fff3c4");
    g1.addColorStop(1, urgent ? "#ff9a3c" : GOLD);
    g.save();
    g.shadowColor = urgent ? "rgba(255,120,40,0.75)" : "rgba(255,197,49,0.55)";
    g.shadowBlur = u * 0.04;
    this.text(clock, W / 2, top + clockSize * 0.55, clockSize, "#fff", this.fonts.display, "center", 0.12);
    g.restore();
    g.font = `400 ${Math.round(clockSize)}px ${this.fonts.display}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = g1;
    g.fillText(clock, W / 2, top + clockSize * 0.55);

    if (!started || mode === "clock") return;
    this.shownScore += (s.score - this.shownScore) * 0.25;
    if (Math.abs(s.score - this.shownScore) < 1) this.shownScore = s.score;
    const row = top + clockSize * 1.25;
    const small = u * 0.052;
    this.text(Math.round(this.shownScore).toLocaleString("en-US"), W / 2, row + small * 0.4, small * 1.05, SNOW, this.fonts.display);

    const cp = Math.max(0, 1 - (t - this.comboPulse) / 0.45);
    const combo = Math.max(1, s.combo);
    if (combo > 1 || cp > 0) {
      const cs = small * 1.25 * (1 + cp * 0.45);
      this.text(`x${combo}`, W - u * 0.07, row + small * 0.4, cs, combo >= 6 ? CANDY : GOLD, this.fonts.display, "right");
    }
    const bw = u * 0.2;
    const bh = u * 0.016;
    const bx = u * 0.07;
    const by = row + small * 0.4 - bh / 2;
    g.fillStyle = "rgba(11,18,48,0.7)";
    g.beginPath();
    g.roundRect(bx - 3, by - 3, bw + 6, bh + 6, bh);
    g.fill();
    const hf = Math.max(0, 1 - (t - this.hitFlash) / 0.5);
    const fill = g.createLinearGradient(bx, 0, bx + bw, 0);
    fill.addColorStop(0, "#ff7a1a");
    fill.addColorStop(1, "#ffe27a");
    g.fillStyle = hf > 0 && Math.floor(t * 20) % 2 === 0 ? SNOW : fill;
    g.beginPath();
    g.roundRect(bx, by, Math.max(bh, (bw * s.size) / 100), bh, bh / 2);
    g.fill();

    const now = t;
    this.popups = this.popups.filter((p) => now - p.born < 0.9);
    for (const p of this.popups) {
      const a = (now - p.born) / 0.9;
      g.globalAlpha = 1 - a * a;
      this.text(p.text, p.x, p.y - a * u * 0.09, small * 0.8 * (1 + 0.3 * Math.max(0, 1 - a * 5)), p.color, this.fonts.display);
      g.globalAlpha = 1;
    }

    if (this.fizzleAt >= 0) {
      const a = Math.min(1, (t - this.fizzleAt) / 0.4);
      g.globalAlpha = a;
      this.text("pfft", W / 2, H * 0.45, u * 0.16 * (0.7 + 0.3 * a), SNOW, this.fonts.display);
      this.text(`fizzled at ${clockAt(s.tick)}`, W / 2, H * 0.45 + u * 0.13, u * 0.05, GOLD, this.fonts.display);
      g.globalAlpha = 1;
    }
    if (this.midnightAt >= 0) {
      const a = Math.min(1, Math.max(0, (t - this.midnightAt - 0.6) / 0.6));
      if (a > 0) {
        g.globalAlpha = a;
        this.text("HAPPY NEW YEAR", W / 2, H * 0.36, u * 0.1, SNOW, this.fonts.display);
        this.text("2027", W / 2, H * 0.36 + u * 0.15, u * 0.2, GOLD, this.fonts.display);
        g.globalAlpha = 1;
      }
    }
  }
}
