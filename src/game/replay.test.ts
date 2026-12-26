import { describe, expect, it } from "vitest";
import { createBot } from "./bot";
import { checkRun, decodeRun, encodeRun } from "./replay";
import { createGame, MAX_TICKS, step, TICK_RATE } from "./sim";

function playBot(seed: number, jitter: number) {
  const s = createGame(seed);
  const bot = createBot(jitter, seed);
  while (!s.over && s.tick < MAX_TICKS) step(s, bot(s));
  if (!s.over) throw new Error("bot game did not end");
  return s;
}

describe("shareable runs", () => {
  it("round-trips and verifies a real game", () => {
    for (const seed of [1, 1234, 0xdeadbeef]) {
      const live = playBot(seed, 6);
      const text = encodeRun(live.score, live.seed, live.drops);
      expect(decodeRun(text)).toEqual({ score: live.score, seed: live.seed, drops: live.drops });
      const checked = checkRun(text, TICK_RATE);
      expect(checked).toEqual({
        verified: true,
        score: live.score,
        deliveries: live.deliveries,
        seconds: Math.round(live.tick / TICK_RATE),
      });
    }
  });

  it("does not verify an edited score or edited drops", () => {
    const live = playBot(77, 6);
    const inflated = encodeRun(live.score + 100, live.seed, live.drops);
    expect(checkRun(inflated, TICK_RATE)?.verified).toBe(false);
    const shifted = encodeRun(live.score, live.seed, live.drops.map((t) => t + 3));
    expect(checkRun(shifted, TICK_RATE)?.verified).toBe(false);
  });

  it("rejects text that isn't a run", () => {
    for (const bad of ["", "2.a.b", "1.a", "1.a.b.0", "1.a.b.-3", "1.A.b", "hello", "1.a.zzzzzzzz"]) {
      expect(decodeRun(bad)).toBeNull();
    }
  });
});
