import * as THREE from "three";
import {
  BloomEffect,
  BlendFunction,
  BrightnessContrastEffect,
  DepthOfFieldEffect,
  EffectComposer,
  EffectPass,
  NoiseEffect,
  Pass,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from "postprocessing";
import type { N8AOPostPass } from "n8ao";
import { MotionBlurEffect } from "./motionblur";
import { PARTICLE_LAYER, ParticlePass } from "./particlepass";
import { sideIndex } from "../level";
import { GAME_TICKS, speedAt, TICK_RATE, type RocketEvent, type RocketState } from "../sim";
import { buildCity, windowKey, type City, type CityChunk } from "./city";
import { Fireworks, PALETTE, type ShellType } from "./fireworks";
import { Hud, type HudFonts, type HudMode } from "./hud";
import type { CityId } from "../cities";
import { createMaterials, shared, type MaterialSet } from "./materials";
import { SmokeSystem, SparkSystem } from "./particles";
import { buildRocket, type RocketModel } from "./rocket";
import { SignAtlas } from "./signs";
import { buildSky, buildSkyline, buildSnow } from "./sky";
import { TextureBank, type SurfaceName } from "./textures";

export type Tier = "ultra" | "high" | "low";
export type CameraMode = "chase" | "hero" | "street";

export interface EngineOptions {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  pixelRatio: number;
  tier: Tier;
  record: boolean;
  fonts: HudFonts;
  seed: number;
  camera: CameraMode;
  city: CityId;
  signFont?: Promise<unknown>;
}

export interface SoundEvent {
  frame: number;
  time: number;
  type: string;
  [k: string]: number | string;
}

const TIERS: Record<Tier, { ao: boolean; blur: number; reflect: number; sparks: number; smoke: number; lamps: number; bursts: number; snow: number; quality: number; smaa: SMAAPreset; chunk: number; far: number; fog: number; dof: boolean; show: number; glow: number; puff: [number, number] }> = {
  ultra: { ao: true, blur: 16, reflect: 0.5, sparks: 120000, smoke: 6000, lamps: 6, bursts: 4, snow: 6000, quality: 1, smaa: SMAAPreset.HIGH, chunk: 90, far: 520, fog: 1, dof: true, show: 1, glow: 8, puff: [1e4, 3] },
  high: { ao: false, blur: 10, reflect: 0.35, sparks: 70000, smoke: 3500, lamps: 4, bursts: 3, snow: 3500, quality: 0.75, smaa: SMAAPreset.MEDIUM, chunk: 90, far: 430, fog: 1.12, dof: true, show: 1, glow: 8, puff: [1e4, 3] },
  low: { ao: false, blur: 0, reflect: 0, sparks: 30000, smoke: 700, lamps: 2, bursts: 2, snow: 1500, quality: 0.45, smaa: SMAAPreset.LOW, chunk: 180, far: 340, fog: 1.45, dof: false, show: 0.6, glow: 5, puff: [0.45, 7] },
};

const SURFACES: SurfaceName[] = ["brick", "concrete", "plaster", "asphalt", "metal", "pavement"];
const SHELLS: ShellType[] = ["peony", "chrysanthemum", "willow", "crossette", "crackle"];

function damp(a: number, b: number, k: number, dt: number) {
  return b + (a - b) * Math.exp(-k * dt);
}

export class RocketEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly hud: Hud;
  private composer: EffectComposer;
  private dofPass: EffectPass | null = null;
  private dof: DepthOfFieldEffect | null = null;
  private bloom: BloomEffect;
  private tone: ToneMappingEffect;
  private ao: N8AOPostPass | null = null;
  private blur: MotionBlurEffect | null = null;
  private bank = new TextureBank();
  private mats: MaterialSet;
  private atlas: SignAtlas | null = null;
  private city: City | null = null;
  private rocket: RocketModel;
  private rocketLight: THREE.PointLight;
  private lampLights: THREE.SpotLight[] = [];
  private lampDir = new THREE.Vector3();
  private burstLights: THREE.PointLight[] = [];
  private sparks: SparkSystem;
  private smoke: SmokeSystem;
  private fw: Fireworks;
  private sky: ReturnType<typeof buildSky>;
  private snow: ReturnType<typeof buildSnow>;
  private tier: (typeof TIERS)[Tier];
  private opts: EngineOptions;
  private time = 0;
  private frame = 0;
  private streaming = false;
  private drawn = 0;
  private streamed: Promise<void> = Promise.resolve();
  private envHold: THREE.WebGLRenderTarget | null = null;
  private dead = false;
  private camPos = new THREE.Vector3(0, 11.6, 8);
  private camLook = new THREE.Vector3(0, 10, -20);
  private camInit = false;
  private prev = { d: 0, x: 0, y: 10 };
  private cur = { d: 0, x: 0, y: 10, vx: 0, vy: 0, tick: 0 };
  private yaw = 0;
  private pitch = 0;
  private spin = 0;
  private nextAmbient = 1.5;
  private finaleAt = -1;
  private finaleOrigin = new THREE.Vector3();
  private finaleShells = 0;
  private fizzled = -1;
  private sounds: SoundEvent[] = [];
  private hero = { init: false, t0: 0, x: 0, y: 0, z: 0, v: 0 };
  private street = { init: false, z: 0, side: 1, lx: 0, ly: 0, lz: 0 };
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private rocketScale = 1;
  private hudMode: HudMode = "all";
  private started = false;
  private size = 100;
  private heroShot = false;
  private heroQueue: { at: number; type: ShellType; pos: THREE.Vector3; power: number; c: [number, number, number]; c2: [number, number, number] }[] = [];
  private inTick = false;
  private litLog: [number, number, number][] = [];
  private reflRT: THREE.WebGLRenderTarget | null = null;
  private mirror = new THREE.PerspectiveCamera();
  private plane = new THREE.Plane();
  private clip = new THREE.Vector4();
  private q = new THREE.Vector4();
  private bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

  constructor(opts: EngineOptions) {
    this.opts = opts;
    this.tier = TIERS[opts.tier];
    const renderer = new THREE.WebGLRenderer({
      canvas: opts.canvas,
      antialias: false,
      stencil: false,
      depth: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: opts.record,
    });
    renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
    renderer.setPixelRatio(opts.pixelRatio);
    renderer.setSize(opts.width, opts.height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.toneMappingExposure = 1;
    this.renderer = renderer;

    this.camera = new THREE.PerspectiveCamera(56, opts.width / opts.height, 0.1, 3000);
    const jp = opts.city === "shibuya";
    this.scene.fog = new THREE.FogExp2(jp ? new THREE.Color(0.009, 0.007, 0.016) : new THREE.Color(0.007, 0.008, 0.015), 0.0042);

    this.sky = buildSky(shared.uTime, jp ? "neon" : "warm");
    this.scene.add(this.sky.mesh);
    this.scene.add(buildSkyline(opts.seed, shared.uTime));
    this.snow = buildSnow(jp ? 0 : this.tier.snow, shared.uTime);
    this.scene.add(this.snow.points);
    shared.uSnow.value = jp ? 0 : 1;

    this.mats = createMaterials(this.bank);

    const moon = new THREE.DirectionalLight(new THREE.Color(0.55, 0.62, 0.85), 0.05);
    moon.position.set(-40, 80, -60);
    this.scene.add(moon);
    const hemi = new THREE.HemisphereLight(new THREE.Color(0.18, 0.12, 0.1), new THREE.Color(0.03, 0.03, 0.05), 0.025);
    this.scene.add(hemi);

    this.rocket = buildRocket(opts.fonts.display);
    this.scene.add(this.rocket.group);
    this.rocketLight = new THREE.PointLight(new THREE.Color(1, 0.55, 0.22), 60, 0, 2);
    this.scene.add(this.rocketLight);
    for (let i = 0; i < this.tier.lamps; i++) {
      const l = new THREE.SpotLight(jp ? new THREE.Color(1, 0.93, 0.82) : new THREE.Color(1, 0.7, 0.4), 0, 34, 0.95, 0.6, 2);
      this.lampLights.push(l);
      this.scene.add(l, l.target);
    }
    for (let i = 0; i < this.tier.bursts; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 0, 2);
      this.burstLights.push(l);
      this.scene.add(l);
    }

    this.sparks = new SparkSystem(this.tier.sparks, shared.uTime);
    this.smoke = new SmokeSystem(this.tier.smoke, shared.uTime, ...this.tier.puff);
    this.smoke.mesh.layers.set(PARTICLE_LAYER);
    this.sparks.mesh.layers.set(PARTICLE_LAYER);
    this.mirror.layers.enable(PARTICLE_LAYER);
    this.scene.add(this.smoke.mesh, this.sparks.mesh);
    this.scene.traverse((o) => {
      if ((o as THREE.Light).isLight) o.layers.enable(PARTICLE_LAYER);
    });
    this.fw = new Fireworks(this.sparks, this.smoke, opts.seed ^ 0x7f4a7c15, this.tier.quality);

    const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
    composer.addPass(new RenderPass(this.scene, this.camera));
    if (this.tier.blur > 0) {
      this.blur = new MotionBlurEffect(this.tier.blur);
      composer.addPass(new EffectPass(this.camera, this.blur));
    }
    composer.addPass(new ParticlePass(composer, this.scene, this.camera));
    if (this.tier.dof) {
      this.dof = new DepthOfFieldEffect(this.camera, { focusDistance: 30, focusRange: 25, bokehScale: 1.1, resolutionScale: 0.5 });
      this.dofPass = new EffectPass(this.camera, this.dof);
      this.dofPass.enabled = false;
      composer.addPass(this.dofPass);
    }
    this.bloom = new BloomEffect({ mipmapBlur: true, intensity: 0.7, luminanceThreshold: 1.35, luminanceSmoothing: 0.35, radius: 0.72, levels: this.tier.glow });
    this.tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
    const vignette = new VignetteEffect({ offset: 0.3, darkness: 0.6 });
    const grade = new BrightnessContrastEffect({ brightness: -0.015, contrast: 0.16 });
    composer.addPass(new EffectPass(this.camera, this.bloom, this.tone, grade, vignette));
    const smaa = new SMAAEffect({ preset: this.tier.smaa });
    const noise = new NoiseEffect({ premultiply: true, blendFunction: BlendFunction.SCREEN });
    noise.blendMode.opacity.value = 0.22;
    const last = new EffectPass(this.camera, smaa, noise);
    last.dithering = true;
    composer.addPass(last);
    this.composer = composer;

    if (this.tier.reflect > 0) {
      this.reflRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
      this.sizeReflection();
      shared.uReflOn.value = 1;
    } else shared.uReflOn.value = 0;

    this.hud = new Hud(opts.fonts, Math.round(opts.width * opts.pixelRatio), Math.round(opts.height * opts.pixelRatio));
  }

  async load(state: RocketState, onProgress?: (p: number) => void, all = false) {
    if (this.tier.ao && !this.ao) await this.attachAO();
    if (this.dead) return;
    const whole = this.opts.record || all;
    if (whole) this.stream();
    else this.holdEnvironment();
    const initial = whole ? Infinity : this.tier.chunk >= 180 ? 1 : Math.ceil(this.tier.far / this.tier.chunk);
    let early: Promise<unknown> = Promise.resolve();
    if (this.opts.signFont) await this.opts.signFont;
    if (this.dead) return;
    this.atlas = new SignAtlas(this.opts.fonts.display, this.opts.city);
    this.city = await buildCity(state.level, this.mats, this.atlas, (c, i, n) => {
      this.scene.add(c.group);
      if (i < n) onProgress?.((i + 1) / n);
      if (i === 0 && !whole) early = Promise.all([this.compileObjects([c]), this.compilePost()]);
    }, this.opts.record ? 0 : 1, this.tier.chunk, initial);
    if (whole) {
      await this.streamed;
      this.city.refreshInstanced();
    }
    this.syncState(state, 0);
    this.syncState(state, 1);
    this.updateCamera(state, 1, 1 / 30, true);
    await early;
    await Promise.all(whole ? [this.compileObjects(this.city.chunks), this.compilePost()] : this.city.chunks.slice(1).map((c) => this.compileGroup(c.group)));
    this.updateChunks();
    this.preupload(this.city.chunks.filter((c) => !c.group.visible));
  }

  private compileObjects(chunks: CityChunk[]) {
    const r = this.renderer;
    const shown = chunks.map((c) => c.group.visible);
    for (const c of chunks) c.group.visible = true;
    const target = r.getRenderTarget();
    r.setRenderTarget(this.composer.inputBuffer);
    const ready = r.compileAsync(this.scene, this.camera);
    r.setRenderTarget(target);
    chunks.forEach((c, i) => (c.group.visible = shown[i]));
    return ready;
  }

  private async attachAO() {
    const { N8AOPostPass } = await import("n8ao");
    if (this.dead) return;
    const ao = new N8AOPostPass(this.scene, this.camera, this.opts.width, this.opts.height);
    ao.configuration.aoRadius = 1.6;
    ao.configuration.distanceFalloff = 1;
    ao.configuration.intensity = 2.4;
    ao.configuration.halfRes = true;
    ao.configuration.gammaCorrection = false;
    ao.configuration.color = new THREE.Color(0, 0, 0);
    ao.setQualityMode("Medium");
    this.composer.addPass(ao, 1);
    this.ao = ao;
  }

  private compileGroup(group: THREE.Object3D) {
    const r = this.renderer;
    const shown = group.visible;
    group.visible = true;
    const target = r.getRenderTarget();
    r.setRenderTarget(this.composer.inputBuffer);
    const ready = r.compileAsync(group, this.camera, this.scene);
    r.setRenderTarget(target);
    group.visible = shown;
    return ready;
  }

  private compilePost() {
    const r = this.renderer;
    const target = r.getRenderTarget();
    const quad = (Pass as unknown as { fullscreenGeometry: THREE.BufferGeometry }).fullscreenGeometry;
    const ready: Promise<unknown>[] = [];
    const passes = this.composer.passes;
    const last = passes[passes.length - 1];
    for (const [toScreen, mats] of [
      [false, [...this.postMaterials()].filter((m) => !last.renderToScreen || m !== last.fullscreenMaterial)],
      [true, last.renderToScreen ? [last.fullscreenMaterial] : []],
    ] as const) {
      const holder = new THREE.Scene();
      for (const m of mats) holder.add(new THREE.Mesh(quad, m));
      r.setRenderTarget(toScreen ? null : this.composer.inputBuffer);
      ready.push(r.compileAsync(holder, this.camera));
    }
    r.setRenderTarget(target);
    return Promise.all(ready);
  }

  private postMaterials() {
    const found = new Set<THREE.Material>();
    const seen = new Set<object>([this.scene, this.camera, this.renderer, this.composer]);
    const walk = (o: unknown, depth: number) => {
      if (!o || typeof o !== "object" || seen.has(o) || depth > 6 || ArrayBuffer.isView(o)) return;
      seen.add(o);
      const v = o as { isMaterial?: boolean; isObject3D?: boolean; isTexture?: boolean; isWebGLRenderTarget?: boolean; isBufferGeometry?: boolean };
      if (v.isMaterial) {
        found.add(o as THREE.Material);
        return;
      }
      if (v.isObject3D) {
        (o as THREE.Object3D).traverse((c) => {
          const m = (c as THREE.Mesh).material;
          if ((c as THREE.Mesh).isMesh && m) (Array.isArray(m) ? m : [m]).forEach((x) => found.add(x));
        });
        return;
      }
      if (v.isTexture || v.isWebGLRenderTarget || v.isBufferGeometry) return;
      for (const k of Object.keys(o)) walk((o as Record<string, unknown>)[k], depth + 1);
    };
    for (const p of this.composer.passes) walk(p, 0);
    return found;
  }

  private stream() {
    if (this.streaming) return;
    this.streaming = true;
    const env = this.bank.loadEnvironment(this.renderer).then((t) => {
      if (!t || this.dead) return;
      this.scene.environment = t;
      this.scene.environmentIntensity = 0.022;
      this.envHold?.dispose();
      this.envHold = null;
    });
    const tex = this.bank.loadSurfaces(this.renderer, SURFACES).then(() => {
      if (!this.dead) this.city?.refreshInstanced();
    });
    this.streamed = Promise.all([env, tex]).then(() => {});
  }

  private holdEnvironment() {
    const pm = new THREE.PMREMGenerator(this.renderer);
    const s = new THREE.Scene();
    s.background = new THREE.Color(0.02, 0.018, 0.03);
    this.envHold = pm.fromScene(s, 0, 0.1, 100, { size: 256 });
    pm.dispose();
    this.scene.environment = this.envHold.texture;
    this.scene.environmentIntensity = 0.022;
  }

  private buildAhead() {
    const city = this.city;
    if (!city || city.complete || (!this.started && this.drawn < 2)) return;
    const last = city.chunks[city.chunks.length - 1];
    const need = -this.camera.position.z + this.tier.far + this.tier.chunk;
    if (!city.building && last && last.d1 >= need) return;
    const c = city.buildNext(this.started ? 4 : 12);
    if (c) this.preupload([c]);
  }

  private sizeReflection() {
    if (!this.reflRT) return;
    const k = this.tier.reflect * this.opts.pixelRatio;
    this.reflRT.setSize(Math.max(1, Math.round(this.opts.width * k)), Math.max(1, Math.round(this.opts.height * k)));
  }

  private renderReflection() {
    const rt = this.reflRT;
    if (!rt) return;
    const cam = this.camera;
    cam.updateMatrixWorld();
    const m = this.mirror;
    const camPos = this.tmp.setFromMatrixPosition(cam.matrixWorld);
    if (camPos.y <= 0.05) return;
    m.position.set(camPos.x, -camPos.y, camPos.z);
    const rot = new THREE.Matrix4().extractRotation(cam.matrixWorld);
    const look = this.tmp2.set(0, 0, -1).applyMatrix4(rot).add(camPos);
    look.y = -look.y;
    m.up.set(0, 1, 0).applyMatrix4(rot);
    m.up.y = -m.up.y;
    m.lookAt(look);
    m.far = cam.far;
    m.near = cam.near;
    m.updateMatrixWorld();
    m.projectionMatrix.copy(cam.projectionMatrix);
    shared.uReflMatrix.value.copy(this.bias).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    this.plane.set(new THREE.Vector3(0, 1, 0), -0.01).applyMatrix4(m.matrixWorldInverse);
    this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    const e = m.projectionMatrix.elements;
    this.q.set((Math.sign(this.clip.x) + e[8]) / e[0], (Math.sign(this.clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    this.clip.multiplyScalar(2 / this.clip.dot(this.q));
    e[2] = this.clip.x;
    e[6] = this.clip.y;
    e[10] = this.clip.z + 1;
    e[14] = this.clip.w;
    m.projectionMatrixInverse.copy(m.projectionMatrix).invert();
    shared.uRefl.value = shared.blackTexture;
    const snow = this.snow.points.visible;
    const halo = this.rocket.halo.visible;
    this.snow.points.visible = false;
    this.rocket.halo.visible = false;
    const r = this.renderer;
    const prevTarget = r.getRenderTarget();
    r.setRenderTarget(rt);
    r.clear();
    r.render(this.scene, m);
    r.setRenderTarget(prevTarget);
    this.snow.points.visible = snow;
    this.rocket.halo.visible = halo;
    shared.uRefl.value = rt.texture;
  }

  setHud(mode: HudMode) {
    this.hudMode = mode;
  }

  setStarted(v: boolean) {
    this.started = v;
  }

  resize(width: number, height: number, pixelRatio: number) {
    this.opts.width = width;
    this.opts.height = height;
    this.opts.pixelRatio = pixelRatio;
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.composer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.hud.resize(Math.round(width * pixelRatio), Math.round(height * pixelRatio));
    this.sizeReflection();
  }

  get soundEvents(): readonly SoundEvent[] {
    return this.sounds;
  }

  private sound(type: string, extra: Record<string, number | string> = {}, delay = 0) {
    const base = this.frame + (this.inTick ? 1 : 0);
    const frame = base + Math.round(delay * 30);
    this.sounds.push({ frame, time: +(base / 30 + delay).toFixed(4), type, ...extra });
  }

  syncState(s: RocketState, which: 0 | 1) {
    if (which === 0) {
      this.prev.d = this.cur.d;
      this.prev.x = this.cur.x;
      this.prev.y = this.cur.y;
    }
    this.cur.d = s.d;
    this.cur.x = s.x;
    this.cur.y = s.y;
    this.cur.vx = s.vx;
    this.cur.vy = s.vy;
    this.cur.tick = s.tick;
    this.size = s.size;
    if (which === 0) return;
    this.prev.d = s.d;
    this.prev.x = s.x;
    this.prev.y = s.y;
  }

  beforeTick() {
    this.prev.d = this.cur.d;
    this.prev.x = this.cur.x;
    this.prev.y = this.cur.y;
  }

  afterTick(s: RocketState, events: readonly RocketEvent[] | null, quiet = false) {
    this.cur.d = s.d;
    this.cur.x = s.x;
    this.cur.y = s.y;
    this.cur.vx = s.vx;
    this.cur.vy = s.vy;
    this.cur.tick = s.tick;
    this.size = s.size;
    this.inTick = true;
    if (events) for (const e of events) this.onEvent(s, e, quiet);
    this.inTick = false;
  }

  private onEvent(s: RocketState, e: RocketEvent, quiet: boolean) {
    const t = this.time;
    if (e.type === "light") {
      const key = windowKey(sideIndex(e.side), e.col, e.floor);
      const hit = this.city?.windowIndex.get(key);
      if (hit) {
        const c = this.city!.chunks[hit[0]];
        if (c.roomAttr) {
          this.litLog.push([hit[0], hit[1], c.roomAttr.getY(hit[1])]);
          c.roomAttr.setY(hit[1], quiet ? Math.max(0, t - 30) : t);
          c.roomAttr.clearUpdateRanges();
          c.roomAttr.addUpdateRange(hit[1] * 4, 4);
          c.roomAttr.needsUpdate = true;
        }
      }
      if (quiet) return;
      const b = s.level.buildings[s.level.cols[sideIndex(e.side)][e.col].b - 1];
      const fx = e.side * (b.facade - 0.15);
      this.fw.glint(fx, e.y, -e.d, t, -e.side, 0.6 + 0.1 * e.combo);
      this.tmp.set(fx, e.y, -e.d).project(this.camera);
      const W = this.hud.canvas.width;
      const H = this.hud.canvas.height;
      this.hud.onLight(e.points, (this.tmp.x * 0.5 + 0.5) * W, (-this.tmp.y * 0.5 + 0.5) * H, t);
      this.sound("light", { combo: e.combo, points: e.points, side: e.side });
    } else if (e.type === "combo") {
      if (quiet) return;
      this.hud.onCombo(t);
      this.sound("combo", { combo: e.combo });
    } else if (e.type === "chainBreak") {
      if (!quiet) this.sound("chainBreak", { chain: e.chain });
    } else if (e.type === "hit") {
      if (quiet) return;
      this.fw.impact(e.x, e.y, -e.d - 0.6, t);
      this.hud.onHit(t);
      this.sound("hit", { kind: e.kind, size: e.size });
    } else if (e.type === "fizzle") {
      this.fizzled = t;
      this.fw.fizzle(e.tick ? s.x : 0, s.y, -s.d, t);
      this.hud.onFizzle(t);
      this.sound("fizzle");
    } else if (e.type === "midnight") {
      this.finaleAt = t;
      this.finaleOrigin.set(s.x, s.y, -s.d);
      this.hud.onMidnight(t);
      this.sound("midnight", { bonus: e.bonus, size: e.size, combo: e.combo });
    }
  }

  private shellAt(type: ShellType, pos: THREE.Vector3, power: number, color: [number, number, number], color2?: [number, number, number], rise = 0) {
    const t = this.time;
    const travel = rise > 0 ? Math.min(2.2, 0.9 + rise / 70) : 0;
    if (rise > 0) {
      this.fw.launchTrail(pos.x + (Math.random() - 0.5) * 6, pos.y - rise, pos.z, pos.x, pos.y, pos.z, t, travel);
      this.sound("launch", { distance: +pos.distanceTo(this.camera.position).toFixed(1) });
    }
    this.fw.shell(type, pos.x, pos.y, pos.z, t + travel, power, color, color2);
    const dist = pos.distanceTo(this.camera.position);
    this.sound("boom", { shell: type, power: +power.toFixed(2), distance: +dist.toFixed(1) }, travel + dist / 343);
    if (type === "crackle") this.sound("crackle", { distance: +dist.toFixed(1) }, travel + 1.1 + dist / 343);
  }

  private ambient() {
    if (this.time < this.nextAmbient) return;
    const R = () => this.fw.random();
    const prog = Math.min(1, this.cur.tick / GAME_TICKS);
    const late = Math.max(0, (prog - 0.83) / 0.17);
    const gap = (2.4 - prog * 1.2 - late * 0.7) * (0.6 + R() * 0.8);
    this.nextAmbient = this.time + Math.max(0.3, gap) / this.tier.show;
    const cam = this.camera;
    const f = cam.getWorldDirection(this.tmp);
    const fz = Math.abs(f.z) > 0.2 ? Math.sign(f.z) : -1;
    const dist = 150 + R() * 230;
    const z = cam.position.z + fz * dist;
    const x = (R() - 0.5) * dist * 0.22;
    const y = 55 + R() * 70;
    const type = SHELLS[Math.floor(R() * SHELLS.length)];
    const c = PALETTE[Math.floor(R() * PALETTE.length)];
    const c2 = PALETTE[Math.floor(R() * PALETTE.length)];
    this.tmp2.set(x, y, z);
    this.shellAt(type, this.tmp2, 1.5 + R() * 1.3, c, c2, y);
  }

  private finale() {
    if (this.finaleAt < 0) return;
    const since = this.time - this.finaleAt;
    const plan = [0, 0.35, 0.6, 0.9, 1.15, 1.4, 1.7, 2.0, 2.3, 2.7, 3.0, 3.3, 3.7, 4.0, 4.3, 4.6, 5.0, 5.3, 5.6, 6.0, 6.3, 6.6, 7.0];
    while (this.finaleShells < plan.length && since >= plan[this.finaleShells]) {
      const k = this.finaleShells++;
      const o = this.finaleOrigin;
      const hero = this.opts.camera === "hero";
      const bx = hero ? 0 : o.x;
      const by = hero ? 12 : o.y;
      const bz = hero ? this.camera.position.z : o.z;
      const dir = hero ? 1 : -1;
      if (k === 0) {
        const power = 1.8 + (this.size / 100) * 2.0;
        this.tmp2.set(bx * 0.3, by + 30, bz + dir * 70);
        this.shellAt("peony", this.tmp2, power, PALETTE[0], PALETTE[1]);
        this.tmp2.y += 3;
        this.tmp2.z += dir * 4;
        this.heroQueue.push({ at: this.time + 0.25, type: "chrysanthemum", pos: this.tmp2.clone(), power: power * 0.8, c: PALETTE[3], c2: PALETTE[3] });
        continue;
      }
      const n = Math.max(1, Math.round((k > 15 ? 3 : 2) * this.tier.show));
      for (let j = 0; j < n; j++) {
        const side = (k + j) % 2 === 0 ? -1 : 1;
        const R = () => this.fw.random();
        this.tmp2.set(side * (6 + R() * 26), 42 + R() * 45, bz + dir * (80 + R() * 90));
        const type = SHELLS[(k + j * 2) % SHELLS.length];
        this.shellAt(type, this.tmp2, 2.2 + R() * 1.4, PALETTE[(k + j) % PALETTE.length], PALETTE[(k + j + 2) % PALETTE.length], this.tmp2.y - by);
      }
    }
  }

  private updateBurstLights() {
    const t = this.time;
    this.fw.lights = this.fw.lights.filter((l) => t - l.born < l.decay * 6);
    const live = this.fw.lights
      .map((l) => {
        const age = t - l.born;
        const k = age < 0 ? 0 : Math.exp(-age / l.decay) * Math.min(1, age * 9);
        return { l, k: k * l.peak };
      })
      .sort((a, b) => b.k / (1 + this.tmp.set(b.l.x, b.l.y, b.l.z).distanceToSquared(this.camera.position) * 0.0004) - a.k / (1 + this.tmp.set(a.l.x, a.l.y, a.l.z).distanceToSquared(this.camera.position) * 0.0004));
    let flashR = 0;
    let flashG = 0;
    let flashB = 0;
    for (const { l, k } of live) {
      const d2 = this.tmp.set(l.x, l.y, l.z).distanceToSquared(this.camera.position);
      const f = (k / (1 + d2 * 0.0004)) * 0.00006;
      flashR += l.r * f;
      flashG += l.g * f;
      flashB += l.b * f;
    }
    this.sky.uniforms.uFlash.value.setRGB(Math.min(0.6, flashR), Math.min(0.6, flashG), Math.min(0.6, flashB));
    if (live[0]) this.sky.uniforms.uFlashDir.value.set(live[0].l.x, live[0].l.y, live[0].l.z).sub(this.camera.position).normalize();
    this.burstLights.forEach((pl, i) => {
      const e = live[i];
      if (!e || e.k < 1) {
        pl.intensity = 0;
        return;
      }
      pl.position.set(e.l.x, e.l.y, e.l.z);
      pl.color.setRGB(e.l.r, e.l.g, e.l.b);
      const d2 = pl.position.distanceToSquared(this.camera.position);
      pl.intensity = Math.min(e.k * 6, 8 * d2);
    });
  }

  private updateLamps() {
    if (!this.city) return;
    const fwd = this.camera.getWorldDirection(this.lampDir);
    const focus = -this.camera.position.z - fwd.z * 16;
    const n = this.lampLights.length;
    const ranked = this.city.lamps
      .map((l) => ({ l, r: Math.abs(l.d - focus) }))
      .filter((e) => e.r < 160)
      .sort((a, b) => a.r - b.r)
      .slice(0, n + 1);
    const fade = ranked.length > n ? ranked[n].r : 160;
    this.lampLights.forEach((pl, i) => {
      const e = ranked[i];
      if (!e) {
        pl.intensity = 0;
        return;
      }
      const w = Math.max(0, Math.min(1, (fade - e.r) / (fade * 0.4 + 1e-3)));
      pl.position.set(e.l.x, e.l.y - 0.3, -e.l.d);
      pl.target.position.set(e.l.x * 0.1, 0, -e.l.d);
      pl.target.updateMatrixWorld();
      pl.intensity = 500 * w * w * (3 - 2 * w);
    });
  }

  private updateChunks() {
    if (!this.city) return;
    const camD = -this.camera.position.z;
    const back = this.opts.camera === "chase" ? 40 : 160;
    for (const c of this.city.chunks) c.group.visible = c.d1 > camD - back && c.d0 < camD + this.tier.far;
  }

  private updateRocket(alpha: number, dt: number) {
    const p = this.prev;
    const c = this.cur;
    const d = p.d + (c.d - p.d) * alpha;
    const x = p.x + (c.x - p.x) * alpha;
    const y = p.y + (c.y - p.y) * alpha;
    const fwd = speedAt(c.tick) / TICK_RATE;
    const targetYaw = Math.atan2(-c.vx, fwd);
    const targetPitch = Math.atan2(c.vy, fwd);
    this.yaw = damp(this.yaw, targetYaw, 10, dt);
    this.pitch = damp(this.pitch, targetPitch, 10, dt);
    this.spin += dt * 2.2;
    const g = this.rocket.group;
    g.position.set(x, y, -d);
    g.rotation.set(this.pitch, this.yaw, 0, "YXZ");
    this.rocket.body.rotation.z = this.spin + this.yaw * -1.5;
    this.rocketScale = damp(this.rocketScale, 0.75 + (this.size / 100) * 0.45, 4, dt);
    const visible = this.fizzled < 0 && this.finaleAt < 0;
    g.visible = visible || this.time - Math.max(this.fizzled, this.finaleAt) < 0.05;
    g.scale.setScalar(this.rocketScale);
    const power = 0.6 + (this.size / 100) * 0.6;
    this.rocket.flameMat.uniforms.uTime.value = this.time;
    this.rocket.flameMat.uniforms.uPower.value = power;
    this.rocket.halo.scale.setScalar(0.7 + power * 0.35);
    const nearCam = Math.min(1, Math.max(0, (g.position.distanceTo(this.camera.position) - 1.5) / 4));
    const haloK = nearCam * nearCam * (3 - 2 * nearCam);
    (this.rocket.halo.material as THREE.ShaderMaterial).uniforms.uColor.value.setRGB(2.4 * haloK, 1.1 * haloK, 0.35 * haloK);
    this.rocket.halo.visible = g.visible;
    g.updateMatrixWorld(true);
    const noz = this.tmp.copy(this.rocket.nozzle).applyMatrix4(this.rocket.body.matrixWorld);
    const flick = 0.93 + 0.07 * Math.sin(this.time * 13) * Math.sin(this.time * 7.3);
    const inward = Math.max(0, Math.abs(noz.x) - 3.5) * 0.45 * Math.sign(noz.x);
    this.rocketLight.position.copy(noz).add(this.tmp2.set(-inward, 0.2, 0.3));
    this.rocketLight.intensity = g.visible ? 18 * power * flick : 0;
    if (g.visible) {
      const vz = -fwd * TICK_RATE;
      this.fw.exhaust(noz.x, noz.y, noz.z, c.vx * TICK_RATE, c.vy * TICK_RATE, vz, this.time, dt, 900 * power, power);
      this.fw.trailSmoke(noz.x, noz.y, noz.z, this.time, dt, 26);
    }
  }

  private updateCamera(s: RocketState, alpha: number, dt: number, snap = false) {
    const p = this.prev;
    const c = this.cur;
    const d = p.d + (c.d - p.d) * alpha;
    const x = p.x + (c.x - p.x) * alpha;
    const y = p.y + (c.y - p.y) * alpha;
    const cam = this.camera;
    if (this.opts.camera === "hero") {
      this.heroCamera(d, x, y, dt, snap);
      return;
    }
    if (this.opts.camera === "street") {
      this.streetCamera(d, x, y, dt, snap);
      return;
    }
    const portrait = this.opts.height > this.opts.width;
    const back = portrait ? 8.2 : 6.8;
    const up = portrait ? 1.9 : 1.5;
    const ending = this.finaleAt >= 0 ? Math.min(1, (this.time - this.finaleAt) / 2.5) : 0;
    const tx = x * 0.45;
    const ty = y + up + ending * 2;
    const tz = -d + back + ending * 10;
    const lx = x * 0.92;
    const ly = y + 0.5 + ending * 22;
    const lz = -d - 13 - ending * 30;
    if (snap || !this.camInit) {
      this.camPos.set(tx, ty, tz);
      this.camLook.set(lx, ly, lz);
      this.camInit = true;
    } else {
      this.camPos.x = damp(this.camPos.x, tx, 4.5, dt);
      this.camPos.y = damp(this.camPos.y, ty, 4.5, dt);
      this.camPos.z = damp(this.camPos.z, tz, 12, dt);
      this.camLook.x = damp(this.camLook.x, lx, 6, dt);
      this.camLook.y = damp(this.camLook.y, ly, 6, dt);
      this.camLook.z = damp(this.camLook.z, lz, 12, dt);
    }
    cam.position.copy(this.camPos);
    cam.lookAt(this.camLook);
    cam.rotateZ(-this.cur.vx * 0.5);
    cam.fov = damp(cam.fov, (portrait ? 62 : 54) + (speedAt(s.tick) - 22) * 0.6, 3, dt);
    cam.updateProjectionMatrix();
    if (ending > 0) this.focus(cam.position.distanceTo(this.finaleOrigin) + 20, 160);
    else this.focus(0, 0);
  }

  private focus(distance: number, range: number) {
    if (!this.dofPass || !this.dof) return;
    this.dofPass.enabled = range > 0;
    if (range <= 0) return;
    this.dof.cocMaterial.focusDistance = distance;
    this.dof.cocMaterial.focusRange = range;
  }

  private streetCamera(d: number, x: number, y: number, dt: number, snap: boolean) {
    const cam = this.camera;
    const st = this.street;
    const rz = -d;
    let cut = snap || !st.init;
    if (st.init && rz < st.z - 22) cut = true;
    if (cut) {
      st.init = true;
      st.side = x > 0.5 ? -1 : x < -0.5 ? 1 : -st.side;
      st.z = rz - 52;
      st.lx = x;
      st.ly = y;
      st.lz = rz;
      this.blur?.reset();
    }
    const px = st.side * 5.0;
    cam.position.set(px, 1.8, st.z);
    st.lx = damp(st.lx, x, 9, dt);
    st.ly = damp(st.ly, y + 0.4, 9, dt);
    st.lz = damp(st.lz, rz, 9, dt);
    if (cut) {
      st.lx = x;
      st.ly = y + 0.4;
      st.lz = rz;
    }
    const ahead = st.lz < st.z;
    cam.lookAt(st.lx, Math.max(st.ly, ahead ? 4 : 2.5), st.lz + (ahead ? -6 : 0));
    cam.fov = this.opts.height > this.opts.width ? 52 : 44;
    cam.updateProjectionMatrix();
    this.focus(0, 0);
  }

  private heroCamera(d: number, x: number, y: number, dt: number, snap: boolean) {
    const cam = this.camera;
    const h = this.hero;
    if (snap || !h.init) {
      h.init = true;
      h.t0 = this.time;
      h.z = -d - 7;
      h.x = x * 0.4;
      h.y = Math.max(1.3, y - 2.4);
      h.v = speedAt(this.cur.tick);
      this.heroShot = false;
    }
    const since = this.time - h.t0;
    const T1 = 2.6;
    const speed = speedAt(this.cur.tick);
    const target = since < T1 ? speed : speed * Math.max(0, 1 - (since - T1) / 1.4) + 1.5;
    h.v = damp(h.v, target, 3, dt);
    h.z -= h.v * dt;
    if (since < T1) {
      h.x = damp(h.x, x * 0.4, 2, dt);
      h.y = damp(h.y, Math.max(1.3, y - 2.4), 2, dt);
    } else {
      h.y += dt * 1.4;
      h.x = damp(h.x, x > 0 ? -1.5 : 1.5, 1.2, dt);
    }
    cam.position.set(h.x, h.y, h.z);
    const k = Math.max(0, Math.min(1, (since - T1 - 0.6) / 1.6));
    const e = k * k * (3 - 2 * k);
    const sky = this.tmp2.set(1.5, 72, h.z + 150);
    const r = this.tmp.set(x, y + 0.25, Math.max(-d - 0.6, h.z + 3));
    const look = r.lerp(sky, e);
    if (snap) this.camLook.copy(look);
    else {
      const kk = since < T1 + 0.6 ? 14 : 5;
      this.camLook.x = damp(this.camLook.x, look.x, kk, dt);
      this.camLook.y = damp(this.camLook.y, look.y, kk, dt);
      this.camLook.z = damp(this.camLook.z, look.z, kk, dt);
    }
    cam.lookAt(this.camLook);
    cam.fov = 52 - e * 6;
    cam.updateProjectionMatrix();
    if (!this.heroShot && e > 0.35) {
      this.heroShot = true;
      const R = () => this.fw.random();
      this.tmp2.set(-3 + R() * 3, 56, h.z + 78);
      this.shellAt("peony", this.tmp2, 3.6, PALETTE[0], PALETTE[1], 52);
      this.heroQueue.push({ at: this.time + 0.55, type: "willow", pos: new THREE.Vector3(-22, 50, h.z + 105), power: 2.8, c: PALETTE[0], c2: PALETTE[0] });
      this.heroQueue.push({ at: this.time + 1.0, type: "crossette", pos: new THREE.Vector3(20, 62, h.z + 115), power: 2.6, c: PALETTE[2], c2: PALETTE[3] });
      this.heroQueue.push({ at: this.time + 1.5, type: "peony", pos: new THREE.Vector3(4, 70, h.z + 140), power: 3.0, c: PALETTE[1], c2: PALETTE[4] });
      this.nextAmbient = this.time + 2.2;
    }
    while (this.heroQueue.length && this.heroQueue[0].at <= this.time) {
      const q = this.heroQueue.shift()!;
      this.shellAt(q.type, q.pos, q.power, q.c, q.c2, q.pos.y - 2);
    }
    const focus = cam.position.distanceTo(this.tmp.set(x, y, -d));
    this.focus(focus, this.tier.ao && e < 0.25 ? Math.max(14, focus * 3) : 0);
  }

  heroStart() {
    this.blur?.reset();
    this.hero.init = false;
    this.heroShot = false;
    this.heroQueue.length = 0;
  }

  scheduleShow(count: number, within: number) {
    for (let i = 0; i < count; i++) this.nextAmbient = Math.min(this.nextAmbient, this.time + (within * i) / count);
  }

  advanceTime(dt: number) {
    this.time += dt;
    this.frame++;
  }

  private preupload(list: CityChunk[]) {
    if (!this.city || !list.length) return;
    const r = this.renderer;
    const rt = new THREE.WebGLRenderTarget(4, 4);
    const cam = new THREE.PerspectiveCamera(100, 1, 0.5, 600);
    cam.layers.enableAll();
    const prev = r.getRenderTarget();
    const shown = this.city.chunks.map((c) => c.group.visible);
    for (const c of list) {
      for (const o of this.city.chunks) o.group.visible = o === c;
      cam.position.set(0, 14, -c.d0 + 12);
      cam.lookAt(0, 8, -c.d1);
      cam.updateMatrixWorld();
      r.setRenderTarget(rt);
      r.render(this.scene, cam);
    }
    r.setRenderTarget(prev);
    this.city.chunks.forEach((c, i) => (c.group.visible = shown[i]));
    rt.dispose();
  }

  warm(s: RocketState, frames: number) {
    const dt = 1 / 30;
    for (let i = 0; i < frames; i++) {
      this.advanceTime(dt);
      this.render(s, 1, dt, false);
    }
    this.frame = 0;
    this.sounds.length = 0;
  }

  reset(s: RocketState) {
    if (this.city) {
      for (let i = this.litLog.length - 1; i >= 0; i--) {
        const [ci, inst, y] = this.litLog[i];
        const attr = this.city.chunks[ci].roomAttr;
        if (!attr) continue;
        attr.setY(inst, y);
        attr.clearUpdateRanges();
        attr.needsUpdate = true;
      }
    }
    this.litLog.length = 0;
    this.finaleAt = -1;
    this.finaleShells = 0;
    this.fizzled = -1;
    this.nextAmbient = this.time + 1.5;
    this.fw.lights.length = 0;
    this.hud.reset();
    this.hud.freezeClock(null);
    this.syncState(s, 1);
    this.yaw = this.pitch = 0;
    this.updateCamera(s, 1, 1 / 30, true);
    if (this.opts.camera === "hero") this.heroStart();
  }

  render(s: RocketState, alpha: number, dt: number, draw = true) {
    shared.uTime.value = this.time;
    this.updateRocket(alpha, dt);
    this.updateCamera(s, alpha, dt);
    if (draw) this.buildAhead();
    this.updateChunks();
    this.updateLamps();
    this.ambient();
    this.finale();
    while (this.opts.camera !== "hero" && this.heroQueue.length && this.heroQueue[0].at <= this.time) {
      const q = this.heroQueue.shift()!;
      this.shellAt(q.type, q.pos, q.power, q.c, q.c2);
    }
    this.updateBurstLights();
    this.snow.uniforms.uCenter.value.copy(this.camera.position);
    this.snow.uniforms.uScale.value = (this.opts.height * this.opts.pixelRatio) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    const fog = this.scene.fog as THREE.FogExp2;
    const prog = Math.min(1, s.tick / GAME_TICKS);
    fog.density = (0.0034 + prog * 0.0016 + (this.finaleAt >= 0 ? 0.0012 : 0)) * this.tier.fog;
    this.sky.uniforms.uHaze.value = prog * 0.25;
    this.sparks.flush();
    this.smoke.flush();
    if (!draw) {
      this.blur?.reset();
      return;
    }
    if (this.blur) {
      this.blur.track(this.camera);
      this.blur.strength = Math.min(2.5, (this.opts.record ? 1 / 30 : 1 / 50) / Math.max(dt, 1 / 240)) * (this.opts.camera === "street" ? 0.45 : 1);
      const rp = this.tmp.copy(this.rocket.group.position).project(this.camera);
      const edge = this.tmp2.set(1, 0, 0).applyQuaternion(this.camera.quaternion).multiplyScalar(1.1 * this.rocketScale).add(this.rocket.group.position).project(this.camera);
      const aspect = this.opts.width / this.opts.height;
      const rad = Math.hypot((edge.x - rp.x) * 0.5 * aspect, (edge.y - rp.y) * 0.5);
      this.blur.setMask(rp.x * 0.5 + 0.5, rp.y * 0.5 + 0.5, rp.z < 1 && this.rocket.group.visible ? Math.max(0.02, rad) : 0, aspect);
    }
    this.renderReflection();
    this.composer.render(dt);
    this.hud.draw(s, this.time, this.hudMode, this.started);
    if (!this.streaming && ++this.drawn > 3) this.stream();
  }

  get frameIndex() {
    return this.frame;
  }

  get seconds() {
    return this.time;
  }

  finaleDone() {
    return this.finaleAt >= 0 && this.time - this.finaleAt > 9;
  }

  fizzleDone() {
    return this.fizzled >= 0 && this.time - this.fizzled > 3;
  }

  snapshot(withHud: boolean, type = "image/png", quality = 0.92): string {
    const src = this.renderer.domElement;
    if (!withHud) return src.toDataURL(type, quality);
    const c = document.createElement("canvas");
    c.width = src.width;
    c.height = src.height;
    const g = c.getContext("2d")!;
    g.drawImage(src, 0, 0);
    g.drawImage(this.hud.canvas, 0, 0, c.width, c.height);
    return c.toDataURL(type, quality);
  }

  dispose() {
    this.dead = true;
    this.envHold?.dispose();
    this.city?.dispose();
    this.atlas?.texture.dispose();
    this.atlas?.material.dispose();
    this.rocket.dispose();
    this.composer.dispose();
    this.reflRT?.dispose();
    this.renderer.dispose();
  }
}
