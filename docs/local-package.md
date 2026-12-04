# Orbital Space Engine

This private local ESM package contains a WebGL 2 renderer, navigation, TypeScript declarations and the original maps. Build it from the engine repository with `npm run build:engine`. No publishing step is needed.

In a second browser project with Three.js 0.187, install the output folder with `npm install /absolute/path/to/dist-engine`. Serve its `art/` directory at `/art/`. For Vite, copy the maps into your public art directory, taking care to preserve any existing files. Keep the package folder available if your package manager links local installs.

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

A moon can specify an existing `parentId`. Its center uses the same absolute coordinates as a planet. A body selects a base surface and can override `features`. For example, use `surface: "ice"` with `features: { rings: { debris: false }, clouds: { coverage: 0.37 }, relief: 1.3 }`. Use `validateSystem` before opening and `resolvePlanet` to inspect the merged options. Reopen to replace the system. The repository includes an optional extra world and integration tests.

This is a bounded visual engine. Body centers are fixed. Flight paths use clearance envelopes. Gravity, collisions for game actors, arbitrary astronomical scales and surface traversal are outside its current model. Artwork and source remain private pending licensing decisions.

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
