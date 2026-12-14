/**
 * A ten-frame cartoon about compounding complexity.
 *
 * Every shape is drawn from a seeded doodle primitive, so the hand-drawn
 * wobble is deterministic: same seed, same picture, clean diffs.
 *
 *   node build/deck.mjs   ->  deck.html
 */

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const W = 1280;
const H = 720;

const C = {
  paper: "#fbf8f1",
  ink: "#1a1815",
  soft: "#4a463f",
  mute: "#8a857a",
  rule: "#c9c1ae",
  red: "#b0472f",
  gold: "#e2b64a",
  cream: "#f1ebdb",
  shade: "#ded5bf",
};

// ---------------------------------------------------------------- rng
let R = mulberry32(1);
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const jit = (a = 1) => (R() * 2 - 1) * a;
const n2 = (v) => Math.round(v * 100) / 100;
const attrs = (o) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== null && v !== false)
    .map(([k, v]) => `${k}="${v}"`)
    .join(" ");

// ------------------------------------------------------------ geometry
function smoothClosed(pts, t = 1) {
  const n = pts.length;
  let d = `M${n2(pts[0][0])} ${n2(pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    d += `C${n2(p1[0] + ((p2[0] - p0[0]) / 6) * t)} ${n2(p1[1] + ((p2[1] - p0[1]) / 6) * t)} ${n2(
      p2[0] - ((p3[0] - p1[0]) / 6) * t
    )} ${n2(p2[1] - ((p3[1] - p1[1]) / 6) * t)} ${n2(p2[0])} ${n2(p2[1])}`;
  }
  return `${d}Z`;
}

function edgePts(x0, y0, x1, y1, step, out) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.max(2, Math.round(len / step));
  for (let i = 0; i < n; i++) out.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
}

function rectPts(x, y, w, h, step = 30) {
  const p = [];
  edgePts(x, y, x + w, y, step, p);
  edgePts(x + w, y, x + w, y + h, step, p);
  edgePts(x + w, y + h, x, y + h, step, p);
  edgePts(x, y + h, x, y, step, p);
  return p;
}

const jitter = (pts, j) => pts.map(([x, y]) => [x + jit(j), y + jit(j)]);

const roughPath = (pts, j = 1.4, t = 1) => smoothClosed(jitter(pts, j), t);

const dRect = (x, y, w, h, j = 1.6) => roughPath(rectPts(x, y, w, h), j);

function dEllipse(cx, cy, rx, ry, j = 1.4, n = 20) {
  const p = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    p.push([cx + Math.cos(a) * rx + jit(j), cy + Math.sin(a) * ry + jit(j)]);
  }
  return smoothClosed(p, 1);
}

function dLine(x1, y1, x2, y2, j = 1.6) {
  const mx = (x1 + x2) / 2 + jit(j * 2);
  const my = (y1 + y2) / 2 + jit(j * 2);
  return `M${n2(x1 + jit(j))} ${n2(y1 + jit(j))}Q${n2(mx)} ${n2(my)} ${n2(x2 + jit(j))} ${n2(y2 + jit(j))}`;
}

function arrowHead(x, y, angle, size = 14) {
  const a1 = angle + Math.PI - 0.42;
  const a2 = angle + Math.PI + 0.42;
  return `M${n2(x + Math.cos(a1) * size)} ${n2(y + Math.sin(a1) * size)}L${n2(x)} ${n2(y)}L${n2(
    x + Math.cos(a2) * size
  )} ${n2(y + Math.sin(a2) * size)}`;
}

// --------------------------------------------------------------- atoms
const s = (o) =>
  `<path ${attrs({
    d: o.d,
    fill: o.fill || "none",
    stroke: o.stroke === null ? null : o.stroke || C.ink,
    "stroke-width": o.sw ?? 3,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "stroke-dasharray": o.dash,
    "pathLength": o.pl,
    opacity: o.op,
    class: o.cls,
    style: o.style,
  })}/>`;

const box = (x, y, w, h, o = {}) => [
  o.shadow === false
    ? ""
    : s({ d: dRect(x + 7, y + 7, w, h, 1.2), fill: o.shadowFill || "rgba(26,24,21,.10)", stroke: null }),
  s({ d: dRect(x, y, w, h), fill: o.fill || C.paper, stroke: o.stroke === null ? null : o.stroke || C.ink, sw: o.sw ?? 3, cls: o.cls, style: o.style }),
].join("");

const dot = (cx, cy, r, o = {}) =>
  s({ d: dEllipse(cx, cy, r, r, 0.5, 10), fill: o.fill || C.ink, stroke: o.stroke ?? null, sw: o.sw ?? 2, cls: o.cls, style: o.style, op: o.op });

const t = (x, y, str, o = {}) => {
  const fam = o.family === "hand" ? "'Patrick Hand', cursive" : "'Baloo 2', system-ui, sans-serif";
  const w = o.weight ?? (o.family === "hand" ? 400 : 700);
  const anchor = o.anchor || "start";
  const ls = o.ls ? `letter-spacing:${o.ls}px;` : "";
  const op = o.op !== undefined ? `opacity:${o.op};` : "";
  const style = o.style ? `${o.style};` : "";
  return `<text ${attrs({
    x: n2(x),
    y: n2(y),
    "font-family": fam,
    "font-size": o.size || 24,
    "font-weight": w,
    "text-anchor": anchor,
    fill: o.fill || C.ink,
    class: o.cls,
    style: `font-size:${o.size || 24}px;${ls}${op}${style}`,
  })}>${esc(str)}</text>`;
};

const esc = (v) =>
  String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// ------------------------------------------------------------- the cast
/**
 * A very small person. x,y is the point between the feet.
 * mood: calm | smile | wow | meh | panic
 * arms: down | up | shrug | pen
 */
function person(x, y, o = {}) {
  const sc = o.s || 1;
  const sw = o.sw ?? 3.4;
  const ink = o.fill || C.ink;
  const P = (px, py) => [x + px * sc, y + py * sc];
  const body = [
    // torso
    s({ d: dLine(...P(0, -62), ...P(0, -20), 1.2), sw, stroke: ink }),
    // legs
    s({ d: dLine(...P(0, -20), ...P(-13, 2), 1), sw, stroke: ink }),
    s({ d: dLine(...P(0, -20), ...P(13, 2), 1), sw, stroke: ink }),
  ];
  const arms = {
    down: [
      s({ d: dLine(...P(0, -54), ...P(-19, -30), 1), sw, stroke: ink }),
      s({ d: dLine(...P(0, -54), ...P(19, -30), 1), sw, stroke: ink }),
    ],
    up: [
      s({ d: dLine(...P(0, -54), ...P(-17, -30), 1), sw, stroke: ink }),
      s({ d: dLine(...P(0, -54), ...P(23, -86), 1), sw, stroke: ink }),
    ],
    shrug: [
      s({ d: dLine(...P(0, -54), ...P(-24, -46), 1), sw, stroke: ink }),
      s({ d: dLine(...P(0, -54), ...P(24, -46), 1), sw, stroke: ink }),
    ],
    pen: [
      s({ d: dLine(...P(0, -54), ...P(-18, -34), 1), sw, stroke: ink }),
      s({ d: dLine(...P(0, -54), ...P(26, -62), 1), sw, stroke: ink }),
      s({ d: dLine(...P(26, -62), ...P(36, -74), 1), sw: 2.6, stroke: ink }),
    ],
  };
  const mouths = {
    calm: s({ d: `M${n2(x - 5 * sc)} ${n2(y - 74 * sc)}q${n2(5 * sc)} ${n2(4 * sc)} ${n2(10 * sc)} 0`, sw: 2.4, stroke: ink }),
    smile: s({ d: `M${n2(x - 7 * sc)} ${n2(y - 75 * sc)}q${n2(7 * sc)} ${n2(8 * sc)} ${n2(14 * sc)} 0`, sw: 2.6, stroke: ink }),
    meh: s({ d: dLine(x - 6 * sc, y - 72 * sc, x + 6 * sc, y - 72 * sc, 0.6), sw: 2.4, stroke: ink }),
    wow: s({ d: dEllipse(x, y - 72 * sc, 4.4 * sc, 5.4 * sc, 0.4, 8), fill: ink, stroke: null }),
    panic: s({ d: dEllipse(x, y - 72 * sc, 4 * sc, 5 * sc, 0.4, 8), fill: ink, stroke: null }),
  };
  const sweat =
    o.mood === "panic"
      ? dot(...P(17, -88), 3.2 * sc, { fill: C.red, stroke: null })
      : "";
  const eyes = [
    dot(...P(-6.5, -83), 2.3 * sc, { fill: ink, stroke: null }),
    dot(...P(6.5, -83), 2.3 * sc, { fill: ink, stroke: null }),
  ].join("");
  return (
    `<g class="${o.cls || ""}" style="${o.style || ""}">` +
    body.join("") +
    `<path ${attrs({ d: dEllipse(x, y - 84 * sc, 15 * sc, 15.5 * sc, 1, 14), fill: o.headFill || C.paper, stroke: ink, "stroke-width": sw })}/>` +
    arms[o.arms || "down"].join("") +
    eyes +
    mouths[o.mood || "calm"] +
    sweat +
    `</g>`
  );
}

// star burst for "bang" moments
function star(x, y, r1 = 26, r2 = 12, n = 8, o = {}) {
  const p = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r2 : r1;
    p.push([x + Math.cos(a) * rr + jit(1), y + Math.sin(a) * rr + jit(1)]);
  }
  return s({ d: smoothClosed(p, 0.6), fill: o.fill || C.gold, stroke: C.ink, sw: 2.6, cls: o.cls, style: o.style });
}

const sticky = (x, y, w, h, rot, label) =>
  `<g transform="rotate(${rot} ${x + w / 2} ${y + h / 2})">` +
  box(x, y, w, h, { fill: C.cream, shadowFill: "rgba(26,24,21,.08)" }) +
  `<path ${attrs({ d: dRect(x + w / 2 - 30, y - 9, 60, 20, 1), fill: "rgba(220,210,185,.85)", stroke: "none" })}/>` +
  label +
  `</g>`;

// ---------------------------------------------------------------- panel
const panel = () =>
  `<rect x="28" y="22" width="1224" height="676" rx="22" fill="${C.paper}"/>` +
  `<rect x="28" y="22" width="1224" height="676" rx="22" fill="url(#csGrid)"/>` +
  s({ d: dRect(28, 22, 1224, 676, 2), stroke: C.ink, sw: 3 });

const eyebrow = (x, y, str) => t(x, y, str.toUpperCase(), { size: 15, ls: 3.6, fill: C.mute, weight: 700 });
const foot = (x, y, str) => t(x, y, str, { size: 22, fill: C.mute, family: "hand" });

// =========================================================== slides
let SEQ = 0;
const A = (m) => `<g class="cs-in" style="--i:${SEQ++}">${m}</g>`;
const bob = (m, k = 0) => `<g class="cs-bob" style="--i:${k}">${m}</g>`;

function slide1() {
  R = mulberry32(101);
  SEQ = 0;
  let g = panel();
  g += A(eyebrow(96, 112, "a cartoon in ten frames"));
  g += A(t(92, 232, "How complexity", { size: 84 }) + t(92, 326, "compounds.", { size: 84 }));
  g += A(
    t(96, 400, "Eight yes/no questions give you 256 outcomes.", { size: 30, family: "hand", fill: C.soft }) +
      t(96, 442, "And we still draw the whole thing as a 2×2.", { size: 30, family: "hand", fill: C.soft })
  );

  let stack = "";
  for (let i = 0; i < 9; i++) {
    const y = 550 - i * 38;
    const dx = i % 2 ? 5 : -4;
    stack += `<g transform="rotate(${i % 2 ? 1.1 : -1.1} 1055 ${y + 16})">${box(946 + dx, y, 218, 32, {
      fill: i > 5 ? C.cream : C.paper,
    })}</g>`;
  }
  g += A(stack);
  g += bob(A(`<g transform="rotate(-6 1055 210)">${t(1055, 236, "?", { size: 76, fill: C.red, anchor: "middle" })}</g>`), 1);
  g += A(bob(person(848, 656, { s: 1.05, mood: "wow", arms: "up" }), 2));
  g += A(t(1010, 668, "one more question, every time", { size: 22, family: "hand", fill: C.mute, anchor: "middle" }));
  g += A(t(96, 632, "press", { size: 26, family: "hand", fill: C.mute }));
  g += A(s({ d: dLine(180, 624, 240, 624, 1), sw: 2.4, stroke: C.mute }) + s({ d: arrowHead(246, 624, 0, 9), sw: 2.4, stroke: C.mute }));
  return g;
}

function slide2() {
  R = mulberry32(202);
  SEQ = 0;
  let g = panel();
  g += A(eyebrow(96, 112, "frame one"));
  g += A(t(92, 196, "One question.", { size: 62 }));
  g += A(t(96, 250, "Two ways the world can be. Easy.", { size: 28, family: "hand", fill: C.soft }));

  g += A(box(150, 330, 300, 210, { fill: C.cream }) + t(300, 466, "?", { size: 112, anchor: "middle" }));
  g += A(t(300, 588, "Is this worth doing?", { size: 26, family: "hand", fill: C.soft, anchor: "middle" }));

  g += A(
    s({ d: dLine(470, 424, 640, 424, 1.4), sw: 3.4 }) +
      s({ d: dLine(640, 424, 730, 352, 1.4), sw: 3.4 }) +
      s({ d: dLine(640, 424, 730, 496, 1.4), sw: 3.4 }) +
      s({ d: arrowHead(737, 348, Math.atan2(-72, 90), 12), sw: 3.4 }) +
      s({ d: arrowHead(737, 500, Math.atan2(72, 90), 12), sw: 3.4 })
  );

  g += A(box(756, 302, 210, 100, { fill: C.gold }) + t(861, 366, "YES", { size: 38, anchor: "middle" }));
  g += A(box(756, 452, 210, 100, { fill: C.shade }) + t(861, 516, "NO", { size: 38, anchor: "middle" }));

  g += A(t(1076, 456, "2", { size: 190, anchor: "middle", fill: C.red }));
  g += A(t(1076, 506, "outcomes", { size: 26, family: "hand", fill: C.soft, anchor: "middle" }));
  g += A(foot(96, 664, "nothing to see here. keep going."));
  return g;
}

function slide3() {
  R = mulberry32(303);
  SEQ = 0;
  let g = panel();
  g += A(eyebrow(96, 112, "frame two"));
  g += A(t(92, 196, "Two questions. Four boxes.", { size: 62 }));
  g += A(t(96, 250, "This is the one everybody can actually hold.", { size: 28, family: "hand", fill: C.soft }));
  g += A(t(432, 316, "importance →", { size: 20, family: "hand", fill: C.mute, anchor: "middle" }));
  g += A(t(212, 632, "4 boxes. small enough to argue in.", { size: 22, family: "hand", fill: C.mute }));

  const cells = [
    [212, 344, -1.3, "cheap", "unimportant"],
    [452, 340, 1.1, "expensive", "unimportant"],
    [210, 480, 1.0, "cheap", "important"],
    [450, 484, -1.4, "expensive", "important"],
  ];
  for (const [x, y, rot, a, b] of cells) {
    g += A(
      sticky(
        x,
        y,
        220,
        116,
        rot,
        t(x + 110, y + 50, a, { size: 24, family: "hand", anchor: "middle", fill: C.soft }) +
          t(x + 110, y + 84, b, { size: 24, family: "hand", anchor: "middle", fill: C.soft })
      )
    );
  }
  g += A(`<g transform="rotate(-90 186 468)">${t(186, 468, "cost →", { size: 20, family: "hand", fill: C.mute, anchor: "middle" })}</g>`);

  g += A(t(1010, 470, "4", { size: 186, anchor: "middle", fill: C.red }));
  g += A(t(1010, 522, "boxes", { size: 26, family: "hand", fill: C.soft, anchor: "middle" }));
  g += A(t(1010, 576, "a team can hold four.", { size: 23, family: "hand", fill: C.mute, anchor: "middle" }));
  g += A(foot(700, 664, "this is why the 2×2 is so seductive."));
  return g;
}

function cube(x, y, w, h, dx, dy, o = {}) {
  const fr = [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
  const bk = fr.map(([px, py]) => [px + dx, py + dy]);
  let g = "";
  const sw = o.sw ?? 3;
  const stroke = o.stroke || C.ink;
  for (let i = 0; i < 4; i++) {
    g += s({ d: dLine(...bk[i], ...bk[(i + 1) % 4], 1.2), sw, stroke, dash: o.dash });
    g += s({ d: dLine(...fr[i], ...bk[i], 1.2), sw, stroke, dash: o.dash });
  }
  g += s({ d: dRect(x, y, w, h, 1.4), fill: o.fill || "none", sw, stroke });
  if (o.corners)
    for (const [px, py] of [...fr, ...bk])
      g += dot(px, py, 6.5, { fill: o.cornerFill || C.red, stroke: C.ink, sw: 2.2 });
  return g;
}

function slide4() {
  R = mulberry32(404);
  SEQ = 0;
  let g = panel();
  g += A(eyebrow(96, 112, "frame three"));
  g += A(t(92, 196, "Three questions. Eight corners.", { size: 62 }));
  g += A(t(96, 250, "A 2×2 cannot hold a third axis. So we draw a cube instead.", { size: 28, family: "hand", fill: C.soft }));

  g += A(cube(360, 356, 240, 172, 120, -86, { corners: true, fill: "rgba(226,182,74,.20)" }));
  g += A(
    s({ d: dLine(610, 350, 700, 282, 1.2), sw: 3.2, stroke: C.red }) +
      s({ d: arrowHead(706, 277, Math.atan2(-68, 90), 11), sw: 3.2, stroke: C.red }) +
      `<g transform="rotate(-37 655 316)">${t(655, 320, "3rd", { size: 20, family: "hand", fill: C.red, anchor: "middle" })}</g>`
  );
  g += A(t(500, 618, "one corner = one possible world", { size: 23, family: "hand", fill: C.mute, anchor: "middle" }));

  g += A(t(1032, 470, "8", { size: 186, anchor: "middle", fill: C.red }));
  g += A(t(1032, 522, "corners", { size: 26, family: "hand", fill: C.soft, anchor: "middle" }));
  g += A(t(1032, 576, "already awkward on a slide.", { size: 23, family: "hand", fill: C.mute, anchor: "middle" }));
  g += A(foot(96, 664, "you can still draw this one. barely."));
  return g;
}

function slide5() {
  R = mulberry32(505);
  SEQ = 0;
  let g = panel();
  g += A(eyebrow(96, 112, "frame four"));
  g += A(t(92, 196, "Four questions. The drawing breaks.", { size: 62 }));
  g += A(t(96, 250, "Sixteen worlds, and no 4-D napkin to put them on.", { size: 28, family: "hand", fill: C.soft }));

  g += A(cube(280, 384, 200, 150, 92, -70, { corners: true, fill: "rgba(226,182,74,.14)" }));
  let ghosts = "";
  for (let i = 0; i < 3; i++)
    ghosts += s({ d: dRect(280 + i * 22, 384 + i * 16, 200, 150, 2), stroke: C.mute, sw: 1.4, dash: "7 10" });
  g += A(ghosts);

  g += A(
    s({ d: dLine(586, 356, 654, 324, 1.2), sw: 3 }) +
      s({ d: arrowHead(660, 321, Math.atan2(-32, 68), 11), sw: 3 }) +
      t(622, 306, "4th?", { size: 20, family: "hand", fill: C.red, anchor: "middle" })
  );

  const tx = 828;
  const ty = 442;
  let tp = `M${tx} ${ty}`;
  for (let i = 0; i < 92; i++) {
    const a = i * 0.61 + jit(0.12);
    const rr = 18 + i * 1.45 * (0.82 + R() * 0.4);
    tp += `L${n2(tx + Math.cos(a) * rr * 1.2 + jit(5))} ${n2(ty + Math.sin(a) * rr * 0.78 + jit(5))}`;
  }
  g += A(s({ d: tp, sw: 2.6, stroke: C.red, op: 0.95 }));

  g += A(t(828, 616, "16", { size: 44, fill: C.red, anchor: "middle" }));
  g += A(t(828, 648, "worlds, none of them pictured", { size: 21, family: "hand", fill: C.mute, anchor: "middle" }));

  g += A(bob(person(1074, 664, { s: 1.3, mood: "panic", arms: "pen" }), 3));
  g += A(foot(96, 664, "at four axes the picture stops being a picture."));
  return g;
}

function slide6() {
  R = mulberry32(606);
  SEQ = 0;
  let g = panel();
  g += A(eyebrow(96, 112, "frame five"));
  g += A(t(92, 194, "It does not add.", { size: 54 }) + t(92, 252, "It doubles.", { size: 54 }));
  g += A(
    t(96, 322, "Each new question repeats everything", { size: 28, family: "hand", fill: C.soft }) +
      t(96, 358, "you already had.", { size: 28, family: "hand", fill: C.soft })
  );
  g += A(t(96, 424, "×2", { size: 64, fill: C.red }) + t(96, 462, "every single time", { size: 24, family: "hand", fill: C.mute }));

  const base = 640;
  const x0 = 640;
  const bw = 64;
  const cum = [18, 40, 70, 108, 156, 212, 278, 356];
  const labels = [2, 4, 8, 16, 32, 64, 128, 256];
  for (let i = 0; i < 8; i++) {
    const top = base - cum[i];
    g += A(
      s({ d: dRect(x0 + i * bw, top, bw, base - top, 0.65), fill: i > 4 ? "rgba(176,71,47,.13)" : C.cream }) +
        t(x0 + i * bw + bw / 2, top - 14, labels[i], {
          size: i > 5 ? 24 : 21,
          anchor: "middle",
          fill: i > 5 ? C.red : C.soft,
        })
    );
  }
  g += A(
    s({ d: dLine(640, base + 14, 1152, base + 14, 1.2), sw: 2.4, stroke: C.mute }) +
      t(640, base + 44, "1 question", { size: 20, family: "hand", fill: C.mute }) +
      t(1152, base + 44, "8 questions", { size: 20, family: "hand", fill: C.mute, anchor: "end" })
  );
  g += A(t(96, 672, "not to scale. the last step really is 256.", { size: 21, family: "hand", fill: C.mute }));
  g += A(bob(person(178, 640, { s: 1.05, mood: "wow", arms: "up" }), 3));
  return g;
}

function slide7() {
  R = mulberry32(707);
  SEQ = 0;
  let g = panel();
  g += A(eyebrow(96, 112, "frame six"));
  g += A(t(92, 196, "“Just one more axis.”", { size: 62 }));
  g += A(t(96, 250, "The three most expensive words in any planning meeting.", { size: 28, family: "hand", fill: C.soft }));

  for (let i = 0; i < 8; i++) g += A(box(196, 598 - i * 34, 150, 30, { fill: i > 5 ? C.cream : C.paper }));
  g += A(
    `<g transform="rotate(-9 287 337)">${box(212, 322, 150, 30, {
      fill: C.red,
      shadowFill: "rgba(26,24,21,.14)",
    })}</g>`
  );
  g += A(t(268, 648, "8 questions", { size: 23, family: "hand", fill: C.mute, anchor: "middle" }) + t(268, 680, "256", { size: 30, anchor: "middle" }));

  const cx = 890;
  const cy = 452;
  let burst = "";
  for (let i = 0; i < 110; i++) {
    const a = R() * Math.PI * 2;
    const r = 46 + Math.pow(R(), 0.55) * 196;
    burst += dot(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.74, 1.5 + R() * 3.2, {
      fill: R() > 0.86 ? C.red : C.ink,
      op: n2(0.22 + R() * 0.7),
      stroke: null,
    });
  }
  for (let i = 0; i < 6; i++) {
    const px = cx - 150 + R() * 300;
    const py = cy - 140 + R() * 220;
    burst += `<g transform="rotate(${n2(R() * 90 - 45)} ${px} ${py})">${box(px, py, 42, 54, {
      fill: C.paper,
      shadow: false,
      sw: 2.2,
    })}</g>`;
  }
  g += A(burst);
  g += A(t(890, 646, "12 questions", { size: 23, family: "hand", fill: C.mute, anchor: "middle" }) + t(890, 678, "4,096", { size: 34, fill: C.red, anchor: "middle" }));
  return g;
}

function slide8() {
  R = mulberry32(808);
  SEQ = 0;
  let g = panel();
  g += A(eyebrow(96, 112, "frame seven"));
  g += A(t(92, 194, "Both cut half. Only one reads.", { size: 56 }));
  g += A(t(96, 248, "Same eight questions. Same numbers. Order does the work.", { size: 28, family: "hand", fill: C.soft }));

  g += A(
    s({ d: dRect(96, 300, 512, 344, 1.6), fill: "rgba(226,182,74,.10)", sw: 2.6 }) +
      s({ d: dRect(672, 300, 512, 344, 1.6), fill: "rgba(176,71,47,.07)", sw: 2.6 })
  );
  g += A(
    t(352, 336, "BIG QUESTION FIRST", { size: 20, ls: 2, fill: C.mute, anchor: "middle" }) +
      t(928, 336, "BIG QUESTION LAST", { size: 20, ls: 2, fill: C.mute, anchor: "middle" })
  );

  let piles = "";
  for (let i = 0; i < 4; i++) {
    const px = 152 + (i % 2) * 108;
    const py = 384 + Math.floor(i / 2) * 84;
    piles += box(px, py, 92, 66, { fill: i < 2 ? C.cream : C.paper, shadowFill: "rgba(26,24,21,.08)", sw: 2.6 });
  }
  g += A(piles);
  g += A(bob(person(506, 616, { s: 1.0, mood: "smile", arms: "shrug" }), 2));

  // buried: the person goes down first, the papers land on top of them
  g += A(person(930, 636, { s: 1.12, mood: "meh", arms: "up" }));
  let heap = "";
  for (let i = 0; i < 15; i++) {
    const px = 706 + R() * 410;
    const py = 456 + R() * 112;
    heap += `<g transform="rotate(${n2(R() * 90 - 45)} ${px} ${py})">${box(px, py, 46, 58, {
      fill: C.paper,
      shadow: false,
      sw: 2.2,
    })}</g>`;
  }
  g += A(heap);

  g += A(foot(96, 680, "order is not cosmetic. it decides whether the survivors are contiguous."));
  return g;
}

function slide9() {
  R = mulberry32(909);
  SEQ = 0;
  let g = panel();
  g += A(eyebrow(96, 112, "frame eight"));
  g += A(t(92, 194, "Three, in order, beats eight in a pile.", { size: 56 }));
  g += A(t(96, 248, "A short ladder you can climb beats a long one you cannot.", { size: 28, family: "hand", fill: C.soft }));

  const bx = 250;
  const by = 596;
  g += A(
    s({ d: dLine(bx, by, bx + 72, by - 190, 1.1), sw: 4 }) +
      s({ d: dLine(bx + 58, by, bx + 130, by - 190, 1.1), sw: 4 }) +
      [0, 1, 2]
        .map((i) => {
          const yy = by - 42 - i * 56;
          return s({ d: dLine(bx + 15 + i * 14, yy, bx + 73 + i * 14, yy, 1), sw: 3.4 });
        })
        .join("")
  );
  g += A(bob(person(bx + 112, by - 128, { s: 0.82, mood: "smile", arms: "up" }), 2));
  g += A(t(320, 632, "3 questions", { size: 24, family: "hand", fill: C.soft, anchor: "middle" }));
  g += A(t(320, 658, "you know where you stand", { size: 21, family: "hand", fill: C.mute, anchor: "middle" }));

  const scx = 892;
  const scy = 424;
  let sp = "M";
  for (let i = 0; i < 190; i++) {
    const a = (i / 190) * Math.PI * 2 * 2.15 + 2.2;
    const rr = 22 + (i / 190) * 150;
    sp += `${i ? "L" : ""}${n2(scx + Math.cos(a) * rr)} ${n2(scy + Math.sin(a) * rr * 0.78)}`;
  }
  g += A(s({ d: sp, sw: 2.8, stroke: C.red }));
  g += A(dot(scx, scy, 12, { fill: C.ink, stroke: null }));
  g += A(person(690, 604, { s: 0.82, mood: "panic", arms: "up" }));
  g += A(t(892, 632, "8 questions", { size: 24, family: "hand", fill: C.soft, anchor: "middle" }));
  g += A(t(892, 658, "you are somewhere in the middle of it", { size: 21, family: "hand", fill: C.mute, anchor: "middle" }));

  g += A(foot(96, 690, "prune before you grow. the ladder wins on length and on nerves."));
  return g;
}

function scissors(px, py, ang, o = {}) {
  const bLen = o.bLen ?? 62;
  const hLen = o.hLen ?? 44;
  const bo = o.bo ?? 0.14;
  const ho = o.ho ?? 0.52;
  const P = (a, len) => [px + Math.cos(a) * len, py + Math.sin(a) * len];
  const a1 = ang - bo;
  const a2 = ang + bo;
  const b1 = P(a1, bLen);
  const b2 = P(a2, bLen);
  const h1 = P(Math.PI + ang - ho, hLen);
  const h2 = P(Math.PI + ang + ho, hLen);
  // each blade runs through the pivot into the opposite handle: that crossing
  // is the whole reason a pair of scissors reads as a pair of scissors
  return (
    s({ d: dLine(...b1, ...h2, 0.9), sw: 4.6 }) +
    s({ d: dLine(...b2, ...h1, 0.9), sw: 4.6 }) +
    s({ d: dEllipse(h1[0], h1[1], 11, 11, 0.7, 10), sw: 3.2 }) +
    s({ d: dEllipse(h2[0], h2[1], 11, 11, 0.7, 10), sw: 3.2 }) +
    dot(px, py, 3.4, { stroke: null })
  );
}

function slide10() {
  R = mulberry32(1010);
  SEQ = 0;
  let g = panel();
  g += A(eyebrow(96, 112, "frame nine"));
  g += A(t(92, 196, "Prune before you grow.", { size: 66 }));
  g += A(t(96, 250, "Cut the question, not the options.", { size: 28, family: "hand", fill: C.soft }));

  g += A(s({ d: dLine(300, 664, 300, 512, 1.4), sw: 10 }) + s({ d: dLine(300, 566, 232, 500, 1.2), sw: 6 }));
  g += A(s({ d: dLine(300, 530, 378, 468, 1.2), sw: 6 }));
  g += A(
    s({ d: dEllipse(232, 470, 46, 40, 2, 14), fill: "rgba(226,182,74,.34)" }) +
      s({ d: dEllipse(378, 438, 50, 44, 2, 14), fill: "rgba(226,182,74,.34)" }) +
      s({ d: dEllipse(300, 404, 56, 48, 2, 16), fill: "rgba(226,182,74,.34)" })
  );

  // the branch that is going
  g += A(s({ d: dLine(378, 468, 492, 410, 1.2), sw: 5 }));
  g += A(s({ d: dLine(430, 452, 420, 480, 0.6), sw: 2.6, stroke: C.red }) + s({ d: dLine(442, 458, 432, 486, 0.6), sw: 2.6, stroke: C.red }));
  g += A(bob(scissors(474, 430, -0.42, { bLen: 72, hLen: 60 }), 3));

  const rules = ["Doubling, not adding.", "Order is leverage.", "Few questions, well ordered."];
  rules.forEach((r, i) => {
    const y = 348 + i * 104;
    g += A(box(720, y, 452, 84, { fill: C.cream }) + t(748, y + 42, String(i + 1), { size: 30, fill: C.red }) + t(790, y + 54, r, { size: 26, family: "hand" }));
  });
  g += A(t(96, 676, "— fin —", { size: 24, family: "hand", fill: C.mute }));
  return g;
}

// ---------------------------------------------------------------- shell
const SLIDES = [slide1, slide2, slide3, slide4, slide5, slide6, slide7, slide8, slide9, slide10];

const TITLES = [
  "How complexity compounds, a stack of one more question",
  "One question, two outcomes",
  "Two questions, four boxes",
  "Three questions, eight corners",
  "Four questions, and the drawing breaks",
  "It does not add, it doubles",
  "Just one more axis",
  "Both cuts remove half, only one half reads",
  "Three in order beats eight in a pile",
  "Prune before you grow",
];

const slideMarkup = SLIDES.map(
  (fn, i) =>
    `<section class="slide" data-n="${i + 1}" aria-label="${esc(TITLES[i])}" ${i ? 'aria-hidden="true"' : ""}>
  <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(TITLES[i])}">
    <title>${esc(TITLES[i])}</title>
    ${fn()}
  </svg>
