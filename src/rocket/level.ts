export const STREET_LENGTH = 1800;
export const OBSTACLE_END = 1585;
export const FACADE_MIN = 7.3;
export const FACADE_MAX = 7.9;
export const CROSS_STREET = 16;
export const GROUND_FLOOR = 4.5;
export const FLOOR_H = 3.2;

export type Side = -1 | 1;

export type BuildingStyle = "brick" | "concrete" | "glass" | "plaster";

export interface Building {
  id: number;
  side: Side;
  d0: number;
  d1: number;
  facade: number;
  floors: number;
  height: number;
  style: BuildingStyle;
  seed: number;
  col0: number;
  cols: number;
  bayW: number;
}

export interface Column {
  d: number;
  b: number;
  floors: number;
}

export type ObstacleKind =
  | "powerline"
  | "lights"
  | "banner"
  | "skybridge"
  | "sign"
  | "balcony"
  | "ac"
  | "fireEscape"
  | "flag"
  | "lampPole"
  | "lampHead"
  | "signalPole"
  | "signalArm";

export interface BoxObstacle {
  shape: "box";
  kind: ObstacleKind;
  id: number;
  side: Side | 0;
  d0: number;
  d1: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  seed: number;
}

export interface WireObstacle {
  shape: "wire";
  kind: ObstacleKind;
  id: number;
  side: 0;
  d0: number;
  d1: number;
  y: number;
  sag: number;
  half: number;
  strands: number;
  seed: number;
}

export type Obstacle = BoxObstacle | WireObstacle;

export interface CrossStreet {
  d0: number;
  d1: number;
}

export interface Level {
  seed: number;
  buildings: Building[];
  cols: [Column[], Column[]];

  obstacles: Obstacle[];
  cross: CrossStreet[];
  maxObstacleLength: number;
}

export const sideIndex = (side: Side) => (side + 1) / 2;

export function wireY(w: WireObstacle, x: number): number {
  const u = x / FACADE_MAX;
  return w.y - w.sag * (1 - u * u);
}

export function floorBase(f: number): number {
  return f === 0 ? 0 : GROUND_FLOOR + (f - 1) * FLOOR_H;
}

export function floorAt(y: number): number {
  return y < GROUND_FLOOR ? 0 : 1 + Math.floor((y - GROUND_FLOOR) / FLOOR_H);
}

