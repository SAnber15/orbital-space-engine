# Orbital v6 review

[Watch the 34-second walkthrough](flight.webm?raw=true) · [Find a setting or module](../code-map.md) · [Use the engine](../engine.md)

The walkthrough is a local Chrome recording at 1120 × 700 with ordinary motion. It shows the opening, transfers, a moon, inspection on Ember and sunrise above Aster. The app renders these views live.

![Aster in low orbit](sunrise.jpg)

## Views to compare

| Desktop Chrome at 1440 × 900 | Narrow WebKit at 390 × 844 |
| --- | --- |
| [Home](home.jpg) · [Halo and its shadow](halo.jpg) | [Home](phone.jpg) · [Halo framing](phone-halo.jpg) |
| [Selene beside Aster](selene.jpg) · [Rime beside Halo](rime.jpg) | [Planet and moon picker](picker.jpg) |
| [Off-center inspection on Ember](terrain.jpg) | Double-tap and return to wide orbit checked |

These stills use the optimized build, reduced motion and a device scale factor of one. Chrome 158.0.8127.108 reported ANGLE Metal on Apple M1 Pro. Playwright WebKit 27.2 used touch and mobile viewport emulation on the same computer. Physical phones and sustained thermal behavior remain untested.

## Timing

One local run in Chrome, normal motion, 1120 × 700, without video recording. The intervals cover the visible flight state from departure to arrival, excluding startup and gesture recognition. Browser animation callbacks are a scheduling count. They cannot establish how many frames reached a display.

| Journey | Elapsed | Animation callbacks |
| --- | ---: | ---: |
| Aster to Halo | 3.008 s | 181 |
| Halo ring pass | 1.503 s | 90 |
| Halo to Ember | 3.015 s | 181 |
| Inspect a spot on Ember | 1.507 s | 91 |

[Raw browser measurements](measurements.json) · [Route samples](routes.json)

At each of the two screenshot aspect ratios, the route check sampled 90 standard journeys at 600 intervals each. Minimum sampled clearance beyond the configured envelopes was 22.95 km. The sharpest sampled turns reached about 150°/s. For a calmer host, raise the [two durations](../../src/engine/cameraSettings.ts) or offer reduced motion. The lens limits reduce edge stretch. Perspective remains visible near the frame edges.

## What the adaptive renderer changes

The same Aster sunrise was drawn at the same simulation instant in a separate browser host using local source. The host supplied 80 ms frame intervals to exercise adaptation, then paused and redrew at full detail. These are real buffer dimensions and submitted triangle counts under simulated load.

| Draw | Buffer | Triangles | Draw calls |
| --- | ---: | ---: | ---: |
| [Full](full.jpg) | 960 × 600 | 318,820 | 12 |
| [Constrained](constrained.jpg) | 480 × 300 | 66,340 | 12 |

That draw used 75% fewer pixels and about 79% fewer triangles. Cloud, air and terrain samples also decrease. Fine silhouettes and shadows soften. The comparison measures work submitted, without claiming a hardware speedup. Map memory still matters because each unique full map is decoded at startup.

## Reproduce

Use Node 24, npm 11, local Chrome and Playwright WebKit. Install WebKit with `npx playwright install webkit` after `npm ci`. Start the development server on 5173 and the production preview on 4173 in separate terminals. Run the following from the repository root after installing dependencies.

```sh
npm run build
npm run build:engine
node scripts/flight-review.mjs
# Terminal 1
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
# Terminal 2
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
# Terminal 3, refresh the stills and measurements.json
node scripts/v6-review.mjs
```

Moons have fixed centers, distances are compressed, and inspection stays above the surface. Lighting, weather and terrain are visual approximations. A next useful check is sustained travel on a physical midrange phone, including map memory, battery use and the quality transitions.
