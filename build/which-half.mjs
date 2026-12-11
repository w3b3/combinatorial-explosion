/**
 * "Which Half" — a self-contained animated SVG for Section V.
 *
 * Thesis: a cut of 50% is not the same as another cut of 50%. Ask the
 * load-bearing question first and the survivors stay a solid, readable
 * block. Ask it last and they decay into an unreadable comb. The counter
 * shows the same number on both sides at every step; only the pattern
 * differs.
 *
 * No runtime JS: the whole loop is CSS keyframes over a fixed 11s cycle.
 *
 * Usage:  node build/which-half.mjs   -> writes which-half.html
 *         renderFigure()              -> the fragment for index.html
 */

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// ---------------------------------------------------------------- timeline
const T = 11.0;
const APPEAR_START = 0.3;
const ROUND_STEP = 0.32;
const BURST_DUR = 0.46;
const APPEAR_DUR = 0.34;
const SPLIT_START = 3.05;
const SPLIT_END = 3.55;
const LABEL_START = 3.45;
const CUT_START = 4.15;
const CUT_STEP = 0.6;
const CUT_DUR = 0.4;
const LAST_CUT_END = CUT_START + 7 * CUT_STEP + CUT_DUR; // 8.75
const OUT_START = 10.0;
const OUT_END = 10.6;

// ------------------------------------------------------------------- math
const NBITS = 8;
const NODES = 1 << NBITS; // 256

const pct = (t) => +(Math.min(t / T, 1) * 100).toFixed(3);
const f2 = (n) => n.toFixed(2);
const bit = (i, b) => (i >> b) & 1;

const reverseBits = (i) => {
  let r = 0;
  for (let b = 0; b < NBITS; b++) r |= bit(i, b) << (NBITS - 1 - b);
  return r;
};

const highestBit = (x) => (x === 0 ? -1 : 31 - Math.clz32(x));

/**
 * Which doubling generation a dot belongs to. Using the bit-reversal of the
 * index spreads each generation uniformly across the column, so the
 * explosion grows symmetrically outward from the centre rather than
 * filling top to bottom.
 */
export const appearRound = (i) => (i === 0 ? 0 : highestBit(reverseBits(i)) + 1);

/**
 * Index of the first cut that excludes dot `i`, given the order in which
 * the questions (bits) are asked. Returns NBITS when the dot survives all
 * eight cuts. This function is the entire argument of the piece.
 */
export const fadeAt = (i, bits) => {
  for (let k = 0; k < bits.length; k++) if (bit(i, bits[k]) === 0) return k;
  return NBITS;
};

// Panel A asks the trivial question first (least significant bit).
// Panel B asks the killer question first (most significant bit).
export const ORDERS = {
  A: [0, 1, 2, 3, 4, 5, 6, 7],
  B: [7, 6, 5, 4, 3, 2, 1, 0],
};

// --------------------------------------------------------------- geometry
const W = 1000;
const H = 600;
const TOP = 70;
const BOTTOM = 530;
const STEP = (BOTTOM - TOP) / NODES;
const R = 0.95;

const AX = 330;
const BX = 670;
const CENTER = 500;
const SPLIT = CENTER - AX;
const COUNTER_Y = 580;

const yOf = (i) => TOP + (i + 0.5) * STEP;

/**
 * The counter is the same number on both panels at all times. It climbs
 * 1 → 2 → 4 … → 256 as the dots appear, then halves back to 1 as the cuts
 * land, and the two panels never disagree.
 */
export function counterStates() {
  const states = [];
  // while the column grows the counter doubles on every burst, a hair
  // after the generation lands
  for (let r = 0; r <= NBITS; r++) {
    states.push({ t: APPEAR_START + r * ROUND_STEP + 0.12, v: 1 << r });
  }
  // then it ticks down exactly when each cut finishes, so the number on
  // screen always equals the number of live dots
  for (let k = 0; k < NBITS; k++) {
    states.push({ t: CUT_START + k * CUT_STEP + CUT_DUR, v: NODES >> (k + 1) });
  }
  return states;
}

// -------------------------------------------------------------------- css
function keyframes(name, stops) {
  return `@keyframes ${name}{${stops.map(([t, decl]) => `${pct(t)}%{${decl}}`).join("")}}`;
}

