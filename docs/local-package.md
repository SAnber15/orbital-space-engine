# Orbital Space Engine

The package contains the WebGL 2 renderer, camera, optional opening, original maps and TypeScript declarations. It uses Three.js as a peer dependency. React is only used by the example explorer.

## Install from a checkout

From the engine repository, build the package and create an archive.

```sh
npm ci
npm run build:engine
npm pack ./dist-engine --offline
```

In a second browser project, install the archive using its actual path. For the current preview, the command is `npm install three@0.187.0 /path/to/orbital-space-engine-6.0.0-preview.1.tgz`.

Serve the installed `node_modules/orbital-space-engine/art/` contents at `/art/`. In a new Vite project, copy the directory into `public/art/`. If that directory already exists, check for filename conflicts first. The browser must be able to load the configured map URLs.

## Mount on a canvas

Give the canvas a CSS size and `touch-action: none`. The following module opens the supplied system. Keep the returned cleanup and call it when leaving the view.

```ts
import { SpaceEngine, bindInput, system } from "orbital-space-engine";

export async function mount(canvas: HTMLCanvasElement, signal: AbortSignal) {
  const engine = await SpaceEngine.open(canvas, system, signal);
  const size = new ResizeObserver(() =>
    engine.resize(canvas.clientWidth, canvas.clientHeight, devicePixelRatio)
  );
  size.observe(canvas);
  const release = bindInput(canvas, engine.nav, (x, y) => {
    const id = engine.pick(x, y);
    if (id) engine.travel(id);
  }, () => engine.invalidate(), (x, y) => {
    const hit = engine.surfaceAt(x, y);
    if (hit) engine.inspect(hit.id, hit.direction);
  });
  engine.setReduced(matchMedia("(prefers-reduced-motion: reduce)").matches);
  engine.play();
  return () => {
    release();
    size.disconnect();
    engine.dispose();
  };
}
```

The example enables single-click travel and double-click or double-tap inspection. Provide keyboard controls in your host. Pass the center of the canvas in viewport coordinates to `surfaceAt` for a keyboard equivalent. Call `engine.travel(id)` to return to wide orbit. Use `engine.cancel()` or `engine.skip()` during travel.

The default transfer takes 3 seconds and a view change on the same body takes 1.5 seconds. Override either per instance with the fifth argument, for example `SpaceEngine.open(canvas, system, signal, events, { travel: { transferSeconds: 4 } })`. The main package exports `travelSettings`, `cameraSettings`, `inputSettings`, `renderSettings`, `qualitySettings` and `openingDefaults`. Read `engine.renderStats` after drawing to inspect cost.

Catch startup failures and provide alternatives in the host. Pass an events object as the fourth argument to receive progress, projected markers, arrivals and graphics errors. For your own clock, omit `play()` and call `advance(secondsSincePreviousFrame)`. The engine owns camera transforms. Your project owns its UI, history, gameplay and any additional scene objects.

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

// After selecting the initial pose and successfully calling engine.advance(0)
engine.play();
opening.update(1, true);
```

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
