# combinatorial-explosion

An interactive note on why every extra binary question doubles the space you have to consider — and why the order you ask them in decides whether that space stays readable.

<https://w3b3.github.io/combinatorial-explosion/>

## The "Which Half" figure

Section V carries an animated SVG that runs the same 256 outcomes through two
different question orders. Both counters step 256 → 128 → … → 1 in lockstep;
only the pattern of survivors differs — a scattered comb on the left, a
contiguous block collapsing to a point on the right.

It is generated, not hand-written:

```bash
node build/which-half.mjs       # regenerates the SVG, writes which-half.html,
                                # and re-embeds it into index.html
node build/verify-cdp.mjs       # drives headless Chrome over the DevTools
                                # protocol, screenshots each beat into docs/shots/
```

`which-half.html` is the standalone preview. `build/which-half.mjs` owns the
whole timeline; `index.html` keeps the result between the `BEGIN/END which-half`
markers, so never edit that block by hand.

## The cartoon deck

Live at <https://complexity.w-b.dev/> — ten frames, no scroll, arrow keys.

`deck.html` is a ten-frame cartoon on why complexity compounds — hand-drawn
shapes, CSS-only animation, keyboard navigable (`←` `→` `space`, `Home` `End`,
or `#n` to link straight to a frame).

```bash
node build/deck.mjs           # regenerates deck.html from seeded doodle primitives
node build/capture-deck.mjs   # walks all ten frames in headless Chrome over CDP,
                              # screenshots them into docs/deck/, and checks that
                              # none render empty
```

Every shape comes from a seeded random walk, so the wobble is deterministic:
same seed, same picture, clean diffs. Timeline and cast live in
`build/deck.mjs`; `deck.html` is generated and should not be edited by hand.

Publishing: `scp deck.html xps15:~/projects/complexity-w-b/index.html` and
`scp docs/og.png xps15:~/projects/complexity-w-b/og.png`. The file is bind-mounted
into the `complexity-web` container, so a copy is a deploy.
