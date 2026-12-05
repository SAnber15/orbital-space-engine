# Where to change things

Start the explorer with `npm run dev`. For most changes, start with [settings](../src/engine/settings.ts), the [world catalog](../src/engine/catalog.ts) or the [explorer interface](../src/explorer/Explorer.tsx). The reusable renderer lives in `src/engine`. The React example that runs it lives in `src/explorer`.

See [Inside the engine](architecture.md) for the frame loop, [the embedding example](../examples/mount.ts) for a plain TypeScript host and [artwork](artwork.md) for map generation.

## Three common edits

1. **Change flight speed.** Set `transferSeconds` and `localSeconds` in [cameraSettings.ts](../src/engine/cameraSettings.ts). Lower numbers are faster. A single host can [override them at open](engine.md#change-travel-speed).
2. **Add a planet or moon.** Copy a body in [catalog.ts](../src/engine/catalog.ts), give it a unique ID and place it clear of neighbors. Pick a surface and override only the layers you want. For a moon, set `parentId` to another body ID. All centers use the same coordinates. Remove or reassign children when removing a parent. See the [worked example](engine.md#add-a-world).
3. **Reduce rendering cost.** Choose a [graphics profile](../src/engine/quality.ts) first. Tune `renderSettings` and `qualitySettings` in [settings.ts](../src/engine/settings.ts). This module also exports input, camera, travel and opening defaults. Check `engine.renderStats` for the current scale, triangle count and draw calls. Compare the [two measured renders](v6/README.md).

## Edit by task

| I want to change… | Start here | What it controls |
| --- | --- | --- |
| Embed in another project | [Mount](../src/engine/mount.ts) · [Events and commands](../src/engine/controller.ts) · [Toolbar](../src/engine/controls.ts) | App lifecycle, public navigation commands and optional native controls |
| First frame readiness | [GPU wait](../src/engine/readiness.ts) · [Renderer](../src/engine/engine.ts) | Shader warmup, upload, cancellation and graphics timeout |
| Device budgets | [Profiles](../src/engine/quality.ts) · [Compact maps](../src/scene/art/compact.py) | Initial pixel, texture, star, geometry and debris limits |
| Which worlds exist | [catalog.ts](../src/engine/catalog.ts) | Names, positions, sizes, approach directions, sunlight, home and per-world overrides |
| A planet's appearance | [features.ts](../src/engine/features.ts) · [Frost example](../examples/frost.ts) | Surface defaults and independent layers. Override one body in the catalog to keep its siblings unchanged. |
| Rules for valid systems | [system.ts](../src/engine/system.ts) | Types, IDs, separation and clearance |
| Maps and thumbnails | [textures.ts](../src/engine/textures.ts) · [public/art](../public/art) | Decode, sharing, cleanup and locally served files |
| Globe construction | [planets.ts](../src/engine/planets.ts) · [ringField.ts](../src/engine/ringField.ts) | Geometry, uniforms, tilted groups and ring fragments |
| Shading | [air](../src/engine/materials/air.ts) · [weather](../src/engine/materials/weather.ts) · [terrain](../src/engine/materials/terrain.ts) · [surface](../src/engine/materials/surface.ts) | Atmosphere, cloud volumes, ground detail and the final combination |
| Close terrain | [microRelief.ts](../src/engine/materials/microRelief.ts) · [relief.py](../src/scene/art/relief.py) | Tune projection, slope strength, local shadows or the generated rock and ice fields |
| Sun and sky | [lighting.ts](../src/engine/lighting.ts) · [sky.ts](../src/engine/sky.ts) · [skyShaders.ts](../src/engine/skyShaders.ts) | Eclipses, exposure, star placement, glare and trails |
| Ocean, bands and rings | [ocean](../src/engine/materials/ocean.ts) · [gas](../src/engine/materials/gas.ts) · [rings](../src/engine/materials/rings.ts) · [sampling](../src/engine/materials/sampling.ts) | Surface-specific lighting, storms, ring shadows and shared texture sampling |
| Ring dimensions, composition and speed | [ringSettings.ts](../src/engine/ringSettings.ts) · [ring guide](rings/README.md) | Configure a belt on any world |
| Ring volume and picking | [ringVolume.ts](../src/engine/ringVolume.ts) · [rings.ts](../src/engine/materials/rings.ts) | Intersect the belt, integrate dust, filter narrow bands and shade the planet |
| Individual fragments | [ringField.ts](../src/engine/ringField.ts) · [ringParticles.ts](../src/engine/materials/ringParticles.ts) | Seed the streams, project shadows, tune shapes, motion and distance fades |
| Camera framing | [views.ts](../src/engine/views.ts) | Home, orbit and low views, rotation and zoom |
| Trip behavior | [navigation.ts](../src/engine/navigation.ts) · [flight.ts](../src/engine/flight.ts) | Camera state, interruption, curve planning, clearance and easing |
| Surface landmarks | [Catalog](../src/engine/catalog.ts) · [Coordinates](../src/engine/landmarks.ts) · [Index](../src/explorer/Landmarks.tsx) | Define named sites, follow tilt and rotation, or change the location list |
| Surface inspection | [picking.ts](../src/engine/picking.ts) · [engine.ts](../src/engine/engine.ts) · [views.ts](../src/engine/views.ts) | Nearest globe hit, held longitude and close camera pose |
| Drag, tap, pinch and wheel | [input.ts](../src/engine/input.ts) · [zoomGestures.ts](../src/explorer/zoomGestures.ts) | Canvas gestures, camera zoom over explorer controls and native list scrolling |
| Frame budget | [settings.ts](../src/engine/settings.ts) · [resolution.ts](../src/engine/resolution.ts) · [geometry.ts](../src/engine/geometry.ts) | Pixel limits and adaptation under load |
| Opening | [settings](../src/engine/settings.ts) · [clock](../src/engine/intro.ts) · [light](../src/engine/lightField.ts) · [expansion](../src/engine/expansion.ts) | Timing, readiness, spiral and temporary 3D transforms |
| First-paint branding and status copy | [HTML](../index.html) · [styles](../src/explorer/explorer.css) | Change the loading text and `data-entering`, or add `hidden` to the status span |
| Portrait Home | [catalog](../src/engine/catalog.ts) · [views](../src/engine/views.ts) | Set the optional portrait radial direction, aim and roll |
| Loading UI and Skip | [Opening.tsx](../src/explorer/Opening.tsx) · [openingScene.ts](../src/explorer/openingScene.ts) | Replay policy, accessibility and opening controls |
| Anchor, direction and obstruction | [markers.ts](../src/engine/markers.ts) | Project the top of each globe, check the center and label against nearer globes and report its visible outline |
| Label placement | [markerLayout.ts](../src/explorer/markerLayout.ts) | Keep names clear of controls, arrange edge arrows and fit hidden destinations around a foreground globe |
| Label movement and text | [markerLabels.ts](../src/explorer/markerLabels.ts) | Follow the anchor, ease spacing changes, format distances and describe the blocker |
| Circle and arrow animation | [markerIcon.ts](../src/explorer/markerIcon.ts) · [explorer.css](../src/explorer/explorer.css) | Change the reversible outline, timing, gold landmark fill, dashed world stroke and compact label style |
| Hover and keyboard focus | [highlight.ts](../src/explorer/highlight.ts) · [surface.ts](../src/engine/materials/surface.ts) · [rings.ts](../src/engine/materials/rings.ts) | Match a picked body to its label. Adjust the rim and ring tint in the shaders and the label style in the explorer CSS. |
| Links and destination data | [destinations.ts](../src/explorer/destinations.ts) · [DestinationList.tsx](../src/explorer/DestinationList.tsx) | Resolve URLs, thumbnails, history and the development example |
| Buttons, keyboard and styles | [Explorer.tsx](../src/explorer/Explorer.tsx) · [Controls.tsx](../src/explorer/Controls.tsx) · [Glyph.tsx](../src/explorer/Glyph.tsx) · [explorer.css](../src/explorer/explorer.css) | Screen state, shortcuts, help, icons and responsive layout |
| Library exports | [index.ts](../src/engine/index.ts) · [package script](../scripts/package-engine.mjs) | Public API, declarations, separate opening entry and copied maps |

## Follow one interaction

1. [main.tsx](../src/main.tsx) mounts the explorer. The browser adapter opens the engine, attaches input, draws the requested pose and reports readiness.
2. Selecting a destination sends its ID to [SpaceEngine](../src/engine/engine.ts). Navigation plans one trip and supplies a camera pose each frame. Cancel restores the departure pose. Skip takes the endpoint.
3. The engine draws the sky and bodies, then reports projected labels and completed arrivals. The host updates history only after arrival. Simple view uses the same catalog without WebGL.

## Verify a change

Run `npm test` for colocated engine tests and `npm run build` for type checking and the optimized app. Run `PW_CHANNEL=chrome npm run test:engine` for the packaged API and `PW_CHANNEL=chrome npm run test:e2e` for the active interface. See the [engine guide](engine.md) for another host and [package notes](local-package.md) for installation.

Edit source under `src`, maps under `public/art` and examples under `examples`. Builds regenerate `dist` and `dist-engine`.
