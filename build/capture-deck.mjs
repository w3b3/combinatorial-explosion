/**
 * Walks every frame of the deck in real Chrome over the DevTools protocol,
 * screenshots it, and checks the things that are easy to break silently:
 * a frame that renders empty, a console error, horizontal overflow, and
 * the reduced-motion fallback.
 *
 *   node build/capture-deck.mjs [url]
 */

import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const OUT = join(ROOT, "docs", "deck");
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const PORT = 9351;
const TARGET = process.argv[2] || "http://127.0.0.1:8766/deck.html";
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

rmSync("/private/var/folders/y6/5_xx_wr17xd1l5h6fn3gxgw40000gn/T/cs-deck", { recursive: true, force: true });
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    "--user-data-dir=/private/var/folders/y6/5_xx_wr17xd1l5h6fn3gxgw40000gn/T/cs-deck",
    "--no-first-run",
    "--no-default-browser-check",
    "--hide-scrollbars",
    "--disable-gpu",
    "--force-color-profile=srgb",
    "--window-size=1480,960",
    "about:blank",
  ],
  { stdio: "ignore" }
);

async function wsUrl() {
  for (let i = 0; i < 120; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === "page");
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(100);
  }
  throw new Error("chrome did not expose a debuggable page");
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    ws.addEventListener("message", (e) => {
      const m = JSON.parse(e.data);
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
      } else if (m.method) this.events.push(m);
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  async eval(expression) {
    const r = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || "eval failed");
    return r.result.value;
  }
}

const ws = new WebSocket(await wsUrl());
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
const cdp = new CDP(ws);

await cdp.send("Page.enable");
await cdp.send("Runtime.enable");
await cdp.send("Log.enable");
await cdp.send("Emulation.setDeviceMetricsOverride", {
  width: 1480,
  height: 960,
  deviceScaleFactor: 2,
  mobile: false,
});

await cdp.send("Page.navigate", { url: TARGET });
for (let i = 0; i < 200; i++) {
  if (cdp.events.some((e) => e.method === "Page.loadEventFired")) break;
  await sleep(50);
}
await cdp.eval(`(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return true})()`);

const frameCount = await cdp.eval(`document.querySelectorAll('.slide').length`);

async function clipShot(name) {
  const r = await cdp.eval(`(() => {
    const b = document.querySelector('.stage').getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  })()`);
  const { data } = await cdp.send("Page.captureScreenshot", {
    format: "png",
    clip: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.w), height: Math.round(r.h), scale: 1 },
  });
  writeFileSync(join(OUT, `${name}.png`), Buffer.from(data, "base64"));
}

// how much ink is actually on the active frame; catches an empty slide
const inkOf = (n) => `(() => {
  const s = document.querySelector('.slide[data-n="${n}"]');
  const shapes = s.querySelectorAll('path, text, circle, rect');
  let visible = 0;
  for (const el of shapes) {
    const cs = getComputedStyle(el);
    if (+cs.opacity < 0.05) continue;
    const b = el.getBoundingClientRect();
    if (b.width < 1 && b.height < 1) continue;
    visible++;
  }
  return visible;
})()`;

const report = [];
const failures = [];

for (let n = 1; n <= frameCount; n++) {
  await cdp.eval(`location.hash = '${n}'`);
  await sleep(150);
  await cdp.eval(
    `(async()=>{
      for (const a of document.getAnimations()) {
        const t = a.effect && a.effect.getTiming ? a.effect.getTiming() : null;
        if (t && t.iterations === Infinity) { a.pause(); a.currentTime = 0; }
        else { try { a.finish(); } catch (e) {} }
      }
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      return true;
    })()`
  );
  await sleep(120);
  const ink = await cdp.eval(inkOf(n));
  const counter = await cdp.eval(`document.getElementById('cur').textContent`);
  const active = await cdp.eval(`document.querySelector('.slide.is-active').dataset.n`);
  await clipShot(`frame-${String(n).padStart(2, "0")}`);
  report.push({ frame: n, ink, counter, active });
  console.log(`frame ${String(n).padStart(2, "0")}  ink=${String(ink).padStart(4)}  counter=${counter}  active=${active}`);
  if (ink < 12) failures.push(`frame ${n}: only ${ink} visible shapes — probably empty`);
  if (+active !== n) failures.push(`frame ${n}: active slide is ${active}`);
  if (counter !== String(n).padStart(2, "0")) failures.push(`frame ${n}: counter reads ${counter}`);
}

// keyboard contract
await cdp.eval(`location.hash = '1'`);
await sleep(120);
await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
await sleep(160);
const afterKey = await cdp.eval(`document.querySelector('.slide.is-active').dataset.n`);
if (+afterKey !== 2) failures.push(`ArrowRight did not advance (on ${afterKey})`);

await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "End", code: "End", windowsVirtualKeyCode: 35 });
await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "End", code: "End", windowsVirtualKeyCode: 35 });
await sleep(200);
const atEnd = await cdp.eval(`document.querySelector('.slide.is-active').dataset.n`);
if (+atEnd !== frameCount) failures.push(`End did not jump to the last frame (on ${atEnd})`);

// reduced motion: every frame should render finished, not blank
await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
cdp.events.length = 0;
await cdp.send("Page.navigate", { url: TARGET + "#5" });
await sleep(1400);
const rm = await cdp.eval(`(() => {
  const running = document.getAnimations().filter(a => a.playState === 'running').length;
  const s = document.querySelector('.slide.is-active');
  const hidden = [...s.querySelectorAll('path, text, circle, rect')].filter(el => +getComputedStyle(el).opacity < 0.05).length;
  return { running, frame: s.dataset.n, hidden };
})()`);
await clipShot("frame-05-reduced-motion");
if (rm.running !== 0) failures.push(`reduced motion: ${rm.running} animations still running`);
if (rm.hidden > 0) failures.push(`reduced motion: ${rm.hidden} shapes left invisible`);

// narrow viewport
await cdp.send("Emulation.setEmulatedMedia", { features: [] });
await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
cdp.events.length = 0;
await cdp.send("Page.navigate", { url: TARGET + "#3" });
await sleep(1200);
const narrow = await cdp.eval(`({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth })`);
await clipShot("frame-03-mobile");
if (narrow.scroll > narrow.inner + 1) failures.push(`mobile: horizontal overflow ${narrow.scroll} > ${narrow.inner}`);

const errors = cdp.events.filter(
  (e) =>
    e.method === "Runtime.exceptionThrown" ||
    (e.method === "Log.entryAdded" && e.params.entry.level === "error" && !/favicon/.test(e.params.entry.url || ""))
);
if (errors.length) failures.push(`${errors.length} console error(s): ${JSON.stringify(errors.map((e) => e.params.entry?.text || e.params))}`);

writeFileSync(join(OUT, "report.json"), JSON.stringify({ report, rm, narrow, failures }, null, 2));

console.log("\n" + "─".repeat(70));
if (failures.length) {
  console.log("FAIL");
  failures.forEach((f) => console.log("  ✗ " + f));
} else {
  console.log(`PASS — ${frameCount} frames render, keyboard + reduced-motion + mobile clean`);
}
console.log("shots →", OUT);

ws.close();
chrome.kill();
process.exit(failures.length ? 1 : 0);
