# Flowers 🌸

Built by [Sawant](https://github.com/ScRocXx)

---

## The Story

One day I just felt like watching flowers bloom—and got a random idea: *instead of looking at pictures or importing ready-made 3D models, why not grow them out of pure code?*

At first I thought about trying it with Python, So I picked **my favorite flower**—Lily and it turned out great but then I realized that I can't put this marvelous thing on the browser for others to witness it. Since putting it straight in the browser meant anyone could open a link, drag around the 3D scene, and watch the whole thing build itself live so I just couldn't agree more with the idea of using vanilla JS for it and build it again and the hell it turned out even better than previous. So this time, I picked **5 of my favorite flowers**—Stargazer Lily, Sacred Lotus, Garden Rose, Sunflower, and Cherry Blossom (Sakura)—and turned each one into a mini light-to-life ritual: particles fly in to sketch the stems, a glowing wireframe blueprint maps out the shape, shaders paint the petals in behind it, and then the flower comes alive and sways.

Out of all five, **Sacred Lotus** and **Sakura** turned out to be my favorites by far—the lotus rising out of dark reflective water and the sakura branch growing until petals drift down forever still feel surreal to watch.

---

## What It Took to Build

Zero Blender files, zero `.glb` meshes, and zero texture images—everything you see is math and code:

- **Growing shapes from math:** Every petal, leaf, stem, and water pad is built procedurally using parametric curves—bending petal widths, curls, cups, twists, and 3D stem tubes from scratch.
- **Painting with shaders instead of images:** Rather than slapping PNGs onto petals, custom GPU shaders draw the lily spots, leaf veins, lotus seed-pod pits, sakura bark dashes, rose velvet sheen, and soft light glowing through thin petals.
- **Making the whole build scrubbable:** Every spark, particle seeker, wireframe sweep, and bloom transition runs off one single clock `t`. That’s why you can pause mid-bloom, drag the timeline bar backward/forward, or double-click to rewind and regrow.
- **Dialing in the botanical feel:** Tweaking golden-angle spirals (`137.5°`) on the rose petals and sunflower's 700 florets, tuning bloom glow, framing camera angles, and adding real-time water reflections for the lotus—all without a bundler or install step.

---

## Tech Stack

- **JavaScript (ES Modules)** — zero build step, zero `npm install`
- **Three.js** (vendored locally in `vendor/`) — WebGL rendering, `OrbitControls`, `EffectComposer`, `UnrealBloomPass`, and `Reflector`
- **Custom GLSL Shaders** — two-pass wireframe + surface shading, procedural noise/veins/spots, subsurface glow, vignette, and subtle film grain
- **HTML & CSS** — minimal floating HUD with timeline scrubber and keyboard shortcuts

---

## How It Works

1. **Two passes per part (`src/engine/element.js`):** Every stem, leaf, and petal is rendered twice over the exact same geometry—once as an additive glowing wireframe grid and once as a lit organic surface.
2. **Everything follows `aGrow` (`0 → 1`):** Vertices store their progress from root to tip (`src/engine/geometry.js`). As clock `t` moves forward, seeker particles (`src/engine/particles.js`) fly in and land on the leading edge while the wireframe sweeps ahead.
3. **Painted behind the wire:** A moment behind the wireframe front, the surface shader (`src/engine/materials.js`) reveals the colored, shaded petal so it looks like it’s printing into existence.
4. **Pure function of `t` (`src/main.js`):** Because the entire scene is driven by `t`, scrubbing, pausing, blueprint mode (`B`), and rewinding (`R` / double-click) are instant and deterministic.

---

## The 5 Specimens

| # | Specimen | Highlight |
|---|----------|-----------|
| 01 | *Lilium orientalis* — Stargazer Lily | Spotted tepals, rust anthers, and wet trilobed stigma |
| 02 | *Nelumbo nucifera* — Sacred Lotus | Rising out of dark reflective water with a polar grid reveal |
| 03 | *Rosa × hybrida* — Garden Rose | 26 velvet petals unfurling outside-in on a 137.5° spiral |
| 04 | *Helianthus annuus* — Sunflower | 700 disc florets placed one-by-one at the golden angle |
| 05 | *Prunus serrulata* — Cherry Blossom | Recursive branch with lenticel bark and endless *hanami* petal fall |

---

## Controls & Run Locally

| Control | Action |
|---|---|
| Drag / Scroll | Orbit / zoom (auto-rotates again after sitting idle) |
| Double-click / `R` | Rewind and regrow the current specimen |
| `←` `→` or `1`–`5` | Switch specimen |
| `Space` | Pause / play |
| `B` | Toggle blueprint wireframe mode |
| Progress bar | Click or drag to scrub through the build |

URL options: `?s=2` start on Lotus · `?s=5` start on Sakura · `?speed=0.5` slow-mo build · `?pr=1` lower pixel ratio for lighter GPUs.

Since it uses ES modules, serve the folder with any local static server:

```bash
python -m http.server 8080
# or
npx serve .
```

Then open `http://localhost:8080`.

---

## Which one's your favorite?

Do let me know which specimen you liked most (Team **Lotus** 🌸 or **Sakura** 🌿 or something else!)—feel free to drop a star or open an issue to say hi!
