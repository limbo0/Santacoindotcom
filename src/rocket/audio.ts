import type { SoundEvent } from "./render/engine";

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

function noiseBuffer(ctx: BaseAudioContext, seconds: number) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const b = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = b.getChannelData(0);
  let s = 0x9e3779b9;
  for (let i = 0; i < len; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    d[i] = ((s >>> 0) / 4294967296) * 2 - 1;
  }
  return b;
}

function impulse(ctx: BaseAudioContext, seconds: number, decay: number) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let s = 0x2545f491 + c * 977;
    for (let i = 0; i < len; i++) {
      s = (Math.imul(s, 1103515245) + 12345) | 0;
      const n = ((s >>> 0) / 4294967296) * 2 - 1;
      const t = i / len;
      const early = i < ctx.sampleRate * 0.09 && (i % 2711 < 40 || i % 4093 < 30) ? 2.5 : 1;
      d[i] = n * Math.pow(1 - t, decay) * early;
    }
  }
  return b;
}

export class RocketAudio {
  readonly ctx: BaseAudioContext;
  private master: GainNode;
  private dry: GainNode;
  private wet: GainNode;
  private noise: AudioBuffer;
  private hissNode: AudioBufferSourceNode | null = null;
  private hissGain: GainNode | null = null;

  constructor(ctx: BaseAudioContext, volume = 0.8) {
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    this.master.connect(comp).connect(ctx.destination);
    this.dry = ctx.createGain();
    this.dry.connect(this.master);
    const verb = ctx.createConvolver();
    verb.buffer = impulse(ctx, 2.6, 3.2);
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.35;
    this.wet.connect(verb).connect(this.master);
    this.noise = noiseBuffer(ctx, 3);
  }

  setVolume(v: number) {
    this.master.gain.value = v;
  }

  private out(node: AudioNode, wet = 0.3) {
    node.connect(this.dry);
    if (wet > 0) {
      const g = this.ctx.createGain();
      g.gain.value = wet;
      node.connect(g).connect(this.wet);
    }
  }

