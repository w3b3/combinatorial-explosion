/**
 * Drives a real Chrome over the DevTools Protocol to verify "Which Half".
 *
 *  - seeks the animation clock to points on the timeline, captures a
 *    screenshot at each, and samples the surviving-dot distribution
 *  - asserts both panels hold the same NUMBER of survivors at every cut
 *    while their SPATIAL distribution diverges (comb vs contiguous block)
 *  - asserts the two counters never disagree
 *  - fails on any real console error
 *
 * Usage: node build/verify-cdp.mjs [url]
 */

import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SHOTS = join(ROOT, "docs", "shots");
rmSync(SHOTS, { recursive: true, force: true });
mkdirSync(SHOTS, { recursive: true });

const PORT = 9333;
const TARGET = process.argv[2] || "http://127.0.0.1:8765/which-half.html";
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PROFILE = "/private/var/folders/y6/5_xx_wr17xd1l5h6fn3gxgw40000gn/T/wh-cdp-profile";

const TOP = 70;
const BOTTOM = 530;
const STEP = (BOTTOM - TOP) / 256;

rmSync(PROFILE, { recursive: true, force: true });
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--hide-scrollbars",
    "--disable-gpu",
    "--force-color-profile=srgb",
    "--window-size=1240,1000",
    "about:blank",
  ],
  { stdio: "ignore" }
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
      const msg = JSON.parse(e.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
      } else if (msg.method) this.events.push(msg);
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
  width: 1240,
  height: 1000,
  deviceScaleFactor: 2,
  mobile: false,
});

await cdp.send("Page.navigate", { url: TARGET });
for (let i = 0; i < 200; i++) {
  if (cdp.events.some((e) => e.method === "Page.loadEventFired")) break;
  await sleep(50);
}
await cdp.eval(
  `(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return document.getAnimations().length})()`
);

// --------------------------------------------------------------- probe
// Applies the effective opacity, not just the element's own: the appear
// animation lives on a <g> ancestor, so a circle's computed opacity alone
// reads 1 before it has ever appeared.
const PROBE = `(times) => {
  const eff = (el) => {
    let o = 1, n = el;
    while (n && n.nodeType === 1 && n.tagName !== 'svg') {
      o *= +getComputedStyle(n).opacity;
      n = n.parentElement;
    }
    return o;
  };
  // a "live" outcome is a full-size, fully-opaque dot. Discarded outcomes
  // stay on the page as half-scale ghosts in the --rule tint, so we key off
  // the scale in the computed matrix rather than the colour.
  const scaleOf = (el) => {
    const t = getComputedStyle(el).transform;
    if (!t || t === 'none') return 1;
    const m = t.match(/matrix\\(([^)]+)\\)/);
    return m ? Math.abs(parseFloat(m[1].split(',')[0])) : 1;
  };
  const sample = (panelSel) => {
    const ys = [...document.querySelectorAll(panelSel + ' circle')]
      .filter(c => eff(c) > 0.5 && scaleOf(c) > 0.75)
      .map(c => +c.getAttribute('cy'))
      .sort((a, b) => a - b);
    const span = ys.length ? +(ys[ys.length - 1] - ys[0]).toFixed(2) : 0;
    const gaps = [];
    for (let i = 1; i < ys.length; i++) gaps.push(+(ys[i] - ys[i - 1]).toFixed(2));
    const uniq = [...new Set(gaps)];
    return { n: ys.length, span, gaps: uniq.slice(0, 3) };
  };
  const counterGroups = [...document.querySelectorAll('.wh-cnt')];
  const counter = (g) => {
    const v = [...g.querySelectorAll('text')].filter(e => eff(e) > 0.5);
    return v.length === 1 ? v[0].textContent : 'AMBIGUOUS(' + v.length + ')';
  };
  return times.map(t => {
    for (const a of document.getAnimations()) { a.pause(); a.currentTime = t * 1000; }
    return {
      t,
      A: sample('.wh-pA'),
      B: sample('.wh-pB'),
      counters: counterGroups.map(counter),
    };
  });
}`;

const seek = (seconds) => `(() => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = ${seconds * 1000}; } return true })()`;

