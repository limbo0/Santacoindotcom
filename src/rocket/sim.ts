import {
  floorAt,
  generateLevel,
  sideIndex,
  wireY,
  type Level,
  type Obstacle,
  type ObstacleKind,
  type Side,
} from "./level";

export const TICK_RATE = 60;
export const GAME_TICKS = TICK_RATE * 60;
export const X_LIMIT = 6.6;
export const Y_MIN = 3;
export const Y_MAX = 32;
export const START_X = 0;
export const START_Y = 10;
const SPEED_START = 22;
const SPEED_END = 30;
const STEER_GAIN = 0.12;
const STEER_MAX = 0.25;
const STEER_ACCEL = 0.03;
export const LIGHT_REACH = 2.8;
export const WINDOW_POINTS = 10;
export const COMBO_EVERY = 6;
export const MAX_COMBO = 9;
export const CHAIN_TIMEOUT = 75;
export const COMBO_REGAIN = 4;
export const HIT_COST = 20;
export const INVULN_TICKS = 45;
export const BONUS_PER = 25;
const KNOCK = 0.16;

export type RocketEvent =
  | { type: "light"; side: Side; col: number; floor: number; points: number; combo: number; d: number; y: number }
  | { type: "combo"; combo: number }
  | { type: "chainBreak"; chain: number }
  | { type: "hit"; kind: ObstacleKind; obstacle: number; size: number; x: number; y: number; d: number }
  | { type: "fizzle"; tick: number }
  | { type: "midnight"; bonus: number; size: number; combo: number }
  | { type: "over" };

export interface RocketState {
  seed: number;
  level: Level;
  tick: number;
  d: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  size: number;
  invuln: number;
  chain: number;
  combo: number;
  bestCombo: number;
  lastLight: number;
  windows: number;
  windowPoints: number;
  hits: number;
  bonus: number;
  score: number;
  over: boolean;
  fizzled: boolean;
  col: [number, number];
  obs: number;
  inputs: number[] | null;
  events: RocketEvent[] | null;
}

export function speedAt(tick: number): number {
  return SPEED_START + ((SPEED_END - SPEED_START) * Math.min(tick, GAME_TICKS)) / GAME_TICKS;
}

export const radiusFor = (size: number) => 0.45 + (0.35 * size) / 100;
export const comboFor = (chain: number) => Math.min(MAX_COMBO, 1 + Math.floor(chain / COMBO_EVERY));

export function createRocket(seed: number, level?: Level): RocketState {
  seed = seed >>> 0;
  return {
    seed,
    level: level ?? generateLevel(seed),
    tick: 0,
    d: 0,
    x: START_X,
    y: START_Y,
    vx: 0,
    vy: 0,
    tx: Math.round(START_X * 100),
    ty: Math.round(START_Y * 100),
    size: 100,
    invuln: 0,
    chain: 0,
    combo: 1,
    bestCombo: 1,
    lastLight: 0,
    windows: 0,
    windowPoints: 0,
    hits: 0,
    bonus: 0,
    score: 0,
    over: false,
    fizzled: false,
    col: [0, 0],
    obs: 0,
    inputs: [],
    events: [],
  };
}

