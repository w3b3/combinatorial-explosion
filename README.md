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