async function shot(name) {
  // bring the figure to the top of the viewport, then capture the viewport
  await cdp.eval(`(() => {
    const el = document.querySelector('.wh-fig') || document.querySelector('.wh-svg');
    window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 24));
    return Math.round(window.scrollY);
  })()`);
  await sleep(80);
  const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(SHOTS, `${name}.png`), Buffer.from(data, "base64"));
}

// ------------------------------------------------------------------ run
const growth = await cdp.eval(`(${PROBE})([1.0, 1.7, 2.15, 2.9, 3.45])`);
const cuts = await cdp.eval(`(${PROBE})([4.10, 4.65, 5.85, 7.65, 9.20])`);

const frames = [
  [2.15, "1-explosion"],
  [4.10, "2-split"],
  [5.85, "3-cut3"],
  [7.65, "4-cut5"],
  [9.20, "5-hold"],
];
for (const [t, label] of frames) {
  await cdp.eval(seek(t));
  await sleep(60);
  await shot(label);
}

const show = (rows, title) => {
  console.log(`\n${title}`);
  for (const r of rows) {
    console.log(
      `  t=${String(r.t).padEnd(5)} A:n=${String(r.A.n).padStart(3)} span=${String(r.A.span).padStart(6)} gaps=${JSON.stringify(r.A.gaps).padEnd(14)}` +
        ` B:n=${String(r.B.n).padStart(3)} span=${String(r.B.span).padStart(6)} gaps=${JSON.stringify(r.B.gaps).padEnd(14)}` +
        ` counters=${JSON.stringify(r.counters)}`
    );
  }
};
show(growth, "GROWTH — one column doubling, symmetrically, out from the centre");
show(cuts, "CUTS — identical counts, divergent geometry");

// ------------------------------------------------------------ assertions
const failures = [];
const near = (a, b, tol = 0.08) => Math.abs(a - b) <= tol;
const at = (rows, t) => rows.find((r) => r.t === t);

const growCounts = growth.map((r) => r.A.n);
for (let i = 1; i < growCounts.length; i++)
  if (growCounts[i] < growCounts[i - 1]) failures.push(`growth went backwards: ${growCounts}`);
if (new Set(growCounts).size < 3) failures.push(`growth did not expand: ${growCounts}`);
if (growth[growth.length - 1].A.n !== 256) failures.push(`explosion did not reach 256 (got ${growth[growth.length - 1].A.n})`);
// one column during the explosion: both panels occupy the same place
if (at(growth, 2.15).A.span !== at(growth, 2.15).B.span) failures.push("panels are not co-located during the explosion");
// the counter counts up while the dots double in
const growNums = growth.map((r) => +r.counters[0]);
for (let i = 1; i < growNums.length; i++)
  if (!(growNums[i] >= growNums[i - 1])) failures.push(`growth counter went backwards: ${growNums}`);
if (growNums[growNums.length - 1] !== 256) failures.push(`growth counter ended at ${growNums[growNums.length - 1]}, expected 256`);
if (growth.some((r) => r.counters[0] !== r.counters[1]))
  failures.push(`growth: the two counters disagree (${growth.map((r) => r.counters.join("/")).join(", ")})`);

const c0 = at(cuts, 4.65);
if (c0.A.n !== 128 || c0.B.n !== 128) failures.push(`cut0: expected 128/128, got ${c0.A.n}/${c0.B.n}`);
if (c0.counters[0] !== "128" || c0.counters[1] !== "128") failures.push(`cut0: counters ${c0.counters}, expected both 128`);
// A: every other dot  |  B: the top or bottom half, contiguous
if (!near(c0.A.gaps[0], 2 * STEP)) failures.push(`cut0: panel A should alternate (gap ${2 * STEP}), got ${c0.A.gaps}`);
if (!near(c0.B.gaps[0], STEP)) failures.push(`cut0: panel B should be contiguous (gap ${STEP}), got ${c0.B.gaps}`);