function buildStyles() {
  const INK = "var(--ink,#1a1815)";
  const PRUNED = "var(--pruned,#c9c1ae)";
  const ACCENT = "var(--accent,#a8452f)";

  const css = [
    `.wh-svg{display:block;width:100%;height:auto;font-family:'Inter Tight',system-ui,sans-serif}`,
    `.wh-svg circle{fill:${INK};transform-box:fill-box;transform-origin:center}`,
    `.wh-a0,.wh-a1,.wh-a2,.wh-a3,.wh-a4,.wh-a5,.wh-a6,.wh-a7,.wh-a8{transform-box:view-box;transform-origin:0px 300px}
    .wh-p{animation-duration:${T}s;animation-iteration-count:infinite;animation-fill-mode:both;animation-timing-function:cubic-bezier(.2,.7,.2,1)}`,
    `.wh-pA{animation-name:whSplitA,whOut}`,
    `.wh-pB{animation-name:whSplitB,whOut}`,
    `.wh-lab{font-size:10px;font-weight:600;letter-spacing:1.7px;text-anchor:middle;fill:var(--ink-mute,#8a857a)}`,
    `.wh-labA{animation:whLabA ${T}s linear infinite both}`,
    `.wh-labB{animation:whLabB ${T}s linear infinite both}`,
    `.wh-rule{stroke:var(--rule,#c9c1ae);stroke-width:1;animation:whRule ${T}s linear infinite both}`,
    `.wh-cnt{font-family:'Newsreader',Georgia,serif;font-size:30px;text-anchor:middle;fill:${INK};font-feature-settings:'tnum' 1}`,
  ];

  css.push(
    keyframes("whSplitA", [
      [0, `transform:translateX(${SPLIT}px)`],
      [SPLIT_START, `transform:translateX(${SPLIT}px)`],
      [SPLIT_END, "transform:translateX(0px)"],
      [T, "transform:translateX(0px)"],
    ])
  );
  css.push(
    keyframes("whSplitB", [
      [0, `transform:translateX(${-SPLIT}px)`],
      [SPLIT_START, `transform:translateX(${-SPLIT}px)`],
      [SPLIT_END, "transform:translateX(0px)"],
      [T, "transform:translateX(0px)"],
    ])
  );
  css.push(
    keyframes("whOut", [
      [0, "opacity:1"],
      [OUT_START, "opacity:1"],
      [OUT_END, "opacity:0"],
      [T, "opacity:0"],
    ])
  );

  // appear: each generation bursts outward from the centre of the column,
  // so the column explodes rather than simply fading in, and the count
  // doubles on every beat.
  for (let r = 0; r <= NBITS; r++) {
    const t0 = APPEAR_START + r * ROUND_STEP;
    css.push(`.wh-a${r}{animation:whAp${r} ${T}s cubic-bezier(.16,.84,.3,1) infinite both}`);
    css.push(
      keyframes(`whAp${r}`, [
        [0, "opacity:0;transform:scaleY(.03)"],
        [t0, "opacity:0;transform:scaleY(.03)"],
        [t0 + 0.14, "opacity:.85;transform:scaleY(.42)"],
        [t0 + BURST_DUR, "opacity:1;transform:scaleY(1)"],
      ])
    );
  }

  // fades: one rule per cut (0..7) plus the never-cut survivor (8)
  for (let k = 0; k <= NBITS; k++) {
    css.push(`.wh-f${k}{animation:whFd${k} ${T}s linear infinite both}`);
    if (k === NBITS) {
      css.push(
        keyframes(`whFd${k}`, [
          [0, `opacity:1;transform:scale(1);fill:${INK}`],
          [LAST_CUT_END, `opacity:1;transform:scale(1);fill:${INK}`],
          [LAST_CUT_END + 0.18, `opacity:1;transform:scale(3.2);fill:${ACCENT}`],
          [LAST_CUT_END + 0.5, `opacity:1;transform:scale(2.2);fill:${ACCENT}`],
          [OUT_START, `opacity:1;transform:scale(2.2);fill:${ACCENT}`],
          [OUT_END, `opacity:0;transform:scale(0.4);fill:${ACCENT}`],
          [T, `opacity:0;transform:scale(0.4);fill:${ACCENT}`],
        ])
      );
    } else {
      const t0 = CUT_START + k * CUT_STEP;
      const t1 = t0 + CUT_DUR;
      css.push(
        keyframes(`whFd${k}`, [
          [0, `opacity:1;transform:scale(1);fill:${INK}`],
          [t0, `opacity:1;transform:scale(1);fill:${INK}`],
          [t1, `opacity:1;transform:scale(.5);fill:var(--rule,#c9c1ae)`],
          [OUT_START, `opacity:1;transform:scale(.5);fill:var(--rule,#c9c1ae)`],
          [OUT_END, `opacity:0;transform:scale(.35);fill:var(--rule,#c9c1ae)`],
          [T, `opacity:0;transform:scale(.35);fill:var(--rule,#c9c1ae)`],
        ])
      );
    }
  }

  // counters: one state per number, identical windows on both panels
  const states = counterStates();
  states.forEach((s, i) => {
    const next = states[i + 1];
    const t0 = s.t;
    const t1 = next ? next.t : null;
    css.push(`.wh-s${i}{animation:whCn${i} ${T}s linear infinite both}`);
    const stops = [[0, "opacity:0"], [Math.max(t0 - 0.02, 0), "opacity:0"], [t0 + 0.07, "opacity:1"]];
    if (t1 !== null) stops.push([t1, "opacity:1"], [t1 + 0.07, "opacity:0"], [T, "opacity:0"]);
    else stops.push([T, "opacity:1"]);
    css.push(keyframes(`whCn${i}`, stops));
  });

  // labels + divider
  css.push(
    keyframes("whLabA", [
      [0, "opacity:0"],
      [LABEL_START, "opacity:0"],
      [LABEL_START + 0.5, "opacity:1"],
      [OUT_START, "opacity:1"],
      [OUT_END, "opacity:0"],
      [T, "opacity:0"],
    ])
  );
  css.push(
    keyframes("whLabB", [
      [0, "opacity:0"],
      [LABEL_START + 0.12, "opacity:0"],
      [LABEL_START + 0.62, "opacity:1"],
      [OUT_START, "opacity:1"],
      [OUT_END, "opacity:0"],
      [T, "opacity:0"],
    ])
  );
  css.push(
    keyframes("whRule", [
      [0, "opacity:0"],
      [LABEL_START, "opacity:0"],
      [LABEL_START + 0.6, "opacity:.35"],
      [OUT_START, "opacity:.35"],
      [OUT_END, "opacity:0"],
      [T, "opacity:0"],
    ])
  );

  // reduced motion: freeze on the post-cut-3 frame
  const cut3 = states.findIndex((s) => s.v === (NODES >> 3));
  css.push(
    `@media (prefers-reduced-motion:reduce){` +
      `.wh-svg *{animation:none!important}` +
      `.wh-p{transform:none!important;opacity:1!important}` +
      `.wh-f0,.wh-f1,.wh-f2{opacity:1!important;transform:scale(.5)!important;fill:var(--rule,#c9c1ae)!important}` +
      `.wh-f8{opacity:1!important;transform:scale(1.2)!important}` +
      `.wh-cnt text{opacity:0!important}` +
      `.wh-cnt .wh-s${cut3}{opacity:1!important}` +
      `.wh-lab{opacity:1!important}` +
      `.wh-rule{opacity:.35!important}` +
      `}` +
      `@media (max-width:720px){.wh-svg circle{r:2.4px}}`
  );

  return css.join("\n");
}

