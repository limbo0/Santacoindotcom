import { describe, expect, it } from "vitest";
import { BOT_SKILLS, createBot } from "./bot";
import { generateLevel } from "./level";
import { checkRun, decodeRun, encodeRun, INPUT_STEP, packRun, snapTarget, unpackRun } from "./replay";
import { createRocket, quantizeTarget, step, type RocketState } from "./sim";

function playMouse(seed: number): RocketState {
  const s = createRocket(seed, generateLevel(seed));
  const bot = createBot({ seed, ...BOT_SKILLS.average });
  let mx = 0;
  let my = 10;
  let aim: [number, number] = [s.tx, s.ty];
  let noise = seed | 0;
  const rnd = () => {
    noise = (Math.imul(noise, 1664525) + 1013904223) | 0;
    return (noise >>> 0) / 4294967296 - 0.5;
  };
  while (!s.over) {
    const want = bot(s);
    mx += (want[0] / 100 - mx) * 0.2 + rnd() * 0.08;
    my += (want[1] / 100 - my) * 0.2 + rnd() * 0.08;
    if (s.tick % INPUT_STEP === 0) aim = snapTarget(quantizeTarget(mx, my));
    step(s, aim[0], aim[1]);
  }
  return s;
}

function playLive(seed: number, jitter = 0): RocketState {
  const level = generateLevel(seed);
  const s = createRocket(seed, level);
  const bot = createBot({ seed, ...BOT_SKILLS.sharp });
  let aim: [number, number] = [s.tx, s.ty];
  let noise = seed | 0;
  const rnd = () => {
    noise = (Math.imul(noise, 1664525) + 1013904223) | 0;
    return (noise >>> 0) / 4294967296 - 0.5;
  };
  while (!s.over) {
    const want = bot(s);
    if (s.tick % INPUT_STEP === 0) {
      const j = quantizeTarget(want[0] / 100 + rnd() * jitter, want[1] / 100 + rnd() * jitter);
      aim = snapTarget(j);
    }
    step(s, aim[0], aim[1]);
  }
  return s;
}

describe("rocket score links", () => {
  it("round-trips a live run and verifies its score", async () => {
    const s = playLive(20261231);
    const text = await packRun(s.score, s.seed, 20818, s.inputs!);
    expect(text).not.toBeNull();
    const checked = await checkRun(text!);
    expect(checked).not.toBeNull();
    expect(checked!.verified).toBe(true);
    expect(checked!.score).toBe(s.score);
    expect(checked!.windows).toBe(s.windows);
    expect(checked!.seed).toBe(s.seed);
    expect(checked!.day).toBe(20818);
  });

  it("keeps links short enough to share", async () => {
    const lengths: number[] = [];
    for (const s of [playLive(7), playLive(7, 0.4), playMouse(7), playMouse(1234), playMouse(20261227)]) {
      const text = (await packRun(s.score, s.seed, 20818, s.inputs!))!;
      expect((await checkRun(text))!.verified).toBe(true);
      lengths.push(text.length);
    }
    console.log("link lengths", lengths.join(", "));
    expect(Math.max(...lengths)).toBeLessThan(2600);
  });

  it("still reads links that were not compressed", async () => {
    const s = playMouse(42);
    const raw = encodeRun(s.score, s.seed, 20818, s.inputs!)!;
    const run = (await unpackRun(raw))!;
    expect(run.score).toBe(s.score);
    expect(run.inputs).toEqual(s.inputs);
  });

  it("does not verify an edited score", async () => {
    const s = playLive(99);
    const forged = (await packRun(s.score + 1000, s.seed, 20818, s.inputs!))!;
    const checked = (await checkRun(forged))!;
    expect(checked.verified).toBe(false);
    expect(checked.score).toBe(s.score);
  });

  it("rejects malformed links", async () => {
    expect(decodeRun("")).toBeNull();
    expect(decodeRun("not a run!")).toBeNull();
    expect(decodeRun("AgAAAA")).toBeNull();
    const s = playLive(5);
    const text = encodeRun(s.score, s.seed, 20818, s.inputs!)!;
    expect(decodeRun(text.slice(0, -3))).toBeNull();
    expect(decodeRun(text + "AA")).toBeNull();
    const packed = (await packRun(s.score, s.seed, 20818, s.inputs!))!;
    expect(await unpackRun(packed.slice(0, -6))).toBeNull();
    expect(await unpackRun("Ag" + "A".repeat(40))).toBeNull();
  });

  it("refuses to encode inputs off the sampling grid", () => {
    expect(encodeRun(10, 1, 20818, [1, 0, 1000])).toBeNull();
    expect(encodeRun(10, 1, 20818, [4, 5, 1000])).toBeNull();
    expect(encodeRun(10, 1, 20818, [4, 10, 1010])).not.toBeNull();
  });
});