export function cloneForLookahead(s: RocketState): RocketState {
  return { ...s, col: [s.col[0], s.col[1]], inputs: null, events: null };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function quantizeTarget(x: number, y: number): [number, number] {
  return [Math.round(clamp(x, -X_LIMIT, X_LIMIT) * 100), Math.round(clamp(y, Y_MIN, Y_MAX) * 100)];
}

function emit(s: RocketState, e: RocketEvent) {
  if (s.events) s.events.push(e);
}

function overlap(o: Obstacle, x: number, y: number, r: number): [number, number] | null {
  if (o.shape === "wire") {
    const wy = wireY(o, x);
    const dy = y - wy;
    if (Math.abs(dy) < r + o.half) return [0, dy >= 0 ? 1 : -1];
    return null;
  }
  const cx = clamp(x, o.x0, o.x1);
  const cy = clamp(y, o.y0, o.y1);
  const dx = x - cx;
  const dy = y - cy;
  if (dx * dx + dy * dy >= r * r) return null;
  if (dx !== 0 || dy !== 0) {
    return Math.abs(dx) >= Math.abs(dy) ? [dx > 0 ? 1 : -1, 0] : [0, dy > 0 ? 1 : -1];
  }
  const left = x - o.x0;
  const right = o.x1 - x;
  const down = y - o.y0;
  const up = o.y1 - y;
  const m = Math.min(left, right, down, up);
  if (m === left) return [-1, 0];
  if (m === right) return [1, 0];
  if (m === down) return [0, -1];
  return [0, 1];
}

export function step(s: RocketState, tx: number, ty: number): void {
  if (s.events) s.events.length = 0;
  if (s.over) return;
  if (tx !== s.tx || ty !== s.ty) {
    s.tx = tx;
    s.ty = ty;
    if (s.inputs) s.inputs.push(s.tick, tx, ty);
  }
  const wantX = clamp((tx / 100 - s.x) * STEER_GAIN, -STEER_MAX, STEER_MAX);
  const wantY = clamp((ty / 100 - s.y) * STEER_GAIN, -STEER_MAX, STEER_MAX);
  s.vx += clamp(wantX - s.vx, -STEER_ACCEL, STEER_ACCEL);
  s.vy += clamp(wantY - s.vy, -STEER_ACCEL, STEER_ACCEL);
  s.x += s.vx;
  s.y += s.vy;
  if (s.x > X_LIMIT || s.x < -X_LIMIT) {
    s.x = clamp(s.x, -X_LIMIT, X_LIMIT);
    s.vx = 0;
  }
  if (s.y > Y_MAX || s.y < Y_MIN) {
    s.y = clamp(s.y, Y_MIN, Y_MAX);
    s.vy = 0;
  }
  const prevD = s.d;
  s.d += speedAt(s.tick) / TICK_RATE;
  s.tick++;
  const level = s.level;
  const r = radiusFor(s.size);
  for (let si = 0; si < 2; si++) {
    const list = level.cols[si];
    const side: Side = si === 0 ? -1 : 1;
    while (s.col[si] < list.length && list[s.col[si]].d <= s.d) {
      const c = list[s.col[si]];
      const colIndex = s.col[si];
      s.col[si]++;
      if (c.d <= prevD) continue;
      const b = level.buildings[c.b - 1];
      const fromFront = b.facade - s.x * side;
      if (fromFront >= LIGHT_REACH) continue;
      const floor = floorAt(s.y);
      if (floor >= c.floors) continue;
      s.chain++;
      const combo = comboFor(s.chain);
      if (combo > s.combo) {
        s.combo = combo;
        s.size = Math.min(100, s.size + COMBO_REGAIN);
        if (combo > s.bestCombo) s.bestCombo = combo;
        emit(s, { type: "combo", combo });
      }
      const points = WINDOW_POINTS * s.combo;
      s.windows++;
      s.windowPoints += points;
      s.lastLight = s.tick;
      emit(s, { type: "light", side, col: colIndex, floor, points, combo: s.combo, d: c.d, y: s.y });
    }
  }
  if (s.chain > 0 && s.tick - s.lastLight > CHAIN_TIMEOUT) {
    emit(s, { type: "chainBreak", chain: s.chain });
    s.chain = 0;
    s.combo = 1;
  }
  const obs = level.obstacles;
  while (s.obs < obs.length && obs[s.obs].d0 + level.maxObstacleLength < prevD) s.obs++;
  if (s.invuln > 0) {
    s.invuln--;
  } else {
    for (let i = s.obs; i < obs.length; i++) {
      const o = obs[i];
      if (o.d0 > s.d) break;
      if (o.d1 < prevD) continue;
      const push = overlap(o, s.x, s.y, r);
      if (!push) continue;
      s.hits++;
      s.size = Math.max(0, s.size - HIT_COST);
      s.invuln = INVULN_TICKS;
      if (s.chain > 0) emit(s, { type: "chainBreak", chain: s.chain });
      s.chain = 0;
      s.combo = 1;
      s.vx = push[0] !== 0 ? push[0] * KNOCK : s.vx;
      s.vy = push[1] !== 0 ? push[1] * KNOCK : s.vy;
      emit(s, { type: "hit", kind: o.kind, obstacle: o.id, size: s.size, x: s.x, y: s.y, d: s.d });
      break;
    }
  }
  if (s.size <= 0) {
    s.over = true;
    s.fizzled = true;
    s.score = s.windowPoints;
    emit(s, { type: "fizzle", tick: s.tick });
    emit(s, { type: "over" });
    return;
  }
  if (s.tick >= GAME_TICKS) {
    s.bonus = s.size * s.combo * BONUS_PER;
    s.score = s.windowPoints + s.bonus;
    s.over = true;
    emit(s, { type: "midnight", bonus: s.bonus, size: s.size, combo: s.combo });
    emit(s, { type: "over" });
    return;
  }
  s.score = s.windowPoints;
}

export function simulate(seed: number, inputs: readonly number[], level?: Level): RocketState {
  const s = createRocket(seed, level);
  s.events = null;
  let i = 0;
  while (!s.over) {
    while (i + 2 < inputs.length && inputs[i] <= s.tick) {
      s.tx = inputs[i + 1];
      s.ty = inputs[i + 2];
      i += 3;
    }
    step(s, s.tx, s.ty);
  }
  return s;
}

export function clockAt(tick: number): string {
  const t = Math.min(tick, GAME_TICKS);
  if (t >= GAME_TICKS) return "00:00:00";
  const sec = Math.floor(t / TICK_RATE);
  return `23:59:${sec < 10 ? "0" : ""}${sec}`;
}

export { sideIndex };
