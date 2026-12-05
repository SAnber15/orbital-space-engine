# Embed Orbital Space Engine

Orbital runs in a WebGL 2 browser. Your app serves static files, calls JavaScript methods and subscribes to events. The package includes TypeScript declarations, the example system, its maps and an optional cinematic opening. Three.js is a peer dependency.

## Install a local build

Build the installable archive from a checkout. The package is distributed through source and is marked private to prevent accidental npm publication.

```sh
npm ci
npm run build:engine
npm pack ./dist-engine --offline
```

In your browser project, install the resulting file. Replace the path with your own.

```sh
npm install three@0.187.0 /path/to/orbital-space-engine-6.1.0-rc.1.tgz
```

Serve the contents of `node_modules/orbital-space-engine/art/`, including `compact/`, at `/art/`. In a fresh Vite app, copy that directory into `public/art/`. If your site already uses that path, choose another directory and pass it as `assetBase`. This option remaps URLs starting with `/art/` only. Allow cross-origin reads if you host maps on a different origin.

The repository includes a complete two-file example in `examples/embedded/` using `/maps/`. Run `npm run test:install` from the checkout to create a fresh temporary app, install the archive, check its types, build it and drive it in Chromium. The command prints the temporary directory. Run `npx vite` there to try that example.

## Mount a view

Give the container a height. The promise resolves after the initial frame completes on the GPU. Catch rejection and offer an alternative if maps or graphics are unavailable.

```html
<div id="universe" style="height: 75svh"></div>
<output id="selection"></output>
```

```ts
import { createOrbitalEngine, system } from "orbital-space-engine";

const label = document.querySelector("output")!;
const space = await createOrbitalEngine({
  container: document.querySelector<HTMLElement>("#universe")!,
  universe: system,
  controls: true,
  interface: true,
  quality: "auto",
});

space.on("planetArrived", planet => { label.textContent = planet.name });
space.on("landmarkSelected", site => { label.textContent = site.name });
space.on("home", () => { label.textContent = "" });
space.on("error", () => { label.textContent = "Graphics unavailable" });

space.visitLandmark("ember", "atlas");
// When removing the view, call space.dispose().
```

The optional toolbar provides a destination and landmark picker, Home, orbit presets, Skip and Cancel. Set `interface: false` (the default) to supply your own UI. The full React explorer demonstrates overlays, browser history, the opening and Simple view separately.

### Mount options

| Option | Behavior |
| --- | --- |
| `container` | Required element with a nonzero CSS size. The mount appends its own child and leaves siblings intact. |
| `universe`, `initialPlanet` | Use your own validated system and optionally start in a named wide orbit. Defaults to the example system at Home. |
| `controls` | Defaults to true. Drag, pinch, wheel, click and double-tap on the canvas. Focus it for arrows, plus/minus, I, Home, S and Escape. Disable to own input. |
| `interface` | Show the small native toolbar independently of canvas input. |
| `quality` | `auto`, `low`, `medium` or `high`. All allow adaptive resolution. Remount to change asset budgets. |
| `softwareRendering` | Defaults to `"allow"`. Recognized CPU renderers use Low in auto mode. Pass `"reject"` to catch `SoftwareRendererError` before map fetches and offer your own fallback. Detection depends on browser support. |
| `assetBase` | URL of the art directory. Defaults to `/art/`. |
| `travel` | Override `transferSeconds` (3) or `localSeconds` (1.5). |
| `reducedMotion` | Defaults to following the system preference live. Instant arrivals and idle rendering on demand. |
| `signal` | Abort during setup or later to tear down the view. |
| `onProgress(loaded, total)` | Decoded map count. Shader setup and GPU work still follow. |
| `onFrame(frame)` | Optional projected world and landmark markers, travel progress, distance and altitude. Copy any values you keep. The engine reuses frame data and skips projection without a subscriber. |

### Navigation and events

- Call `travelTo("ember")`, `travelTo("halo", "low")`, `visitLandmark("ember", "atlas")` or `goHome()`. One trip runs at a time. A rejected command returns false. Use `cancel()` to return to departure or `skip()` to finish an active flight.
- Use `inspectAt(clientX, clientY)` with viewport coordinates, `setMode("look" | "orbit")`, `rotate(dx, dy)` in radians and `zoom(logFactor)` with positive values to pull back.
- Read `state` on mount. It includes planet, landmark, view, mode, reduced motion, travel status and requested destination. Subscribe to `change` for subsequent transitions. The initial mount has no arrival event.
- `travelStarted` and `travelCancelled` carry the requested planet and optional landmark. A null planet means Home. A cancelled trip sends no arrival.
- `planetArrived` carries the body after a completed destination draw, including local moves, Skip and reduced motion. For a site, `landmarkSelected` follows with the landmark fields and its `planet` ID. Use this event to open content. Returning home emits `home`.
- `on(name, callback)` returns an unsubscribe function. A runtime graphics failure emits `error` and disposes the view. Remount to retry. `dispose()` emits `disposed` once, detaches listeners, releases the owned canvas and stops the loop. Rendering pauses while hidden or off screen.