// ------------------------------------------------------------------ dots
function panel(order, cx) {
  const bits = ORDERS[order];
  const groups = new Map();
  for (let i = 0; i < NODES; i++) {
    const r = appearRound(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push([yOf(i), fadeAt(i, bits)]);
  }
  const rows = [...groups]
    .sort((a, b) => a[0] - b[0])
    .map(([r, items]) => {
      const dots = items.map(([y, k]) => `<circle class="wh-f${k}" cx="0" cy="${f2(y)}" r="${R}"/>`).join("");
      // the animated <g> must not carry a transform attribute of its own:
      // a CSS transform on the same element replaces it outright
      return `<g class="wh-a${r}"><g transform="translate(${cx} 0)">${dots}</g></g>`;
    })
    .join("");

  const counters =
    `<g class="wh-cnt" transform="translate(${cx} ${COUNTER_Y})" aria-hidden="true">` +
    counterStates()
      .map((s, i) => `<text class="wh-s${i}" x="0" y="0" data-v="${s.v}">${s.v}</text>`)
      .join("") +
    `</g>`;

  return `<g class="wh-p wh-p${order}">${rows}${counters}</g>`;
}

export function renderSvg() {
  return `<svg class="wh-svg" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="wh-title wh-desc" preserveAspectRatio="xMidYMid meet">
<title id="wh-title">The same 256 outcomes, cut in two different orders</title>
<desc id="wh-desc">Two columns of 256 dots represent the outcomes of eight binary questions. A counter under the column climbs from 1 to 256 as the dots double in, then both columns are halved eight times and both counters step back from 256 to 1 in lockstep. The left column asks the trivial question first, so the surviving dots alternate and become unreadable. The right column asks the load-bearing question first, so the survivors stay a solid block that visibly collapses toward a single point.</desc>
<style>${buildStyles()}</style>
<line class="wh-rule" x1="${CENTER}" y1="${TOP - 8}" x2="${CENTER}" y2="${BOTTOM + 6}"/>
${panel("A", AX)}
${panel("B", BX)}
<text class="wh-lab wh-labA" x="${AX}" y="${TOP - 22}">ORDER A · TRIVIAL FIRST</text>
<text class="wh-lab wh-labB" x="${BX}" y="${TOP - 22}">ORDER B · KILLER FIRST</text>
</svg>`;
}

export function renderFigure() {
  return `<figure class="wh-fig">
<div class="wh-frame">${renderSvg()}</div>
<figcaption>Two runs of the same eight questions, one clock, one set of numbers. On the left the survivors scatter into a comb; on the right they stay a block you can read. Order does not change the arithmetic — it changes which half you are left holding.</figcaption>
</figure>`;
}

// -------------------------------------------------------------------- cli
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

const PAGE_CSS = `
  :root{
    --bg:#f5f1e8;--paper:#fbf8f1;--ink:#1a1815;--ink-soft:#4a463f;--ink-mute:#8a857a;
    --rule:#c9c1ae;--accent:#a8452f;--pruned:oklch(.78 .015 80);
  }
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--ink);font-family:'Inter Tight',system-ui,sans-serif}
  main{max-width:1180px;margin:0 auto;padding:64px 40px 96px}
  h1{font-family:'Newsreader',Georgia,serif;font-weight:400;font-size:clamp(32px,4vw,52px);letter-spacing:-.02em;line-height:1.05;margin:0 0 12px;max-width:24ch}
  .lede{color:var(--ink-soft);max-width:56ch;margin:0 0 40px;line-height:1.55}
  .eyebrow{font-size:11px;font-weight:600;letter-spacing:.18em;text-transform:uppercase;color:var(--ink-mute);margin-bottom:20px}
  .wh-fig{margin:0}
  .wh-frame{border:1px solid #2a2722;background:var(--paper)}
  .wh-fig figcaption{margin-top:14px;font-size:13px;line-height:1.5;color:var(--ink-soft);max-width:72ch}
`;

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Which Half — standalone demo</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,300;0,6..72,400&family=Inter+Tight:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' fill='%23fbf8f1'/%3E%3Ccircle cx='8' cy='4' r='1.4' fill='%231a1815'/%3E%3Ccircle cx='8' cy='8' r='1.4' fill='%23a8452f'/%3E%3Ccircle cx='8' cy='12' r='1.4' fill='%231a1815'/%3E%3C/svg%3E">
<style>${PAGE_CSS}</style>
</head>
<body>
<main>
  <div class="eyebrow">Section V — why order matters</div>
  <h1>Both cut the tree in half. Watch which half survives.</h1>
  <p class="lede">Eight questions, 256 outcomes, two orders. The counters on both sides never disagree — only the pattern of survivors does.</p>
  ${renderFigure()}
</main>
</body>
</html>
`;

writeFileSync(join(ROOT, "which-half.html"), page);
console.log("wrote which-half.html");

// ------------------------------------------------------------------ embed
// Keep index.html's copy in sync between the markers so the figure can be
// regenerated without hand-pasting 40KB of SVG.
const INDEX = join(ROOT, "index.html");
const BEGIN = "<!-- BEGIN which-half — generated by build/which-half.mjs, do not edit by hand -->";
const END = "<!-- END which-half -->";

try {
  const html = readFileSync(INDEX, "utf8");
  const a = html.indexOf(BEGIN);
  const b = html.indexOf(END);
  if (a === -1 || b === -1) {
    console.log("index.html: no markers found, skipped embed");
  } else {
    const block = `${BEGIN}\n    <figure class="wh-fig">\n      <div class="wh-frame">\n${renderSvg()}\n      </div>\n      <figcaption>Two runs of the same eight questions, on one clock. The counters never disagree &mdash; only the pattern of survivors does.</figcaption>\n    </figure>\n    ${END}`;
    writeFileSync(INDEX, html.slice(0, a) + block + html.slice(b + END.length));
    console.log("synced index.html figure block");
  }
} catch {
  console.log("index.html not present, skipped embed");
}
