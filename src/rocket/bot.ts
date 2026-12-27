import { FLOOR_H, GROUND_FLOOR } from "./level";
import {
  cloneForLookahead,
  quantizeTarget,
  step,
  X_LIMIT,
  Y_MAX,
  Y_MIN,
  type RocketState,
} from "./sim";

export interface BotOptions {
  seed: number;
  every?: number;
  horizon?: number;
  lag?: number;
  wobble?: number;
  sloppy?: number;
}

const LANES_X = [-X_LIMIT, -5.2, -2.6, 0, 2.6, 5.2, X_LIMIT];
const LANES_Y: number[] = [];
for (let y = GROUND_FLOOR + FLOOR_H / 2; y < Y_MAX; y += FLOOR_H) LANES_Y.push(y);
LANES_Y.unshift(Y_MIN + 0.6);

export function createBot(opts: BotOptions) {
  const every = opts.every ?? 6;
  const horizon = opts.horizon ?? 42;
  const lag = opts.lag ?? 0;
  const wobble = opts.wobble ?? 0;
  const sloppy = opts.sloppy ?? 0;
  let noise = (opts.seed ^ 0x2545f491) | 0;
  const rnd = () => {
    noise = (Math.imul(noise, 1664525) + 1013904223) | 0;
    return (noise >>> 0) / 4294967296;
  };
  let aim: [number, number] = [0, 10];
  const queue: { at: number; target: [number, number] }[] = [];
  let current: [number, number] | null = null;
  const evaluate = (s: RocketState, tx: number, ty: number) => {
    const c = cloneForLookahead(s);
    const [qx, qy] = quantizeTarget(tx, ty);
    const hits0 = c.hits;
    const pts0 = c.windowPoints;
    for (let i = 0; i < horizon && !c.over; i++) step(c, qx, qy);
    let score = c.windowPoints - pts0;
    score -= (c.hits - hits0) * 4000;
    if (c.fizzled) score -= 1e6;
    if (c.chain > 0) score += 25 + c.chain * 2;
    score += Math.abs(c.x) * 4;
    score -= (Math.abs(tx - aim[0]) + Math.abs(ty - aim[1])) * 1.5;
    return score;
  };
  return (s: RocketState): [number, number] => {
    if (s.tick % every === 0) {
      let best = -Infinity;
      let second = -Infinity;
      let bestT: [number, number] = aim;
      let secondT: [number, number] = aim;
      const tryTarget = (tx: number, ty: number) => {
        const v = evaluate(s, tx, ty);
        if (v > best) {
          second = best;
          secondT = bestT;
          best = v;
          bestT = [tx, ty];
        } else if (v > second) {
          second = v;
          secondT = [tx, ty];
        }
      };
      tryTarget(aim[0], aim[1]);
      for (const x of LANES_X) for (const y of LANES_Y) tryTarget(x, y);
      let pick = bestT;
      if (sloppy > 0 && rnd() < sloppy) pick = rnd() < 0.7 ? secondT : [LANES_X[Math.floor(rnd() * LANES_X.length)], aim[1]];
      aim = pick;
      const jittered: [number, number] = [pick[0] + (rnd() * 2 - 1) * wobble, pick[1] + (rnd() * 2 - 1) * wobble];
      queue.push({ at: s.tick + lag, target: jittered });
    }
    while (queue.length && queue[0].at <= s.tick) current = queue.shift()!.target;
    const t = current ?? [s.tx / 100, s.ty / 100];
    return quantizeTarget(t[0], t[1]);
  };
}

export const BOT_SKILLS = {
  showcase: { every: 5, horizon: 45, lag: 4, wobble: 0.25, sloppy: 0.04 },
  average: { every: 12, horizon: 30, lag: 14, wobble: 1.1, sloppy: 0.22 },
  sharp: { every: 6, horizon: 42, lag: 6, wobble: 0.4, sloppy: 0.05 },
} as const;