  private noiseSrc(when: number, dur: number, offset = 0) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.start(when, offset % 2.5, dur + 0.05);
    return src;
  }

  private env(g: GainNode, when: number, peak: number, attack: number, decay: number) {
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), when + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, when + attack + decay);
  }

  private tone(when: number, freq: number, type: OscillatorType, peak: number, attack: number, decay: number, wet = 0.25, endFreq?: number) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, when);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, when + attack + decay);
    const g = this.ctx.createGain();
    this.env(g, when, peak, attack, decay);
    o.connect(g);
    this.out(g, wet);
    o.start(when);
    o.stop(when + attack + decay + 0.05);
  }

  light(when: number, combo: number, step: number) {
    const n = SCALE[Math.min(SCALE.length - 1, (combo - 1 + step) % SCALE.length)];
    const f = 880 * Math.pow(2, n / 12);
    this.tone(when, f, "sine", 0.07, 0.004, 0.32, 0.4);
    this.tone(when, f * 2.01, "sine", 0.025, 0.003, 0.18, 0.4);
    this.tone(when, f * 3.02, "triangle", 0.01, 0.002, 0.08, 0.2);
  }

  combo(when: number, combo: number) {
    const base = 523.25 * Math.pow(2, Math.min(combo, 9) / 24);
    [0, 4, 7, 12].forEach((n, i) => this.tone(when + i * 0.06, base * Math.pow(2, n / 12), "triangle", 0.06, 0.005, 0.35, 0.45));
  }

  chainBreak(when: number) {
    this.tone(when, 220, "sine", 0.06, 0.01, 0.25, 0.2, 140);
  }

  hit(when: number) {
    this.tone(when, 120, "sine", 0.5, 0.004, 0.28, 0.15, 45);
    const src = this.noiseSrc(when, 0.3, when * 7.1);
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 1800;
    f.Q.value = 0.8;
    const g = this.ctx.createGain();
    this.env(g, when, 0.35, 0.002, 0.22);
    src.connect(f).connect(g);
    this.out(g, 0.25);
  }

  launch(when: number, distance: number) {
    const v = Math.min(0.12, 18 / Math.max(20, distance));
    const o = this.ctx.createOscillator();
    o.type = "sine";
    const f0 = 1500 + (distance % 7) * 60;
    o.frequency.setValueAtTime(f0, when);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.62, when + 1.3);
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 9;
    const lg = this.ctx.createGain();
    lg.gain.value = 25;
    lfo.connect(lg).connect(o.frequency);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(v, when + 0.15);
    g.gain.setValueAtTime(v, when + 1.0);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 1.35);
    o.connect(g);
    this.out(g, 0.5);
    o.start(when);
    lfo.start(when);
    o.stop(when + 1.4);
    lfo.stop(when + 1.4);
  }

  boom(when: number, distance: number, power: number) {
    const near = Math.max(0, 1 - distance / 600);
    const v = Math.min(0.9, (0.25 + power * 0.18) * (60 / Math.max(40, distance)) + 0.08);
    const src = this.noiseSrc(when, 2.4, when * 3.3);
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(400 + near * 2600, when);
    lp.frequency.exponentialRampToValueAtTime(90, when + 1.6);
    const g = this.ctx.createGain();
    this.env(g, when, v, 0.006, 1.9);
    src.connect(lp).connect(g);
    this.out(g, 0.9);
    this.tone(when, 70, "sine", v * 0.9, 0.005, 0.9, 0.5, 32);
  }

  crackle(when: number, distance: number) {
    const v = Math.min(0.18, 30 / Math.max(40, distance));
    let s = Math.floor(when * 1000) | 1;
    for (let i = 0; i < 70; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) | 0;
      const t = when + ((s >>> 0) / 4294967296) * 1.1;
      const src = this.noiseSrc(t, 0.03, i * 0.37);
      const hp = this.ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 2500;
      const g = this.ctx.createGain();
      this.env(g, t, v * (0.5 + ((s >>> 8) & 255) / 512), 0.001, 0.025);
      src.connect(hp).connect(g);
      this.out(g, 0.6);
    }
  }

  fizzle(when: number) {
    this.tone(when, 300, "sine", 0.25, 0.005, 0.18, 0.2, 90);
    const src = this.noiseSrc(when + 0.08, 1.2, 1.7);
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(3000, when + 0.08);
    bp.frequency.exponentialRampToValueAtTime(400, when + 1.1);
    bp.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, when + 0.08);
    g.gain.exponentialRampToValueAtTime(0.22, when + 0.14);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 1.2);
    src.connect(bp).connect(g);
    this.out(g, 0.3);
    this.stopHiss(when);
  }

  midnight(when: number) {
    [0, 4, 7, 12, 16].forEach((n, i) => this.tone(when + 0.5 + i * 0.03, 392 * Math.pow(2, n / 12), "triangle", 0.05, 0.02, 2.4, 0.7));
    this.stopHiss(when);
  }

  startHiss(when: number) {
    if (this.hissNode) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 2400;
    bp.Q.value = 0.7;
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 6000;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(0.05, when + 0.3);
    src.connect(bp).connect(lp).connect(g);
    this.out(g, 0.15);
    src.start(when);
    this.hissNode = src;
    this.hissGain = g;
  }

  stopHiss(when: number) {
    if (!this.hissNode || !this.hissGain) return;
    this.hissGain.gain.cancelScheduledValues(when);
    this.hissGain.gain.setValueAtTime(0.05, when);
    this.hissGain.gain.exponentialRampToValueAtTime(0.0001, when + 0.25);
    this.hissNode.stop(when + 0.3);
    this.hissNode = null;
    this.hissGain = null;
  }

  play(e: SoundEvent, when: number, step = 0) {
    const n = (k: string, d = 0) => (typeof e[k] === "number" ? (e[k] as number) : d);
    switch (e.type) {
      case "light":
        this.light(when, n("combo", 1), step);
        break;
      case "combo":
        this.combo(when, n("combo", 2));
        break;
      case "chainBreak":
        this.chainBreak(when);
        break;
      case "hit":
        this.hit(when);
        break;
      case "launch":
        this.launch(when, n("distance", 150));
        break;
      case "boom":
        this.boom(when, n("distance", 150), n("power", 2));
        break;
      case "crackle":
        this.crackle(when, n("distance", 150));
        break;
      case "fizzle":
        this.fizzle(when);
        break;
      case "midnight":
        this.midnight(when);
        break;
    }
  }
}

export function encodeWav(buffer: AudioBuffer, skipSeconds = 0): string {
  const rate = buffer.sampleRate;
  const start = Math.floor(skipSeconds * rate);
  const frames = Math.max(0, buffer.length - start);
  const ch = Math.min(2, buffer.numberOfChannels);
  const bytes = 44 + frames * ch * 2;
  const view = new DataView(new ArrayBuffer(bytes));
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, "RIFF");
  view.setUint32(4, bytes - 8, true);
  str(8, "WAVE");
  str(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, ch, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * ch * 2, true);
  view.setUint16(32, ch * 2, true);
  view.setUint16(34, 16, true);
  str(36, "data");
  view.setUint32(40, frames * ch * 2, true);
  const data = Array.from({ length: ch }, (_, c) => buffer.getChannelData(c));
  let o = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < ch; c++) {
      const v = Math.max(-1, Math.min(1, data[c][start + i]));
      view.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      o += 2;
    }
  }
  const u8 = new Uint8Array(view.buffer);
  let bin = "";
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return `data:audio/wav;base64,${btoa(bin)}`;
}

export async function renderEvents(events: readonly SoundEvent[], fromFrame: number, toFrame: number, flying: { from: number; to: number } | null): Promise<string> {
  const pre = 3;
  const rate = 48000;
  const seconds = Math.max(0.1, (toFrame - fromFrame) / 30) + pre;
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
  const a = new RocketAudio(ctx, 0.8);
  const t0 = fromFrame / 30 - pre;
  if (flying) {
    const s = Math.max(t0, flying.from / 30);
    const e = flying.to / 30;
    if (e > s) {
      a.startHiss(s - t0);
      a.stopHiss(e - t0);
    }
  }
  let step = 0;
  for (const e of events) {
    const at = e.time - t0;
    if (at < 0 || at > seconds) continue;
    if (e.type === "light") step++;
    a.play(e, at, step);
  }
  const buf = await ctx.startRendering();
  return encodeWav(buf, pre);
}
