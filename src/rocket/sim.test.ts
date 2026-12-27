import { describe, expect, it } from "vitest";
import { BOT_SKILLS, createBot, type BotOptions } from "./bot";
import { dayKey, dayLabel, groupDigits, seedForDay, shareText } from "./daily";
import { generateLevel, wireY, type Obstacle } from "./level";
import {
  clockAt,
  createRocket,
  GAME_TICKS,
  quantizeTarget,
  radiusFor,
  simulate,
  step,
  X_LIMIT,
  Y_MAX,
  Y_MIN,
  type RocketState,
} from "./sim";

function play(seed: number, skill: Omit<BotOptions, "seed">): RocketState {
  const s = createRocket(seed);
  const bot = createBot({ seed, ...skill });
  while (!s.over) {
    const [tx, ty] = bot(s);
    step(s, tx, ty);
  }
  return s;
}

describe("midnight rocket simulation", () => {
  it("is deterministic for a seed", () => {
    const a = play(42, BOT_SKILLS.sharp);
    const b = play(42, BOT_SKILLS.sharp);
    expect(a.score).toBe(b.score);
    expect(a.tick).toBe(b.tick);
    expect(a.inputs).toEqual(b.inputs);
  });

  it("replays a live game from seed + inputs to the identical result", () => {
    for (const seed of [1, 7, 1234, 0xdeadbeef]) {
      const live = play(seed, BOT_SKILLS.average);
      const replay = simulate(seed, live.inputs!);
      expect(replay.score).toBe(live.score);
      expect(replay.tick).toBe(live.tick);
      expect(replay.windows).toBe(live.windows);
      expect(replay.hits).toBe(live.hits);
      expect(replay.fizzled).toBe(live.fizzled);
    }
  });

  it("rejects a forged input log", () => {
    const live = play(5, BOT_SKILLS.sharp);
    const inputs = live.inputs!.slice();
    for (let i = 0; i < inputs.length; i += 3) inputs[i] += 20;
    expect(simulate(5, inputs).score).not.toBe(live.score);
  });

  it("punishes doing nothing", () => {
    for (const seed of [3, 4, 5]) {
      const s = simulate(seed, []);
      expect(s.windows).toBe(0);
      expect(s.hits).toBeGreaterThan(0);
    }
  });

  it("lets a sharp player reach midnight with a big combo", () => {
    for (const seed of [11, 12, 13]) {
      const s = play(seed, BOT_SKILLS.sharp);
      expect(s.fizzled).toBe(false);
      expect(s.tick).toBe(GAME_TICKS);
      expect(s.bestCombo).toBeGreaterThanOrEqual(5);
      expect(s.windows).toBeGreaterThan(150);
    }
  });

  it("always leaves a way through every obstacle", () => {
    const r = radiusFor(100) + 0.1;
    for (const seed of [1, 2, 3, 99, 0xdeadbeef, seedForDay("2026-12-31")]) {
      const level = generateLevel(seed);
      for (let d = 60; d < 1580; d += 0.25) {
        const here = level.obstacles.filter((o) => o.d0 <= d + 0.3 && o.d1 >= d - 0.3);
        if (here.length === 0) continue;
        let free = false;
        for (let x = -X_LIMIT; x <= X_LIMIT && !free; x += 0.5) {
          for (let y = Y_MIN; y <= Y_MAX && !free; y += 0.5) {
            if (!here.some((o) => blocks(o, x, y, r))) free = true;
          }
        }
        expect(free, `seed ${seed} blocked at d=${d}`).toBe(true);
      }
    }
  });

  it("quantises and clamps targets", () => {
    expect(quantizeTarget(100, -5)).toEqual([Math.round(X_LIMIT * 100), Y_MIN * 100]);
    expect(quantizeTarget(1.234, 10.005)).toEqual([123, 1001]);
  });

  it("shows the clock counting to midnight", () => {
    expect(clockAt(0)).toBe("23:59:00");
    expect(clockAt(59 * 60 + 59)).toBe("23:59:59");
    expect(clockAt(GAME_TICKS)).toBe("00:00:00");
  });
});

function blocks(o: Obstacle, x: number, y: number, r: number): boolean {
  if (o.shape === "wire") return Math.abs(y - wireY(o, x)) < r + o.half;
  const cx = Math.max(o.x0, Math.min(o.x1, x));
  const cy = Math.max(o.y0, Math.min(o.y1, y));
  return (x - cx) ** 2 + (y - cy) ** 2 < r * r;
}

describe("daily seed and share text", () => {
  it("changes seed at the UTC date boundary", () => {
    expect(dayKey(new Date("2026-12-27T23:59:59Z"))).toBe("2026-12-27");
    expect(dayKey(new Date("2026-12-28T00:00:00Z"))).toBe("2026-12-28");
    expect(dayKey(new Date("2026-12-28T05:00:00+05:30"))).toBe("2026-12-27");
    expect(seedForDay("2026-12-27")).not.toBe(seedForDay("2026-12-28"));
    expect(seedForDay("2026-12-27")).toBe(seedForDay("2026-12-27"));
    expect(dayLabel("2027-01-01")).toBe("1 Jan");
  });

  it("formats the share text", () => {
    const base = { name: "Midnight Rocket", url: "santacoindotcom.com/rocket", handle: "Santaxcoin", dayKey: "2026-12-27" };
    expect(shareText({ ...base, windows: 64, bestCombo: 7, score: 12340, fizzledAt: null })).toBe(
      "🚀 Midnight Rocket · 27 Dec\n🏙️ 64 windows · x7 combo\n🎆 12,340\nCan you beat it? via @Santaxcoin\nsantacoindotcom.com/rocket",
    );
    expect(shareText({ ...base, windows: 23, bestCombo: 3, score: 900, fizzledAt: "23:59:41" })).toBe(
      "🚀 Midnight Rocket · 27 Dec\n💨 fizzled at 23:59:41\n🏙️ 23 windows\nCan you beat it? via @Santaxcoin\nsantacoindotcom.com/rocket",
    );
    expect(shareText({ ...base, place: "Shibuya", url: "santacoindotcom.com/rocket?city=shibuya", windows: 64, bestCombo: 7, score: 12340, fizzledAt: null })).toBe(
      "🚀 Midnight Rocket · Shibuya · 27 Dec\n🏙️ 64 windows · x7 combo\n🎆 12,340\nCan you beat it? via @Santaxcoin\nsantacoindotcom.com/rocket?city=shibuya",
    );
    expect(groupDigits(1234567)).toBe("1,234,567");
    expect(groupDigits(999)).toBe("999");
  });
});

describe.runIf(process.env.TUNE)("difficulty report", () => {
  it("prints survival and score split by skill", () => {
    for (const [name, skill] of Object.entries(BOT_SKILLS)) {
      const runs = Array.from({ length: 24 }, (_, i) => play(1000 + i * 7919, skill));
      const made = runs.filter((r) => !r.fizzled);
      const avg = (f: (r: RocketState) => number, rs = runs) => Math.round(rs.reduce((a, r) => a + f(r), 0) / Math.max(1, rs.length));
      console.log(
        `${name.padEnd(9)} midnight ${made.length}/${runs.length}  score ${avg((r) => r.score)}  windows ${avg((r) => r.windows)}  hits ${avg((r) => r.hits)}  bestCombo ${avg((r) => r.bestCombo)}  bonus share ${made.length ? Math.round((100 * avg((r) => r.bonus, made)) / avg((r) => r.score, made)) : 0}%  fizzle@ ${avg((r) => r.tick, runs.filter((r) => r.fizzled)) / 60}s`,
      );
    }
  }, 300_000);
});
