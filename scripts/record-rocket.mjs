#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, ...v] = a.replace(/^--/, "").split("=");
    return [k, v.length ? v.join("=") : "1"];
  }),
);

if (args.help) {
  console.log(`usage: node scripts/record-rocket.mjs [--base=http://localhost:3107] [--query="seed=7&from=51&cam=hero&hud=0"]
  [--out=./rocket-take] [--max=1800] [--format=jpg|png] [--quality=0.95] [--audio] [--mp4] [--software] [--port=0] [--ui]`);
  process.exit(0);
}

const base = args.base ?? "http://localhost:3107";
const query = args.query ?? "";
const out = resolve(args.out ?? "rocket-take");
const max = Number(args.max ?? 1800);
const format = args.format === "png" ? "png" : "jpg";
const quality = Number(args.quality ?? 0.95);
let port = Number(args.port ?? 0);
const url = `${base}/rocket?record=1${query ? `&${query.replace(/^[?&]/, "")}` : ""}`;

mkdirSync(join(out, "frames"), { recursive: true });
const profile = mkdtempSync(join(tmpdir(), "rocket-rec-"));
const gpuFlags = args.software
  ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
  : ["--use-angle=gl", "--enable-gpu", "--ignore-gpu-blocklist"];
const chrome = spawn(
  args.chrome ?? "google-chrome",
  ["--headless=new", ...gpuFlags, `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--window-size=1200,1500", "--autoplay-policy=no-user-gesture-required", "about:blank"],
  { stdio: "ignore" },
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const quit = async (code) => {
  const exited = new Promise((r) => chrome.once("exit", r));
  chrome.kill();
  await Promise.race([exited, sleep(3000)]);
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  process.exit(code);
};

let tab;
for (let i = 0; i < 100 && !tab; i++) {
  await sleep(200);
  try {
    if (!port) port = Number(readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]);
    if (!port) continue;
    const ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    if (!ver.webSocketDebuggerUrl?.includes(readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[1])) continue;
    tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page");
  } catch {}
}
if (!tab) {
  console.error("chrome did not start");
  await quit(1);
}

const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0;
const pending = new Map();
const errors = [];
ws.addEventListener("message", (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m);
    pending.delete(m.id);
  }
  if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
});
const send = (method, params = {}) =>
  new Promise((r) => {
    const i = ++id;
    pending.set(i, r);
    ws.send(JSON.stringify({ id: i, method, params }));
  });
const evaluate = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text);
  return r.result?.result?.value;
};

await send("Page.enable");
await send("Runtime.enable");
const ui = /(^|&)ui=1(&|$)/.test(query.replace(/^[?&]/, ""));
const W = Number(/(?:^|&)w=(\d+)/.exec(query)?.[1] ?? 1080);
const H = Number(/(?:^|&)h=(\d+)/.exec(query)?.[1] ?? 1350);
if (ui) await send("Emulation.setDeviceMetricsOverride", { width: Math.round(W / 3), height: Math.round(H / 3), deviceScaleFactor: 3, mobile: true });
const t0 = Date.now();
await send("Page.navigate", { url });
let ready = false;
for (let i = 0; i < 240 && !ready; i++) {
  await sleep(500);
  const st = await evaluate(`window.__ready ? window.__ready.then(() => "ready", (e) => "fail:" + e) : "wait"`).catch(() => "wait");
  if (st === "ready") ready = true;
  else if (String(st).startsWith("fail")) {
    console.error(st);
    await quit(1);
  }
}
if (!ready) {
  console.error("page never became ready", errors);
  await quit(1);
}
const renderer = await evaluate(`(() => { const g = document.querySelector("canvas").getContext("webgl2"); const e = g && g.getExtension("WEBGL_debug_renderer_info"); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : "unknown"; })()`);
console.log(`ready in ${((Date.now() - t0) / 1000).toFixed(1)} s on ${renderer}`);
console.log(url);

const type = format === "png" ? `"image/png"` : `"image/jpeg", ${quality}`;
let last = null;
const tStart = Date.now();
for (let f = 0; f < max; f++) {
  last = await evaluate(`window.__advance()`);
  let data;
  if (ui) {
    await evaluate(`new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)))`);
    const shot = await send("Page.captureScreenshot", { format: format === "png" ? "png" : "jpeg", ...(format === "png" ? {} : { quality: Math.round(quality * 100) }) });
    data = `data:,${shot.result.data}`;
  } else data = await evaluate(`window.__frame(${type})`);
  writeFileSync(join(out, "frames", `f${String(f).padStart(5, "0")}.${format}`), Buffer.from(data.split(",")[1], "base64"));
  if (f % 30 === 0) process.stdout.write(`\rframe ${f} ${last.clock}   `);
  if (last.done) break;
}
const frames = last ? last.frame : 0;
console.log(`\n${frames} frames in ${((Date.now() - tStart) / 1000).toFixed(1)} s`);
writeFileSync(join(out, "events.json"), JSON.stringify(await evaluate(`window.__events()`), null, 1));

if (args.audio || args.mp4) {
  const wav = await evaluate(`window.__audio(1, ${frames + 1})`);
  writeFileSync(join(out, "audio.wav"), Buffer.from(wav.split(",")[1], "base64"));
  console.log("audio.wav written");
}
if (args.mp4) {
  const r = spawnSync(
    "ffmpeg",
    ["-v", "error", "-y", "-framerate", "30", "-i", join(out, "frames", `f%05d.${format}`), "-i", join(out, "audio.wav"), "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", join(out, "take.mp4")],
    { stdio: "inherit" },
  );
  console.log(r.status === 0 ? `${join(out, "take.mp4")} written` : "ffmpeg failed");
}
if (errors.length) console.log("page errors:", errors.slice(0, 10));
ws.close();
await quit(0);
