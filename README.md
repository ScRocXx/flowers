# flowers-v2 · compiled 🌸

Five botanical specimens that build themselves out of light, in real time, in the browser.
Each one runs the same ritual as the reel that inspired it: particles assemble into stems,
a glowing wireframe blueprint draws the flower, then the painted surface prints in behind it,
and finally the specimen comes alive and sways.

| # | specimen | the moment to watch |
|---|----------|---------------------|
| 01 | *Lilium orientalis* — stargazer lily | the homage: spotted tepals, rust anthers |
| 02 | *Nelumbo nucifera* — sacred lotus | rising out of reflective black water |
| 03 | *Rosa × hybrida* — garden rose | 26 velvet petals on a 137.5° spiral, unfurling outside-in |
| 04 | *Helianthus annuus* — sunflower | 700 florets placed one by one at the golden angle |
| 05 | *Prunus serrulata* — cherry blossom | a branch grows recursively, then hanami: petals fall forever |

No build step, no install. Everything (including three.js) is in this folder.

## Run it

It uses ES modules, so it needs a local server (double-clicking `index.html` won't work):

```bash
# from this folder
python -m http.server 8080
# or
npx serve .
```

Then open http://localhost:8080

## Controls

| | |
|---|---|
| drag / scroll | orbit / zoom (it auto-rotates again after a few idle seconds) |
| double-click | regrow the current specimen (it rewinds, then compiles again) |
| ← → or 1–5 | switch specimen |
| space | pause / play |
| B | blueprint mode: wireframe over everything |
| progress bar | click or drag to scrub through the build |

URL options: `?s=3` start on a specimen · `?speed=0.5` slow-mo build · `?pr=1` lower resolution on a slow laptop.

## How it's built

```
src/
  main.js            renderer, bloom, camera, input, the loop
  hud.js             name, decoding stage label, scrub bar, specimen index
  engine/
    geometry.js      parametric blades (petals/leaves), Bishop-frame tubes, lathes, polar discs
    materials.js     the two shaders every part uses: glowing wire grid + lit "printed" surface
    element.js       one botanical part = wire + surface over the same geometry, on a schedule
    specimen.js      builds a species, runs its clock, spawns seekers + sparks
    particles.js     ambient motes, seekers (fly in and land as the wire arrives), sparks
  species/           lily, lotus, rose, sunflower, sakura: one file each
```

Everything is a pure function of the specimen clock `t`, which is why regrow, pause and scrubbing are all just "set t".
To add a flower, copy a species file, change the shapes in `build()`, set the `stages` timings, and add it to `SPECIES` in `main.js`.