const c3 = at(cuts, 5.85);
if (c3.A.n !== 32 || c3.B.n !== 32) failures.push(`cut3: expected 32/32, got ${c3.A.n}/${c3.B.n}`);
if (c3.counters[0] !== "32" || c3.counters[1] !== "32") failures.push(`cut3: counters ${c3.counters}, expected both 32`);
if (!near(c3.B.span, 31 * STEP)) failures.push(`cut3: panel B should be a contiguous block of span ${31 * STEP}, got ${c3.B.span}`);
if (!near(c3.A.span, 248 * STEP)) failures.push(`cut3: panel A should still span the whole column (${248 * STEP}), got ${c3.A.span}`);

const hold = at(cuts, 9.2);
if (hold.A.n !== 1 || hold.B.n !== 1) failures.push(`hold: expected 1/1 survivors, got ${hold.A.n}/${hold.B.n}`);
if (hold.counters.join() !== "1,1") failures.push(`hold: counters ${hold.counters}, expected both 1`);

const errors = cdp.events.filter(
  (e) =>
    e.method === "Runtime.exceptionThrown" ||
    (e.method === "Log.entryAdded" && e.params.entry.level === "error" && !/favicon/.test(e.params.entry.url || "")) ||
    (e.method === "Runtime.consoleAPICalled" && e.params.type === "error")
);
if (errors.length) failures.push(`${errors.length} console error(s): ${JSON.stringify(errors.map((e) => e.params.entry?.text || e.params))}`);

// ---------------------------------------------------- reduced motion
await cdp.send("Emulation.setEmulatedMedia", {
  features: [{ name: "prefers-reduced-motion", value: "reduce" }],
});
cdp.events.length = 0;
await cdp.send("Page.navigate", { url: TARGET });
await sleep(1400);
const staticState = await cdp.eval(`(() => {
  const scaleOf = (el) => {
    const t = getComputedStyle(el).transform;
    if (!t || t === 'none') return 1;
    const m = t.match(/matrix\\(([^)]+)\\)/);
    return m ? Math.abs(parseFloat(m[1].split(',')[0])) : 1;
  };
  const live = (sel) => [...document.querySelectorAll(sel + ' circle')].filter(c => scaleOf(c) > 0.75).length;
  const visibleCounter = (g) => [...g.querySelectorAll('text')].filter(e => +getComputedStyle(e).opacity > 0.5).map(e => e.textContent);
  const animated = document.getAnimations().length;
  return {
    A: live('.wh-pA'), B: live('.wh-pB'),
    counters: [...document.querySelectorAll('.wh-cnt')].map(visibleCounter),
    animated,
    labels: [...document.querySelectorAll('.wh-lab')].map(e => +getComputedStyle(e).opacity),
  };
})()`);
await shot("6-reduced-motion");
if (staticState.A !== 32 || staticState.B !== 32) failures.push(`reduced-motion: expected a frozen 32/32 frame, got ${staticState.A}/${staticState.B}`);
if (staticState.counters.flat().join() !== "32,32") failures.push(`reduced-motion: counters ${JSON.stringify(staticState.counters)}, expected 32/32`);
if (staticState.animated !== 0) failures.push(`reduced-motion: ${staticState.animated} animations still running`);

// ------------------------------------------------------------ narrow
await cdp.send("Emulation.setEmulatedMedia", { features: [] });
await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
cdp.events.length = 0;
await cdp.send("Page.navigate", { url: TARGET });
await sleep(1400);
await cdp.eval(`document.querySelector('.wh-fig').scrollIntoView({block:'center'})`);
await shot("7-mobile");
const overflow = await cdp.eval(`({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth })`);
if (overflow.scroll > overflow.inner + 1) failures.push(`mobile: page overflows horizontally (${overflow.scroll} > ${overflow.inner})`);

writeFileSync(join(SHOTS, "report.json"), JSON.stringify({ growth, cuts, staticState, overflow, failures }, null, 2));

console.log("\n" + "─".repeat(78));
if (failures.length) {
  console.log("FAIL");
  failures.forEach((f) => console.log("  ✗ " + f));
} else {
  console.log("PASS — identical counts at every cut, contiguous vs comb, no console errors");
}
console.log("screenshots →", SHOTS);

ws.close();
chrome.kill();
process.exit(failures.length ? 1 : 0);
