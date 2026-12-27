import { describe, expect, it } from "vitest";
import { createGovernor, lowerTier } from "./quality";

function run(g: ReturnType<typeof createGovernor>, fps: number, seconds: number) {
  const changes: number[] = [];
  const dt = 1 / fps;
  for (let t = 0; t < seconds; t += dt) {
    const r = g.sample(dt);
    if (r !== null) changes.push(r);
  }
  return changes;
}

describe("rocket quality governor", () => {
  it("leaves a fast device alone", () => {
    const g = createGovernor(2);
    expect(run(g, 60, 20)).toEqual([]);
    expect(g.ratio).toBe(2);
  });

  it("steps resolution down on a slow device and stops at the floor", () => {
    const g = createGovernor(2);
    const changes = run(g, 24, 30);
    expect(changes.length).toBeGreaterThan(0);
    expect(changes.length).toBeLessThanOrEqual(4);
    for (let i = 1; i < changes.length; i++) expect(changes[i]).toBeLessThan(changes[i - 1]);
    expect(g.ratio).toBe(0.75);
  });

  it("skips steps too small to be worth a resize", () => {
    const g = createGovernor(1, 1, 0.95);
    expect(run(g, 20, 20)).toEqual([]);
    expect(g.ratio).toBe(1);
  });

  it("raises resolution again once frames stay fast", () => {
    const g = createGovernor(1.5, 1);
    const up = run(g, 60, 12);
    expect(up.length).toBeGreaterThan(0);
    expect(g.ratio).toBeGreaterThan(1);
    expect(g.ratio).toBeLessThanOrEqual(1.5);
  });

  it("lowers tiers one step at a time", () => {
    expect(lowerTier("ultra")).toBe("high");
    expect(lowerTier("high")).toBe("low");
    expect(lowerTier("low")).toBeNull();
  });
});