</section>`
).join("\n");

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>How complexity compounds — a cartoon in ten frames</title>
<meta name="description" content="Ten hand-drawn frames on why every extra yes/no question doubles the world you have to consider, and why the order you ask them in decides whether that world stays readable."/>
<link rel="canonical" href="https://complexity.w-b.dev/"/>
<meta name="theme-color" content="#f2ece0"/>
<meta property="og:type" content="article"/>
<meta property="og:site_name" content="w-b.dev"/>
<meta property="og:title" content="How complexity compounds"/>
<meta property="og:description" content="Ten hand-drawn frames on why every extra yes/no question doubles the world you have to consider."/>
<meta property="og:url" content="https://complexity.w-b.dev/"/>
<meta property="og:image" content="https://complexity.w-b.dev/og.png"/>
<meta property="og:image:width" content="1200"/>
<meta property="og:image:height" content="630"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="twitter:title" content="How complexity compounds"/>
<meta name="twitter:description" content="Ten hand-drawn frames on why every extra yes/no question doubles the world you have to consider."/>
<meta name="twitter:image" content="https://complexity.w-b.dev/og.png"/>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Baloo+2:wght@600;700;800&family=Patrick+Hand&display=swap" rel="stylesheet">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' rx='3' fill='%23fbf8f1'/%3E%3Ccircle cx='8' cy='5' r='1.6' fill='%231a1815'/%3E%3Ccircle cx='8' cy='11' r='1.6' fill='%23b0472f'/%3E%3C/svg%3E">
<style>
  :root{
    --paper:#fbf8f1; --ink:#1a1815; --soft:#4a463f; --mute:#8a857a;
    --rule:#c9c1ae; --red:#b0472f; --bg:#f2ece0; --gold:#e2b64a;
  }
  *{box-sizing:border-box}
  html,body{height:100%}
  body{
    margin:0; background:var(--bg); color:var(--ink);
    font-family:'Baloo 2',system-ui,sans-serif;
    overflow:hidden; -webkit-font-smoothing:antialiased;
  }
  .deck{position:fixed; inset:0; display:grid; grid-template-rows:auto 1fr auto}

  /* ---------- hud ---------- */
  .hud{
    display:flex; justify-content:space-between; align-items:center;
    padding:20px 34px 0; font-size:13px; letter-spacing:.14em; text-transform:uppercase;
    color:var(--mute); font-weight:700;
  }
  .hud .counter{font-variant-numeric:tabular-nums; letter-spacing:.1em}
  .hud .counter b{color:var(--ink)}

  /* ---------- stage ---------- */
  .stage{position:relative; margin:10px 34px; min-height:0}
  .slide{
    position:absolute; inset:0; display:grid; place-items:center;
    opacity:0; visibility:hidden; transition:opacity .28s ease, visibility .28s;
  }
  .slide.is-active{opacity:1; visibility:visible}
  .slide svg{width:100%; height:100%; display:block; overflow:visible}
  .slide svg .cs-in,.slide svg .cs-in-soft,.slide svg .cs-bob,.slide svg .cs-jit{transform-box:fill-box; transform-origin:center}
  .slide:not(.is-active) *{animation-play-state:paused}

  /* ---------- entrance ---------- */
  @keyframes csPop{
    from{opacity:0; transform:scale(.72) rotate(-4deg)}
    60%{opacity:1}
    to{opacity:1; transform:none}
  }
  @keyframes csUp{
    from{opacity:0; transform:translateY(16px)}
    to{opacity:1; transform:none}
  }
  @keyframes csDraw{
    from{stroke-dashoffset:1}
    to{stroke-dashoffset:0}
  }
  @keyframes csBob{
    0%,100%{transform:translateY(0) rotate(0deg)}
    50%{transform:translateY(-7px) rotate(1.5deg)}
  }
  @keyframes csJitter{
    0%,100%{transform:rotate(-1.2deg)}
    50%{transform:rotate(1.2deg)}
  }
  .cs-in{opacity:0}
  .is-active .cs-in{animation:csPop .6s cubic-bezier(.2,1.5,.45,1) both; animation-delay:calc(var(--i,0) * 85ms)}
  .cs-in-soft{opacity:0}
  .is-active .cs-in-soft{animation:csUp .55s cubic-bezier(.2,.9,.3,1) both; animation-delay:calc(var(--i,0) * 85ms)}
  .cs-bob{animation:csBob 5s ease-in-out infinite; animation-delay:calc(var(--i,0) * -1.3s)}
  .cs-jit{animation:csJitter 4.5s ease-in-out infinite; animation-delay:calc(var(--i,0) * -0.9s)}

  /* ---------- nav ---------- */
  .nav{display:flex; align-items:center; justify-content:center; gap:18px; padding:0 34px 22px}
  .nav button{
    appearance:none; border:2px solid var(--ink); background:var(--paper); color:var(--ink);
    width:44px; height:40px; border-radius:10px; cursor:pointer;
    font-family:'Baloo 2'; font-size:20px; line-height:1;
    box-shadow:3px 3px 0 rgba(26,24,21,.85);
    transition:transform .12s, box-shadow .12s, background .12s;
  }
  .nav button:hover:not(:disabled){background:var(--gold)}
  .nav button:active:not(:disabled){transform:translate(2px,2px); box-shadow:1px 1px 0 rgba(26,24,21,.85)}
  .nav button:disabled{opacity:.3; cursor:default; box-shadow:none}
  .dots{display:flex; gap:9px}
  .dots button{
    width:11px; height:11px; border-radius:50%; padding:0; box-shadow:none;
    border:2px solid var(--ink); background:transparent; cursor:pointer;
  }
  .dots button[aria-current="true"]{background:var(--red); border-color:var(--red)}
  .hint{
    position:fixed; left:50%; bottom:6px; transform:translateX(-50%);
    font-family:'Patrick Hand'; font-size:14px; color:var(--mute); opacity:.85;
  }

  @media (prefers-reduced-motion: reduce){
    .cs-in,.cs-in-soft{opacity:1}
    .is-active .cs-in,.is-active .cs-in-soft,.cs-bob,.cs-jit{animation:none !important}
  }
  @media (max-width:720px){
    /* portrait phones: a 16:9 frame in a tall viewport, so centre the whole
       deck instead of pinning the arrows to the bottom of the screen */
    .deck{grid-template-rows:auto auto auto; place-content:center; gap:12px}
    .hud{padding:0 16px; font-size:11px}
    .stage{margin:0 12px; aspect-ratio:16/9; min-height:0}
    .nav{padding:0 12px}
    .hint{display:none}
  .hint a{color:var(--mute)}
  }
</style>
</head>
<body>
<svg width="0" height="0" aria-hidden="true" style="position:absolute">
  <defs>
    <pattern id="csGrid" width="26" height="26" patternUnits="userSpaceOnUse">
      <circle cx="3.5" cy="3.5" r="1.15" fill="#1a1815" opacity=".085"/>
    </pattern>
  </defs>
</svg>

<div class="deck">
  <div class="hud">
    <div>complexity compounds</div>
    <div class="counter"><b id="cur">01</b> / ${SLIDES.length}</div>
  </div>
  <div class="stage" id="stage">
${slideMarkup}
  </div>
  <div class="nav">
    <button id="prev" aria-label="Previous frame">←</button>
    <div class="dots" id="dots" role="tablist" aria-label="Frames"></div>
    <button id="next" aria-label="Next frame">→</button>
  </div>
</div>
<div class="hint">← → to move · <a href="https://w3b3.github.io/combinatorial-explosion/">the long version, with the maths</a></div>

<script>
(() => {
  const slides = [...document.querySelectorAll('.slide')];
  const dots = document.getElementById('dots');
  const cur = document.getElementById('cur');
  const prev = document.getElementById('prev');
  const next = document.getElementById('next');
  const pad = (n) => String(n).padStart(2, '0');

  slides.forEach((_, i) => {
    const b = document.createElement('button');
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-label', 'Frame ' + (i + 1));
    b.addEventListener('click', () => go(i, true));
    dots.appendChild(b);
  });

  let i = -1;

  function render(push) {
    slides.forEach((s, k) => {
      const on = k === i;
      s.classList.toggle('is-active', on);
      s.setAttribute('aria-hidden', String(!on));
    });
    [...dots.children].forEach((d, k) => d.setAttribute('aria-current', String(k === i)));
    cur.textContent = pad(i + 1);
    prev.disabled = i === 0;
    next.disabled = i === slides.length - 1;
    if (push) history.replaceState(null, '', '#' + (i + 1));
  }

  function go(n, push) {
    n = Math.max(0, Math.min(slides.length - 1, n));
    const wasActive = slides[n].classList.contains('is-active');
    i = n;
    // restart the frame's entrance even when we land on it again
    if (wasActive) { slides[n].classList.remove('is-active'); void slides[n].offsetWidth; }
    render(push !== false);
  }

  prev.addEventListener('click', () => go(i - 1));
  next.addEventListener('click', () => go(i + 1));

  addEventListener('keydown', (e) => {
    if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); go(i + 1); }
    else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); go(i - 1); }
    else if (e.key === 'Home') { e.preventDefault(); go(0); }
    else if (e.key === 'End') { e.preventDefault(); go(slides.length - 1); }
  });

  let sx = 0, sy = 0;
  addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy)) go(i + (dx < 0 ? 1 : -1));
  }, { passive: true });

  const fromHash = parseInt(location.hash.slice(1), 10);
  go(Number.isFinite(fromHash) ? fromHash - 1 : 0, false);
  addEventListener('hashchange', () => {
    const n = parseInt(location.hash.slice(1), 10);
    if (Number.isFinite(n) && n - 1 !== i) go(n - 1, false);
  });
})();
</script>
</body>
</html>
`;

const HERE = dirname(fileURLToPath(import.meta.url));
writeFileSync(join(HERE, "..", "deck.html"), html);
console.log(`wrote deck.html — ${SLIDES.length} frames, ${(html.length / 1024).toFixed(1)} KB`);
