import type { Tier } from "./render/engine";

const STRONG_GPU = /nvidia|geforce|quadro|rtx|radeon (rx|pro)|apple m\d|intel.*arc/i;

export function gpuName(): string {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return "";
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return name;
  } catch {
    return "";
  }
}

export function hasWebGL2(): boolean {
  if (typeof window === "undefined" || !window.WebGL2RenderingContext) return false;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

const TIER_KEY = "rocket-tier";

export function lowerTier(t: Tier): Tier | null {
  return t === "ultra" ? "high" : t === "high" ? "low" : null;
}

export function rememberTier(t: Tier) {
  try {
    window.localStorage.setItem(TIER_KEY, t);
  } catch {}
}

function rememberedTier(): Tier | null {
  try {
    const v = window.localStorage.getItem(TIER_KEY);
    return v === "ultra" || v === "high" || v === "low" ? v : null;
  } catch {
    return null;
  }
}

export function pickTier(): Tier {
  const saved = rememberedTier();
  if (saved) return saved;
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const small = Math.min(window.screen.width, window.screen.height) < 600;
  if (coarse || small) return "low";
  return STRONG_GPU.test(gpuName()) ? "ultra" : "high";
}

export function maxPixelRatio(tier: Tier): number {
  const dpr = window.devicePixelRatio || 1;
  return Math.min(dpr, tier === "low" ? 1.5 : 2);
}

export interface Governor {
  ratio: number;
  sample(dt: number): number | null;
}

export function startPixelRatio(tier: Tier): number {
  return tier === "low" ? Math.min(1, maxPixelRatio(tier)) : maxPixelRatio(tier);
}

export function createGovernor(max: number, start = max, min = Math.min(max, 0.75)): Governor {
  let ratio = Math.min(start, max);
  let t = 0;
  let n = 0;
  let slow = 0;
  let calm = 0;
  let settle = 1.5;
  return {
    get ratio() {
      return ratio;
    },
    sample(dt: number) {
      if (settle > 0) {
        settle -= dt;
        return null;
      }
      t += dt;
      n++;
      if (t < 1) return null;
      const fps = n / t;
      t = 0;
      n = 0;
      slow = fps < 48 ? slow + 1 : 0;
      calm = fps > 58 ? calm + 1 : 0;
      let next = ratio;
      if (slow >= 1 && ratio > min) next = Math.max(min, ratio * (fps < 32 ? 0.75 : 0.87));
      else if (calm >= 4 && ratio < max) next = Math.min(max, ratio * 1.15);
      if (Math.abs(next - ratio) < 0.08) return null;
      ratio = Math.round(next * 100) / 100;
      slow = 0;
      calm = 0;
      settle = 1;
      return ratio;
    },
  };
}