## Own the render loop

For diagnostics use `space.engine.renderStats`. Send navigation through the mounted controller to preserve event ordering. For a custom clock or full scene ownership use the lower-level `SpaceEngine` directly.

```ts
import { SpaceEngine, system } from "orbital-space-engine";

const engine = await SpaceEngine.open(canvas, system, signal, events, {
  travel: { transferSeconds: 4 },
  quality: "auto",
});
engine.resize(canvas.clientWidth, canvas.clientHeight, devicePixelRatio);
engine.snap("ember");
await engine.prepare(signal);
engine.play();
```

Supply your canvas, abort signal and callbacks (`progress`, `frame`, `arrived`, `failed`). Observe resize, visibility and motion preferences in the host. Bind input with `bindInput` or send your own commands. For manual stepping omit `play()` and call `advance(elapsedSeconds)`. Detach listeners and call `engine.dispose()` on teardown. Pass true only if you own the canvas and want to lose its context.

## Configure worlds

A moon can specify an existing `parentId`. Its center uses the same absolute coordinates as a planet. A body selects a base surface and can override `features`. For example, use `surface: "ice"` with `features: { rings: { debris: false }, clouds: { coverage: 0.37 }, relief: 1.3, microRelief: "/art/ice-relief.webp" }`. Use `validateSystem` before opening and `resolvePlanet` to inspect the merged options. Reopen to replace the system. The repository includes an optional extra world and integration tests.

For a ringed body, set `features.rings` to a partial `RingSettings` object. The package exports `ringDefaults`. For example, `{ thickness: 0.004, composition: "mixed", rotationSpeed: 0.001 }` keeps the supplied band map and changes the depth, material and speed. Set `debris: false` to omit individual particles and their shadow pass.

This is a bounded visual engine. Body centers are fixed. Flight paths use clearance envelopes. Gravity, actor collisions and surface traversal are outside the current model.

## Optional opening

Import the animation separately. Position a second, CSS-sized canvas over the renderer. Start it before fetching maps. Keep controls inactive until both the opening has ended and the requested 3D frame exists. The host owns Skip, progress messaging, retry and fallback.

```ts
import { playBigBang, openingDefaults } from "orbital-space-engine/intro";

const settings = { ...openingDefaults, expansionDuration: 3 };
const opening = playBigBang(overlayCanvas, {
  ...settings,
  onExpansion: progress => engine.setExpansion(progress, settings),
  onFinish: dismissOverlay,
});

// In the engine progress callback
opening.update(loaded / total, false);

// After selecting the initial pose, with the scene covered
await engine.prepare(signal, true, true);
engine.play();
opening.update(1, true);
```

The second argument warms the expansion. The optional third argument samples three completed draws and chooses an initial resolution for `play()`. Both default to false. With sampling enabled the returned number is the median in milliseconds. Otherwise it measures preparation of the requested frame after warmup. Hosts that temporarily freeze motion for the opening can pass `engine.setReduced(true, true)` to retain the measured scale. Restore the visitor’s actual motion preference afterward. Manual stepping outside `play()` uses full resolution.

These snippets show separate points in the host lifecycle. Assign `engine` before signaling readiness. The callback begins only after readiness. For a manual render loop call `engine.advance(0)` after each `setExpansion`, including the last update. With `engine.play()` the engine schedules the draw.

Remove the overlay in `dismissOverlay`. For Skip, call `opening.dispose()` and dismiss it yourself. Keep a static wait if loading continues. Dispose the opening before disposing the renderer on failure or teardown. Completion and disposal both send progress one if expansion started. Reduced motion bypasses the effect. Hidden tabs pause it.

| Setting | Default | Effect |
| --- | ---: | --- |
| `minimumDuration` | 5 | Minimum buildup in seconds before the readiness check releases the shot |
| `expansionDuration` | 3 | Seconds for the system to spread and settle after contraction |
| `explosionIntensity` | 1 | Flash and flare brightness |
| `starTrails` | true | Draw short streaks behind foreground objects during expansion |
| `starExpansionSpeed` | 1.5 | How early the stars and sky settle |
| `planetExpansionSpeed` | 1 | How early body groups settle |
| `cameraMovement` | true | Move the camera forward into its final pose |

The host uses `enabled`, `allowSkip` and `playOnEveryVisit` for its UI and replay policy. The standalone renderer adds no opening unless the host opts in.

All configured bodies take part automatically. Rings, atmosphere and debris inherit their parent's motion. For custom objects, pass `objects: [stationGroup]` in the second argument to `setExpansion`. Supply centered, transformable groups directly under `engine.scene` and omit descendants. To vary one group's pace, supply `speedFor: root => root === stationGroup ? 0.7 : 1`. Keep navigation inactive until the shot ends.


## License

MIT covers the original code and artwork. Keep LICENSE and applicable third-party notices with redistributed copies.
