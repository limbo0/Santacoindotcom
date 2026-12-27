"use client";

import { track } from "@vercel/analytics";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { rocketGame, site } from "@/config/site";
import { BOT_SKILLS, createBot } from "./bot";
import { CITIES, CITY_IDS, CITY_PARAM, CITY_STORAGE, DEFAULT_CITY, parseCity, type CityId } from "./cities";
import { dayKey, dayLabel, groupDigits, seedForDay, shareText } from "./daily";
import { generateLevel } from "./level";
import { createGovernor, hasWebGL2, lowerTier, maxPixelRatio, pickTier, rememberTier, startPixelRatio } from "./quality";
import { RocketEngine, type CameraMode, type SoundEvent, type Tier } from "./render/engine";
import type { HudMode } from "./render/hud";
import { loadJapaneseFont } from "./render/signs";
import { checkRun, dayNumber, INPUT_STEP, packRun, RUN_PARAM, snapTarget, type CheckedRun } from "./replay";
import { clockAt, createRocket, GAME_TICKS, quantizeTarget, simulate, step, TICK_RATE, X_LIMIT, Y_MAX, Y_MIN, type RocketState } from "./sim";

interface Params {
  record: boolean;
  ui: boolean;
  hold: number;
  tail: number;
  seed: number;
  daily: boolean;
  width: number;
  height: number;
  hud: HudMode;
  camera: CameraMode;
  from: number;
  stop: number;
  tier: Tier;
  autoTier: boolean;
  stats: boolean;
  bot: boolean;
  city: CityId;
}

interface Result {
  score: number;
  windows: number;
  bestCombo: number;
  fizzled: boolean;
  tick: number;
  verified: boolean;
  day: string;
  run: string | null;
}

type Phase = "loading" | "ready" | "playing" | "over" | "nowebgl" | "error";
type Shared = CheckedRun | "invalid" | null;

declare global {
  interface Window {
    __ready?: Promise<void>;
    __advance?: () => { frame: number; done: boolean; tick: number; clock: string; ms: number };
    __frame?: (type?: string, quality?: number) => Promise<string>;
    __events?: () => SoundEvent[];
    __rk?: { engine: RocketEngine; state: () => RocketState };
    __audio?: (fromFrame: number, toFrame: number) => Promise<string>;
  }
}

const NO_WEBGL = "webgl2";

function readParams(): Params {
  const q = new URLSearchParams(window.location.search);
  const record = q.get("record") === "1";
  const num = (k: string, d: number) => {
    const v = Number(q.get(k));
    return q.has(k) && Number.isFinite(v) ? v : d;
  };
  const tierQ = q.get("tier");
  const asked: Tier | null = tierQ === "high" || tierQ === "low" || tierQ === "ultra" ? tierQ : null;
  return {
    record,
    ui: record && q.get("ui") === "1",
    hold: Math.max(0, Math.min(10, num("hold", 2.5))),
    tail: Math.max(0, Math.min(10, num("tail", 3))),
    seed: q.has("seed") ? num("seed", 0) >>> 0 : seedForDay(dayKey(new Date())),
    daily: !q.has("seed"),
    width: Math.round(num("w", 1080)),
    height: Math.round(num("h", 1350)),
    hud: q.get("hud") === "0" ? "none" : q.get("hud") === "clock" ? "clock" : "all",
    camera: q.get("cam") === "hero" ? "hero" : q.get("cam") === "street" ? "street" : "chase",
    from: Math.max(0, Math.min(59, num("from", 0))),
    stop: Math.max(0, Math.min(60, num("stop", 60))),
    tier: asked ?? (record ? "ultra" : pickTier()),
    autoTier: !asked && !record,
    stats: q.get("stats") === "1",
    bot: record || q.get("bot") === "1",
    city: parseCity(q.get(CITY_PARAM)) ?? (record ? null : storedCity()) ?? DEFAULT_CITY,
  };
}

