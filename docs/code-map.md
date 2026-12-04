# Where to change things

Start the explorer with `npm run dev`. For most changes, start with [settings](../src/engine/settings.ts), the [world catalog](../src/engine/catalog.ts) or the [explorer interface](../src/explorer/Explorer.tsx). The reusable renderer lives in `src/engine`. The React example that runs it lives in `src/explorer`.

## Edit by task

| I want to change… | Start here | What it controls |
| --- | --- | --- |
| Which worlds exist | [catalog.ts](../src/engine/catalog.ts) | Names, positions, sizes, approach directions, sunlight, home and per-world overrides |
| A planet's appearance | [features.ts](../src/engine/features.ts) · [Frost example](../examples/frost.ts) | Surface defaults and independent layers. Override one body in the catalog to keep its siblings unchanged. |
| Rules for valid systems | [system.ts](../src/engine/system.ts) | Types, IDs, separation and clearance |
| Maps and thumbnails | [textures.ts](../src/engine/textures.ts) · [public/art](../public/art) | Decode, sharing, cleanup and locally served files |
| Globe construction | [planets.ts](../src/engine/planets.ts) · [ringField.ts](../src/engine/ringField.ts) | Geometry, uniforms, tilted groups and ring fragments |
| Shading | [air](../src/engine/materials/air.ts) · [weather](../src/engine/materials/weather.ts) · [terrain](../src/engine/materials/terrain.ts) · [surface](../src/engine/materials/surface.ts) | Atmosphere, cloud volumes, ground detail and the final combination |
| Sun and sky | [lighting.ts](../src/engine/lighting.ts) · [sky.ts](../src/engine/sky.ts) · [skyShaders.ts](../src/engine/skyShaders.ts) | Eclipses, exposure, star placement, glare and trails |
| Camera framing | [views.ts](../src/engine/views.ts) | Home, orbit and low views, rotation and zoom |
| Trip behavior | [navigation.ts](../src/engine/navigation.ts) · [flight.ts](../src/engine/flight.ts) | Camera state, interruption, curve planning, clearance and easing |
| Drag, tap, pinch and wheel | [input.ts](../src/engine/input.ts) | Pointer gestures and cleanup |
| Frame budget | [settings.ts](../src/engine/settings.ts) · [resolution.ts](../src/engine/resolution.ts) | Pixel limits and adaptation under load |
| Opening | [settings](../src/engine/settings.ts) · [clock](../src/engine/intro.ts) · [light](../src/engine/lightField.ts) · [expansion](../src/engine/expansion.ts) | Timing, readiness, spiral and temporary 3D transforms |
| Loading UI and Skip | [Opening.tsx](../src/explorer/Opening.tsx) | Replay policy, accessibility and opening controls |
| Labels | [markers.ts](../src/engine/markers.ts) · [mountScene.ts](../src/explorer/mountScene.ts) | Project 3D positions to CSS pixels, check visibility and update the DOM |
| Links and destination data | [destinations.ts](../src/explorer/destinations.ts) | Resolve URLs, thumbnails, history and the development example |
| Buttons, keyboard and styles | [Explorer.tsx](../src/explorer/Explorer.tsx) · [Controls.tsx](../src/explorer/Controls.tsx) · [Glyph.tsx](../src/explorer/Glyph.tsx) · [explorer.css](../src/explorer/explorer.css) | Screen state, shortcuts, help, icons and responsive layout |
| Library exports | [index.ts](../src/engine/index.ts) · [package script](../scripts/package-engine.mjs) | Public API, declarations, separate opening entry and copied maps |

## Follow one interaction

1. [main.tsx](../src/main.tsx) mounts the explorer. The browser adapter opens the engine, attaches input, draws the requested pose and reports readiness.
2. Selecting a destination sends its ID to [SpaceEngine](../src/engine/engine.ts). Navigation plans one trip and supplies a camera pose each frame. Cancel restores the departure pose. Skip takes the endpoint.
3. The engine draws the sky and bodies, then reports projected labels and completed arrivals. The host updates history only after arrival. Simple view uses the same catalog without WebGL.

## Verify a change

Run `npm test` for colocated engine tests and `npm run build` for type checking and the optimized app. Run `PW_CHANNEL=chrome npm run test:engine` for the packaged API and `PW_CHANNEL=chrome npm run test:e2e -- tests/explorer.spec.ts tests/opening.spec.ts` for the active interface. See the [engine guide](engine.md) for another host and [package notes](local-package.md) for installation.

Edit source under `src`, maps under `public/art` and examples under `examples`. Builds regenerate `dist` and `dist-engine`.
