import type { Level } from "./level";
import { GAME_TICKS, START_X, START_Y, X_LIMIT, Y_MAX, Y_MIN, simulate } from "./sim";

export const RUN_PARAM = "r";
export const INPUT_STEP = 4;
export const INPUT_GRID = 10;
const VERSION = 1;
const PACKED = 2;
const MAX_ENTRIES = GAME_TICKS / INPUT_STEP + 1;
const MAX_TEXT = 24000;
const X_CM = Math.round(X_LIMIT * 100);
const Y_LO = Math.round(Y_MIN * 100);
const Y_HI = Math.round(Y_MAX * 100);

export interface DecodedRun {
  score: number;
  seed: number;
  day: number;
  inputs: number[];
}

export interface CheckedRun {
  verified: boolean;
  seed: number;
  day: number;
  score: number;
  windows: number;
  bestCombo: number;
  fizzled: boolean;
  tick: number;
}

export function snapTarget(t: readonly [number, number]): [number, number] {
  return [Math.round(t[0] / INPUT_GRID) * INPUT_GRID || 0, Math.round(t[1] / INPUT_GRID) * INPUT_GRID || 0];
}

export function dayNumber(now: Date): number {
  return Math.floor(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 86400000);
}

const zig = (v: number) => (v >= 0 ? v * 2 : -v * 2 - 1);
const unzig = (v: number) => (v % 2 === 0 ? v / 2 : -(v + 1) / 2);

function putVarint(out: number[], v: number) {
  while (v >= 128) {
    out.push((v % 128) + 128);
    v = Math.floor(v / 128);
  }
  out.push(v);
}

function toBase64Url(bytes: readonly number[]): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  try {
    const s = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function runBytes(score: number, seed: number, day: number, inputs: readonly number[]): number[] | null {
  if (inputs.length % 3 !== 0 || inputs.length / 3 > MAX_ENTRIES) return null;
  const out: number[] = [VERSION];
  putVarint(out, score);
  putVarint(out, seed >>> 0);
  putVarint(out, day);
  putVarint(out, inputs.length / 3);
  let t = 0;
  let x = Math.round(START_X * 100);
  let y = Math.round(START_Y * 100);
  for (let i = 0; i < inputs.length; i += 3) {
    const dt = inputs[i] - t;
    const dx = inputs[i + 1] - x;
    const dy = inputs[i + 2] - y;
    if (dt < 0 || dt % INPUT_STEP !== 0 || dx % INPUT_GRID !== 0 || dy % INPUT_GRID !== 0) return null;
    putVarint(out, dt / INPUT_STEP);
    putVarint(out, zig(dx / INPUT_GRID));
    putVarint(out, zig(dy / INPUT_GRID));
    t = inputs[i];
    x = inputs[i + 1];
    y = inputs[i + 2];
  }
  return out;
}

export function encodeRun(score: number, seed: number, day: number, inputs: readonly number[]): string | null {
  const out = runBytes(score, seed, day, inputs);
  return out ? toBase64Url(out) : null;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, limit: number): Promise<Uint8Array | null> {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(stream).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export async function packRun(score: number, seed: number, day: number, inputs: readonly number[]): Promise<string | null> {
  const out = runBytes(score, seed, day, inputs);
  if (!out) return null;
  if (typeof CompressionStream === "undefined") return toBase64Url(out);
  try {
    const z = await pipe(Uint8Array.from(out), new CompressionStream("deflate-raw"), out.length);
    if (!z || z.length + 1 >= out.length) return toBase64Url(out);
    return toBase64Url([PACKED, ...z]);
  } catch {
    return toBase64Url(out);
  }
}

export async function unpackRun(text: string): Promise<DecodedRun | null> {
  if (text.length > MAX_TEXT) return null;
  const b = fromBase64Url(text);
  if (!b || b[0] !== PACKED) return decodeRun(text);
  if (typeof DecompressionStream === "undefined") return null;
  try {
    const raw = await pipe(b.subarray(1), new DecompressionStream("deflate-raw"), MAX_ENTRIES * 12 + 64);
    return raw ? parseRun(raw) : null;
  } catch {
    return null;
  }
}

export function decodeRun(text: string): DecodedRun | null {
  if (text.length > MAX_TEXT) return null;
  const b = fromBase64Url(text);
  return b ? parseRun(b) : null;
}

function parseRun(b: Uint8Array): DecodedRun | null {
  if (b[0] !== VERSION) return null;
  let p = 1;
  const read = (): number | null => {
    let v = 0;
    let mul = 1;
    for (let k = 0; k < 6; k++) {
      if (p >= b.length) return null;
      const c = b[p++];
      v += (c & 127) * mul;
      if (c < 128) return v;
      mul *= 128;
    }
    return null;
  };
  const score = read();
  const seed = read();
  const day = read();
  const count = read();
  if (score === null || seed === null || day === null || count === null || seed > 0xffffffff || count > MAX_ENTRIES) return null;
  const inputs: number[] = [];
  let t = 0;
  let x = Math.round(START_X * 100);
  let y = Math.round(START_Y * 100);
  for (let i = 0; i < count; i++) {
    const dt = read();
    const zx = read();
    const zy = read();
    if (dt === null || zx === null || zy === null) return null;
    t += dt * INPUT_STEP;
    x += unzig(zx) * INPUT_GRID;
    y += unzig(zy) * INPUT_GRID;
    if (t > GAME_TICKS || x < -X_CM || x > X_CM || y < Y_LO || y > Y_HI) return null;
    if (i > 0 && dt === 0) return null;
    inputs.push(t, x, y);
  }
  if (p !== b.length) return null;
  return { score, seed, day, inputs };
}

export async function checkRun(text: string, level?: Level): Promise<CheckedRun | null> {
  const run = await unpackRun(text);
  if (!run) return null;
  const s = simulate(run.seed, run.inputs, level);
  return {
    verified: s.over && s.score === run.score,
    seed: run.seed,
    day: run.day,
    score: s.score,
    windows: s.windows,
    bestCombo: s.bestCombo,
    fizzled: s.fizzled,
    tick: s.tick,
  };
}