function storedCity(): CityId | null {
  try {
    return parseCity(window.localStorage.getItem(CITY_STORAGE));
  } catch {
    return null;
  }
}

const keyFromDay = (day: number) => dayKey(new Date(day * 86400000));

const onControl = (t: EventTarget | null) => t instanceof Element && t.closest("a,button") !== null;

function resultText(r: Result, url: string, city: CityId): string {
  return shareText({
    name: rocketGame.name,
    place: city === DEFAULT_CITY ? undefined : CITIES[city].label,
    url,
    handle: site.xHandle,
    dayKey: r.day,
    windows: r.windows,
    bestCombo: r.bestCombo,
    score: r.score,
    fizzledAt: r.fizzled ? clockAt(r.tick) : null,
  });
}

export default function RocketGame({ displayFont, bodyFont }: { displayFont: string; bodyFont: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [statsText, setStatsText] = useState("");
  const [shared, setShared] = useState<Shared>(null);
  const [copied, setCopied] = useState(false);
  const [params, setParams] = useState(readParams);
  const [reduceMotion] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const restartRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (params.record && !params.ui) return;
    const text = new URLSearchParams(window.location.search).get(RUN_PARAM);
    if (text === null) return;
    let live = true;
    checkRun(text).then(
      (c) => live && setShared(c ?? "invalid"),
      () => live && setShared("invalid"),
    );
    return () => {
      live = false;
    };
  }, [params.record, params.ui]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const host = hostRef.current!;
    let disposed = false;
    let engine: RocketEngine | null = null;
    let raf = 0;

    const level = generateLevel(params.seed);
    let state: RocketState = createRocket(params.seed, level);
    let bot = createBot({ seed: params.seed, ...BOT_SKILLS.showcase });
    const stopTick = params.stop >= 60 ? Infinity : Math.min(GAME_TICKS - 1, (params.stop + 1) * TICK_RATE - 1);
    let target: [number, number] = [0, 10];
    let aim: [number, number] = [state.tx, state.ty];
    let started = false;
    let ended = false;
    let round = 0;
    const gov = createGovernor(maxPixelRatio(params.tier), startPixelRatio(params.tier));
    let playT = 0;
    let playN = 0;
    let idleT = 0;
    let idleN = 0;
    const downgrade = () => {
      const next = params.autoTier ? lowerTier(params.tier) : null;
      if (!next || disposed) return false;
      rememberTier(next);
      setResult(null);
      setProgress(0);
      setPhase("loading");
      setParams((p) => ({ ...p, tier: next }));
      return true;
    };

    const tick = (quiet = false) => {
      let tx: number;
      let ty: number;
      if (params.bot) [tx, ty] = bot(state);
      else {
        if (state.tick % INPUT_STEP === 0) aim = snapTarget(quantizeTarget(target[0], target[1]));
        [tx, ty] = aim;
      }
      engine!.beforeTick();
      step(state, tx, ty);
      engine!.afterTick(state, state.events, quiet);
    };

    const finish = () => {
      if (ended) return;
      ended = true;
      const s = state;
      const check = simulate(params.seed, s.inputs ?? [], level);
      const verified = check.score === s.score && check.tick === s.tick && check.windows === s.windows;
      const now = new Date();
      setResult({ score: s.score, windows: s.windows, bestCombo: s.bestCombo, fizzled: s.fizzled, tick: s.tick, verified, day: dayKey(now), run: null });
      setCopied(false);
      setPhase("over");
      if (params.bot) return;
      track("Game Over", { game: "rocket", city: params.city, score: s.score, windows: s.windows, seconds: Math.round(s.tick / TICK_RATE), fizzled: s.fizzled });
      if (!verified) return;
      const mine = round;
      packRun(s.score, params.seed, dayNumber(now), s.inputs ?? []).then((run) => {
        if (!disposed && run && mine === round) setResult((r) => (r ? { ...r, run } : r));
      });
    };

    const size = () => {
      if (params.record) return { w: params.width, h: params.height, pr: 1 };
      const r = host.getBoundingClientRect();
      return { w: Math.max(1, Math.round(r.width)), h: Math.max(1, Math.round(r.height)), pr: gov.ratio };
    };

    const signFont = params.city === "shibuya" ? loadJapaneseFont() : undefined;
    const ready = (async () => {
      if (!hasWebGL2()) throw new Error(NO_WEBGL);
      const primary = (f: string) => f.split(",")[0].trim();
      await Promise.all([
        document.fonts.load(`400 64px ${primary(displayFont)}`).catch(() => []),
        document.fonts.load(`500 32px ${primary(bodyFont)}`).catch(() => []),
      ]);
      if (disposed) return;
      const s = size();
      engine = new RocketEngine({
        canvas,
        width: s.w,
        height: s.h,
        pixelRatio: s.pr,
        tier: params.tier,
        record: params.record,
        fonts: { display: displayFont, body: bodyFont },
        seed: params.seed,
        camera: params.camera,
        city: params.city,
        signFont,
      });
      engine.setHud(params.hud);
      if (!params.record || params.ui) {
        const hc = engine.hud.canvas;
        hc.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
        hudRef.current?.appendChild(hc);
      }
      await engine.load(state, setProgress, params.from > 0);
      if (params.from > 0) {
        const until = params.from * TICK_RATE;
        while (state.tick < until && !state.over) tick(true);
        engine.syncState(state, 1);
      }
      if ((params.record && !params.ui) || (params.bot && !params.record)) {
        started = true;
        engine.setStarted(true);
      }
      engine.warm(state, params.record ? 45 : 12);
      if (params.camera === "hero") engine.heroStart();
    })();

    const failed = (e: unknown) => {
      if (disposed) return;
      if (e instanceof Error && e.message === NO_WEBGL) {
        setPhase("nowebgl");
        return;
      }
      console.error(e);
      setPhase("error");
    };

    if (params.record) {
      window.__ready = ready;
      let frameMs = 0;
      let holdLeft = Math.round(params.hold * 30);
      let tailLeft = Math.round(params.tail * 30);
      window.__advance = () => {
        const t0 = performance.now();
        const e = engine!;
        const frozen = state.tick >= stopTick;
        if (!started) {
          if (holdLeft-- <= 0) {
            started = true;
            e.setStarted(true);
            setPhase("playing");
          }
        } else if (!frozen && !state.over) {
          tick();
          if (state.tick < stopTick && !state.over) tick();
        }
        if (state.tick >= stopTick) e.hud.freezeClock(`23:59:${String(Math.min(59, Math.floor(stopTick / TICK_RATE))).padStart(2, "0")}`);
        e.advanceTime(1 / 30);
        e.render(state, 1, 1 / 30);
        if (params.ui && state.over) finish();
        const done = params.ui
          ? state.over && tailLeft-- <= 0
          : state.tick >= stopTick || (state.over && (state.fizzled ? e.fizzleDone() : e.finaleDone()));
        frameMs = performance.now() - t0;
        return { frame: e.frameIndex, done, tick: state.tick, clock: state.tick >= GAME_TICKS ? "00:00:00" : `23:59:${String(Math.floor(Math.min(state.tick, stopTick) / TICK_RATE)).padStart(2, "0")}`, ms: +frameMs.toFixed(1) };
      };
      window.__frame = async (type = "image/png", quality = 0.92) => engine!.snapshot(params.hud !== "none", type, quality);
      window.__events = () => engine!.soundEvents.slice();
      window.__audio = async (fromFrame: number, toFrame: number) => {
        const { renderEvents } = await import("./audio");
        const ev = engine!.soundEvents;
        const end = ev.find((e) => e.type === "fizzle" || e.type === "midnight");
        return renderEvents(ev, fromFrame, toFrame, { from: 0, to: end ? end.frame : Number.MAX_SAFE_INTEGER });
      };
      ready.then(() => {
        window.__rk = { engine: engine!, state: () => state };
      });
      ready.then(() => setPhase(params.ui && !started ? "ready" : "playing"), failed);
      return () => {
        disposed = true;
        engine?.hud.canvas.remove();
        engine?.dispose();
      };
    }

    let actx: AudioContext | null = null;
    let audio: import("./audio").RocketAudio | null = null;
    let heard = 0;
    let lightStep = 0;

    const restart = () => {
      if (playT > 8 && playN / playT < 28 && downgrade()) return;
      playT = 0;
      playN = 0;
      round++;
      state = createRocket(params.seed, level);
      bot = createBot({ seed: params.seed, ...BOT_SKILLS.showcase });
      aim = [state.tx, state.ty];
      ended = false;
      started = params.bot;
      engine?.reset(state);
      engine?.setStarted(started);
      heard = engine ? engine.soundEvents.length : 0;
      if (started) audio?.startHiss(audio.ctx.currentTime);
      setResult(null);
      setCopied(false);
      setPhase(started ? "playing" : "ready");
    };
    restartRef.current = restart;

    const unlockAudio = () => {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      if (!actx) {
        const ctx = new AC();
        actx = ctx;
        import("./audio").then(({ RocketAudio }) => {
          if (disposed) return;
          audio = new RocketAudio(ctx, 0.7);
          heard = engine ? engine.soundEvents.length : 0;
          if (started && !state.over) audio.startHiss(ctx.currentTime);
        });
      }
      if (actx.state !== "running") {
        const src = actx.createBufferSource();
        src.buffer = actx.createBuffer(1, 1, 22050);
        src.connect(actx.destination);
        src.start(0);
        actx.resume().catch(() => {});
      }
    };
    const pumpAudio = () => {
      if (!audio || !engine) return;
      const ev = engine.soundEvents;
      const now = audio.ctx.currentTime;
      const frameT = engine.frameIndex / 30;
      for (; heard < ev.length; heard++) {
        const e = ev[heard];
        if (e.type === "light") lightStep++;
        audio.play(e, now + Math.max(0, e.time - frameT), lightStep);
      }
    };
    const onVisibility = () => {
      if (!actx) return;
      if (document.hidden) actx.suspend().catch(() => {});
      else actx.resume().catch(() => {});
    };

    const begin = () => {
      if (started || !engine) return;
      started = true;
      engine.setStarted(true);
      setPhase("playing");
      audio?.startHiss(audio.ctx.currentTime);
      track("Game Start", { game: "rocket", city: params.city });
    };

    const pointers = new Map<number, { x: number; y: number }>();
    const aimAbsolute = (cx: number, cy: number) => {
      const r = host.getBoundingClientRect();
      const nx = ((cx - r.left) / r.width) * 2 - 1;
      const ny = 1 - (cy - r.top) / r.height;
      target = [Math.max(-X_LIMIT, Math.min(X_LIMIT, nx * X_LIMIT * 1.15)), Y_MIN + Math.max(0, Math.min(1, (ny - 0.1) / 0.8)) * (Y_MAX - Y_MIN)];
    };
    const onDown = (e: PointerEvent) => {
      if (onControl(e.target)) return;
      unlockAudio();
      if (ended) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (e.pointerType === "mouse") aimAbsolute(e.clientX, e.clientY);
      begin();
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "mouse") {
        aimAbsolute(e.clientX, e.clientY);
        return;
      }
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const r = host.getBoundingClientRect();
      const k = (X_LIMIT * 2.6) / r.width;
      target = [
        Math.max(-X_LIMIT, Math.min(X_LIMIT, target[0] + (e.clientX - p.x) * k)),
        Math.max(Y_MIN, Math.min(Y_MAX, target[1] - (e.clientY - p.y) * k * 1.6)),
      ];
      p.x = e.clientX;
      p.y = e.clientY;
    };
    const onUp = (e: PointerEvent) => {
      if (pointers.has(e.pointerId)) unlockAudio();
      pointers.delete(e.pointerId);
    };
    const keys = new Set<string>();
    const onKey = (e: KeyboardEvent) => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "a", "d", "w", "s", " "].includes(e.key)) return;
      if (onControl(e.target)) return;
      e.preventDefault();
      if (e.type === "keydown") {
        unlockAudio();
        keys.add(e.key);
        if (!ended) begin();
      } else keys.delete(e.key);
    };
    host.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    document.addEventListener("visibilitychange", onVisibility);

    const ro = new ResizeObserver(() => {
      if (!engine) return;
      const s = size();
      engine.resize(s.w, s.h, s.pr);
    });
    ro.observe(host);

    let last = 0;
    let acc = 0;
    let statT = 0;
    let statN = 0;
    let statMs = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!engine) return;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
      last = now;
      const ratio = gov.sample(dt);
      if (ratio !== null) {
        const s = size();
        engine.resize(s.w, s.h, ratio);
      }
      if (keys.size) {
        const sp = 9 * dt;
        const dx = (keys.has("ArrowRight") || keys.has("d") ? 1 : 0) - (keys.has("ArrowLeft") || keys.has("a") ? 1 : 0);
        const dy = (keys.has("ArrowUp") || keys.has("w") ? 1 : 0) - (keys.has("ArrowDown") || keys.has("s") ? 1 : 0);
        target = [Math.max(-X_LIMIT, Math.min(X_LIMIT, target[0] + dx * sp)), Math.max(Y_MIN, Math.min(Y_MAX, target[1] + dy * sp * 1.4))];
      }
      if (started && !state.over) {
        playT += dt;
        playN++;
      } else if (!started && params.autoTier) {
        idleT += dt;
        idleN++;
        if (idleT > 4 && idleN / idleT < 20 && downgrade()) return;
        if (idleT > 4) idleT = idleN = -1e9;
      }
      if (started && !state.over) {
        acc += dt;
        while (acc >= 1 / TICK_RATE && !state.over) {
          tick();
          acc -= 1 / TICK_RATE;
        }
      }
      if (state.over && !ended) finish();
      const t0 = performance.now();
      engine.advanceTime(dt);
      engine.render(state, state.over ? 1 : Math.min(1, acc * TICK_RATE), dt);
      pumpAudio();
      if (params.stats) {
        statMs += performance.now() - t0;
        statN++;
        statT += dt;
        if (statT > 0.5) {
          setStatsText(`${(statMs / statN).toFixed(1)} ms cpu · ${(statN / statT).toFixed(0)} fps · ${params.tier} · ${gov.ratio}x`);
          statT = statN = statMs = 0;
        }
      }
    };

    ready.then(() => {
      if (disposed) return;
      if (params.stats && engine) window.__rk = { engine, state: () => state };
      setPhase(started ? "playing" : "ready");
      raf = requestAnimationFrame(loop);
    }, failed);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      host.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      document.removeEventListener("visibilitychange", onVisibility);
      engine?.hud.canvas.remove();
      engine?.dispose();
      actx?.close().catch(() => {});
    };
  }, [displayFont, bodyFont, params]);

  if (params.record && !params.ui)
    return (
      <div ref={hostRef} style={{ position: "fixed", inset: 0, background: "#000", overflow: "hidden" }}>
        <canvas ref={canvasRef} style={{ display: "block" }} />
        <div ref={hudRef} />
      </div>
    );

  const query = [result?.run ? `${RUN_PARAM}=${result.run}` : "", params.city === DEFAULT_CITY ? "" : `${CITY_PARAM}=${params.city}`].filter(Boolean).join("&");
  const link = `${window.location.origin}${rocketGame.path}${query ? `?${query}` : ""}`;
  const text = result ? resultText(result, link, params.city) : "";

  const pickCity = (city: CityId) => {
    if (city === params.city) return;
    try {
      window.localStorage.setItem(CITY_STORAGE, city);
    } catch {}
    const url = new URL(window.location.href);
    if (city === DEFAULT_CITY) url.searchParams.delete(CITY_PARAM);
    else url.searchParams.set(CITY_PARAM, city);
    window.history.replaceState(window.history.state, "", url);
    setResult(null);
    setProgress(0);
    setPhase("loading");
    setParams((p) => ({ ...p, city }));
  };
  const toBeat = shared && shared !== "invalid" && shared.verified ? shared : null;
  const sharedDay = toBeat ? keyFromDay(toBeat.day) : null;

  const copy = () => {
    navigator.clipboard?.writeText(text).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };

  return (
    <div ref={hostRef} className={`relative h-full w-full touch-none select-none overflow-hidden ${phase === "loading" ? "" : "bg-[#0b1230]"}`} style={{ fontFamily: bodyFont }}>
      <canvas key={`${params.tier}-${params.city}`} ref={canvasRef} className={`absolute inset-0 block h-full w-full ${phase === "loading" ? "opacity-0" : ""}`} />
      <div ref={hudRef} className="pointer-events-none absolute inset-0" />
      {phase === "loading" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-[#fff6e6]">
          <div aria-hidden style={{ fontFamily: displayFont }} className="invisible text-4xl tracking-wide">
            MIDNIGHT ROCKET
          </div>
          <div role="progressbar" aria-label="Loading Midnight Rocket" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} className="h-2 w-48 overflow-hidden rounded-full bg-white/10">
            <div className="h-full bg-[#ffc531] transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        </div>
      )}
      {phase === "ready" && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[8%] flex flex-col items-center gap-2 px-4 text-center text-[#fff6e6]">
          {toBeat && (
            <div className="mb-3 rounded-2xl bg-[#0b1230]/80 px-5 py-3 ring-2 ring-emerald-300/60">
              <div className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-200">✓ Verified score to beat</div>
              <div style={{ fontFamily: displayFont }} className="text-4xl leading-tight">
                {groupDigits(toBeat.score)}
              </div>
              <div className="text-sm opacity-90">
                {toBeat.fizzled ? `fizzled at ${clockAt(toBeat.tick)}` : `${toBeat.windows} windows · x${toBeat.bestCombo} combo`}
                {sharedDay && (params.daily && toBeat.seed === params.seed ? " · today's street" : ` · ${dayLabel(sharedDay)}'s street`)}
              </div>
            </div>
          )}
          {shared && !toBeat && (
            <div className="mb-3 rounded-2xl bg-[#0b1230]/80 px-5 py-3 text-sm font-semibold text-amber-100 ring-2 ring-amber-300/50">
              This score link doesn&apos;t check out. It may have been edited.
            </div>
          )}
          <div style={{ fontFamily: displayFont }} className="text-5xl text-[#ffc531] drop-shadow-[0_3px_0_#0b1230]">
            MIDNIGHT ROCKET
          </div>
          <div className="text-lg font-medium drop-shadow-[0_2px_0_#0b1230]">Fly close to windows. Dodge wires. Burst at midnight.</div>
          <div role="radiogroup" aria-label="City" className="pointer-events-auto mt-2 flex gap-1 rounded-full bg-[#0b1230]/75 p-1 ring-1 ring-white/20">
            {CITY_IDS.map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={params.city === id}
                onClick={() => pickCity(id)}
                className={`rounded-full px-4 py-1.5 text-sm font-bold transition-colors ${params.city === id ? "bg-[#ffc531] text-[#1d0f0f]" : "text-[#fff6e6]/80 hover:text-white"}`}
              >
                {CITIES[id].label}
              </button>
            ))}
          </div>
          <div className="mt-2 animate-pulse text-base font-semibold text-[#ffc531]">Tap, click or press a key to launch</div>
          <div className="mt-3 flex gap-4 text-xs text-[#fff6e6]/70">
            <Link href="/" className="pointer-events-auto underline-offset-4 hover:underline">
              by {site.domain}
            </Link>
            <a href="/rocket/LICENSES.md" className="pointer-events-auto underline-offset-4 hover:underline">
              Credits
            </a>
          </div>
        </div>
      )}
      {(phase === "nowebgl" || phase === "error") && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 overflow-y-auto bg-[#0b1230] p-6 text-center text-[#fff6e6]">
          <div style={{ fontFamily: displayFont }} className="text-3xl text-[#ffc531]">
            MIDNIGHT ROCKET
          </div>
          <video
            className="aspect-[4/5] w-full max-w-[260px] rounded-2xl ring-2 ring-[#ffc531]/50"
            poster="/rocket/poster.jpg"
            autoPlay={!reduceMotion}
            controls={reduceMotion}
            muted
            loop
            playsInline
            preload="metadata"
          >
            <source src="/rocket/clip.webm" type="video/webm" />
            <source src="/rocket/clip.mp4" type="video/mp4" />
          </video>
          <div className="max-w-xs text-sm">
            {phase === "nowebgl"
              ? "This 3D game needs WebGL 2, which this browser doesn't have. Try it in Chrome, Safari or Firefox."
              : "The 3D game couldn't start in this browser."}
          </div>
          <Link href="/play" className="rounded-full bg-[#ffc531] px-6 py-3 font-bold text-[#1d0f0f]">
            Play the Christmas chimney game instead
          </Link>
          <Link href="/" className="text-xs text-[#fff6e6]/70 underline-offset-4 hover:underline">
            {site.domain}
          </Link>
        </div>
      )}
      {phase === "over" && result && (
        <div className="absolute inset-x-4 bottom-6 mx-auto flex max-w-sm flex-col items-center gap-2 rounded-3xl bg-[#0b1230]/90 p-5 text-center text-[#fff6e6] ring-2 ring-[#ffc531]/60">
          <div style={{ fontFamily: displayFont }} className="text-3xl text-[#ffc531]">
            {result.fizzled ? "FIZZLED" : "HAPPY NEW YEAR"}
          </div>
          <div style={{ fontFamily: displayFont }} className="text-5xl">
            {groupDigits(result.score)}
          </div>
          <div className="text-sm font-medium opacity-90">
            {result.windows} windows · best x{result.bestCombo}
            {result.fizzled && ` · ${Math.max(0, Math.ceil((GAME_TICKS - result.tick) / TICK_RATE))} s before midnight`}
          </div>
          {toBeat && (
            <div className="text-sm font-semibold text-emerald-200">
              {result.score > toBeat.score ? `You beat ${groupDigits(toBeat.score)}!` : `${groupDigits(toBeat.score - result.score + 1)} short of the score to beat`}
            </div>
          )}
          <div className="mt-2 flex w-full gap-2">
            <a
              href={`https://x.com/intent/tweet?text=${encodeURIComponent(text)}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => track("Share Score", { game: "rocket", score: result.score })}
              className="pointer-events-auto flex-1 rounded-full bg-white px-4 py-3 text-base font-bold text-[#0b1230]"
            >
              Share on X
            </a>
            <button type="button" onClick={copy} className="pointer-events-auto rounded-full bg-white/15 px-4 py-3 text-base font-bold">
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <button
            type="button"
            onClick={() => restartRef.current()}
            className="pointer-events-auto w-full rounded-full bg-[#ffc531] px-8 py-3 text-lg font-bold text-[#1d0f0f]"
          >
            Again
          </button>
          <div className="text-xs opacity-70">
            {site.domain}
            {rocketGame.path} · @{site.xHandle}
          </div>
        </div>
      )}
      {statsText && <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-black/60 px-2 py-1 font-mono text-xs text-white">{statsText}</div>}
    </div>
  );
}
