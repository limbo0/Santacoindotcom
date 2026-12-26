import { MAX_TICKS, simulate } from "./sim";

/**
 * Shareable, verifiable runs. A run is the claimed score, the seed and the
 * recorded drop ticks, packed into one URL-safe string:
 *
 *   "1.<score>.<seed>.<gap>.<gap>..."   (all numbers base 36)
 *
 * where each gap is the number of ticks since the previous drop (the first is
 * counted from tick 0). Anyone opening a share link re-runs the game with
 * `simulate()` and gets the real score, so an edited link or post can't fake
 * one. It proves that these inputs produce the score, not that a person played.
 */
export const RUN_PARAM = "r";
const VERSION = "1";
const MAX_DROPS = 20_000;

export function encodeRun(score: number, seed: number, drops: readonly number[]): string {
  const parts = [VERSION, score.toString(36), seed.toString(36)];
  let prev = 0;
  for (const t of drops) {
    parts.push((t - prev).toString(36));
    prev = t;
  }
  return parts.join(".");
}

export interface DecodedRun {
  score: number;
  seed: number;
  drops: number[];
}

export function decodeRun(text: string): DecodedRun | null {
  if (text.length > MAX_DROPS * 4) return null;
  const parts = text.split(".");
  if (parts.length < 3 || parts[0] !== VERSION || parts.length - 3 > MAX_DROPS) return null;
  const nums: number[] = [];
  for (const p of parts.slice(1)) {
    if (!/^[0-9a-z]{1,7}$/.test(p)) return null;
    nums.push(parseInt(p, 36));
  }
  const [score, seed, ...gaps] = nums;
  if (seed > 0xffffffff) return null;
  const drops: number[] = [];
  let t = 0;
  for (const g of gaps) {
    if (g < 1) return null;
    t += g;
    if (t > MAX_TICKS) return null;
    drops.push(t);
  }
  return { score, seed, drops };
}

export interface CheckedRun {
  /** True only if the replay ends the game with exactly the claimed score. */
  verified: boolean;
  score: number;
  deliveries: number;
  seconds: number;
}

/** Re-runs a shared run. Returns null if the text isn't a run at all. */
export function checkRun(text: string, tickRate: number): CheckedRun | null {
  const run = decodeRun(text);
  if (!run) return null;
  const replay = simulate(run.seed, run.drops);
  return {
    verified: replay.over && replay.score === run.score,
    score: replay.score,
    deliveries: replay.deliveries,
    seconds: Math.round(replay.tick / tickRate),
  };
}