function mulberry(seed: number) {
  let a = seed | 0;
  return () => {
    let t = (a = (a + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateLevel(seed: number): Level {
  const rnd = mulberry(seed ^ 0x51ed270b);
  const range = (a: number, b: number) => a + (b - a) * rnd();
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const pick = <T,>(items: readonly T[]) => items[Math.floor(rnd() * items.length)];
  const buildings: Building[] = [];
  const cols: [Column[], Column[]] = [[], []];
  const cross: CrossStreet[] = [];
  const obstacles: Obstacle[] = [];
  let nextId = 1;

  const blocks: { d0: number; d1: number }[] = [];
  let d = -int(70, 95);
  while (d < STREET_LENGTH) {
    const len = range(110, 170);
    blocks.push({ d0: d, d1: d + len });
    cross.push({ d0: d + len, d1: d + len + CROSS_STREET });
    d += len + CROSS_STREET;
  }
  const styles: readonly BuildingStyle[] = ["brick", "brick", "concrete", "plaster", "glass", "brick", "plaster"];
  for (const block of blocks) {
    const tall = rnd() < 0.45;
    for (const side of [-1, 1] as const) {
      let b0 = block.d0;
      while (block.d1 - b0 > 0.5) {
        let len = range(9, 24);
        if (block.d1 - (b0 + len) < 8) len = block.d1 - b0;
        const b1 = b0 + len;
        const style = pick(styles);
        const floors = tall ? int(6, 14) : int(3, 8);
        const height = floorBase(floors) + range(0.5, 1.3);
        const bayW = style === "glass" ? range(2.6, 2.9) : range(2.7, 3.4);
        const n = Math.max(1, Math.floor((len - 1.4) / bayW));
        const first = b0 + (len - n * bayW) / 2 + bayW / 2;
        const list = cols[sideIndex(side)];
        const bld: Building = {
          id: nextId++,
          side,
          d0: b0,
          d1: b1,
          facade: range(FACADE_MIN, FACADE_MAX),
          floors,
          height,
          style,
          seed: Math.floor(rnd() * 2147483647),
          col0: list.length,
          cols: n,
          bayW,
        };
        buildings.push(bld);
        for (let i = 0; i < n; i++) list.push({ d: first + i * bayW, b: bld.id, floors });
        b0 = b1;
      }
    }
  }
  const buildingAt = (side: Side, at: number): Building | null => {
    for (const b of buildings) if (b.side === side && b.d0 <= at && b.d1 > at) return b;
    return null;
  };
  const inCross = (a: number, b: number) => cross.some((c) => c.d0 < b + 1 && c.d1 > a - 1);
  const box = (
    kind: ObstacleKind,
    side: Side | 0,
    d0: number,
    d1: number,
    x0: number,
    x1: number,
    y0: number,
    y1: number,
  ) => {
    obstacles.push({ shape: "box", kind, id: nextId++, side, d0, d1, x0, x1, y0, y1, seed: Math.floor(rnd() * 2147483647) });
  };

  const wallBox = (kind: ObstacleKind, b: Building, d0: number, d1: number, depth: number, y0: number, y1: number) => {
    const inner = b.facade - depth;
    if (b.side === 1) box(kind, 1, d0, d1, inner, b.facade + 0.3, y0, y1);
    else box(kind, -1, d0, d1, -b.facade - 0.3, -inner, y0, y1);
  };
  const wire = (kind: ObstacleKind, at: number, y: number, sag: number, strands: number) => {
    obstacles.push({
      shape: "wire",
      kind,
      id: nextId++,
      side: 0,
      d0: at,
      d1: at,
      y,
      sag,
      half: 0.07 + (strands - 1) * 0.28,
      strands,
      seed: Math.floor(rnd() * 2147483647),
    });
  };
  for (const block of blocks) {
    for (const side of [-1, 1] as const) {
      let at = block.d0 + range(4, 20) + (side === 1 ? 0 : 19);
      while (at < block.d1 - 4) {
        if (at > 40 && at < OBSTACLE_END) {
          const s = side;
          const px0 = 6.78;
          const px1 = 6.98;
          if (s === 1) {
            box("lampPole", 1, at, at + 0.22, px0, px1, 0, 7.7);
            box("lampHead", 1, at - 0.15, at + 0.37, 5.45, px1, 7.35, 7.85);
          } else {
            box("lampPole", -1, at, at + 0.22, -px1, -px0, 0, 7.7);
            box("lampHead", -1, at - 0.15, at + 0.37, -px1, -5.45, 7.35, 7.85);
          }
        }
        at += range(36, 46);
      }
    }
  }
  for (const c of cross) {
    if (c.d0 < 40 || c.d0 > OBSTACLE_END) continue;
    const side: Side = rnd() < 0.5 ? -1 : 1;
    const at = c.d0 + 1.2;
    const reach = range(1.2, 2.6);
    if (side === 1) {
      box("signalPole", 1, at, at + 0.28, 6.85, 7.15, 0, 6.9);
      box("signalArm", 1, at - 0.2, at + 0.48, reach, 7.15, 5.25, 6.75);
    } else {
      box("signalPole", -1, at, at + 0.28, -7.15, -6.85, 0, 6.9);
      box("signalArm", -1, at - 0.2, at + 0.48, -7.15, -reach, 5.25, 6.75);
    }
    wire("powerline", c.d0 + range(4, 12), range(14, 24), range(0.6, 1.4), int(1, 2));
  }
  let at = 72;
  let lastBridge = -1e9;
  while (at < OBSTACLE_END - 20) {
    const p = at / OBSTACLE_END;
    const side: Side = rnd() < 0.5 ? -1 : 1;
    const b = buildingAt(side, at);
    const r = rnd();
    const canWall = b !== null && !inCross(at, at + 7);
    if (r < 0.22 || !canWall) {
      if (rnd() < 0.5) wire("lights", at, range(6.5, 21), range(1.0, 2.6), 1);
      else wire("powerline", at, range(7, 27), range(0.4, 1.5), p > 0.45 && rnd() < 0.5 ? 3 : int(1, 2));
      if (p > 0.55 && rnd() < 0.35) {
        const w = obstacles[obstacles.length - 1] as WireObstacle;
        const y2 = w.y > 17 ? w.y - range(7, 10) : w.y + range(7, 10);
        wire("powerline", at + range(2.5, 5), y2, range(0.4, 1.2), 1);
      }
    } else if (r < 0.3 && at - lastBridge > 180 && p > 0.12) {
      const other = buildingAt(side === 1 ? -1 : 1, at + 3);
      const y0 = range(8.5, 21);
      const need = floorAt(y0 + 4) + 2;
      if (other && b.floors >= need && other.floors >= need && !inCross(at - 2, at + 9)) {
        box("skybridge", 0, at, at + range(4.5, 6.5), -9, 9, y0, y0 + 3.7);
        lastBridge = at;
      } else {
        wire("lights", at, range(6.5, 21), range(1.0, 2.6), 1);
      }
    } else if (r < 0.36 && p > 0.2) {
      const y0 = range(8, 21);
      box("banner", 0, at, at + 0.25, -7.2, 7.2, y0, y0 + 1.3);
    } else {
      const wb = b!;
      const top = Math.min(wb.height - 0.8, 31);
      const k = rnd();
      if (k < 0.28) {
        const y0 = range(5, Math.max(5.5, top - 4));
        wallBox("sign", wb, at, at + 0.4, range(1.2, 2.3), y0, y0 + range(2.6, 5));
      } else if (k < 0.48) {
        const f = int(1, Math.max(1, wb.floors - 1));
        const y0 = floorBase(f) - 0.25;
        if (y0 + 1.2 < top) wallBox("balcony", wb, at, at + range(3, 5), range(1.3, 1.7), y0, y0 + 1.25);
      } else if (k < 0.66) {
        const f0 = int(1, Math.max(1, wb.floors - 1));
        const n = int(1, 3);
        for (let i = 0; i < n && f0 + i < wb.floors; i++) {
          const y0 = floorBase(f0 + i) + 0.15;
          wallBox("ac", wb, at, at + 0.95, range(0.65, 0.85), y0, y0 + 0.65);
        }
      } else if (k < 0.82 && p > 0.15 && wb.floors >= 4) {
        wallBox("fireEscape", wb, at, at + range(4.5, 6.5), 1.35, GROUND_FLOOR - 0.3, Math.min(wb.height - 1.2, 31.5));
      } else {
        const y = range(6.5, Math.max(7, top - 1));
        wallBox("flag", wb, at, at + 0.3, range(2.2, 3.4), y - 1.15, y + 0.12);
      }
      if (p > 0.5 && rnd() < 0.3) {
        const ob = buildingAt(side === 1 ? -1 : 1, at + 1);
        if (ob) {
          const y0 = range(5, Math.min(ob.height - 4, 27));
          if (y0 > 4.5) wallBox("sign", ob, at + 1.5, at + 1.9, range(1.2, 2.1), y0, y0 + range(2.6, 4.2));
        }
      }
    }
    const gap = 27 - 15 * p;
    at += gap * range(0.75, 1.3);
  }
  obstacles.sort((a, b) => a.d0 - b.d0 || a.id - b.id);
  let maxObstacleLength = 0;
  for (const o of obstacles) maxObstacleLength = Math.max(maxObstacleLength, o.d1 - o.d0);
  return { seed, buildings, cols, obstacles, cross, maxObstacleLength };
}
