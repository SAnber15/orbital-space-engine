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
  }, () => engine.invalidate());
  engine.setReduced(matchMedia("(prefers-reduced-motion: reduce)").matches);
  engine.play();
  return () => {
    release();
    size.disconnect();
    engine.dispose();
  };
}
```

Catch startup failures and provide alternatives in the host. Pass an events object as the fourth argument to receive progress, projected markers, arrivals and graphics errors. For your own clock, omit `play()` and call `advance(secondsSincePreviousFrame)`. The engine owns camera transforms. Your project owns its UI, history, gameplay and any additional scene objects.

A body selects a base surface and can override `features`. For example, use `surface: "ice"` with `features: { rings: { debris: false }, clouds: { coverage: 0.37 }, relief: 1.3 }`. Use `validateSystem` before opening and `resolvePlanet` to inspect the merged options. Reopen to replace the system. The repository includes a complete fifth-world example and integration tests.

This is a bounded visual engine. Body centers are fixed. Flight paths use clearance envelopes. Gravity, collisions for game actors, arbitrary astronomical scales and surface traversal are outside its current model. Artwork and source remain private pending licensing decisions.

## Optional opening

Import the animation separately. Position a second, CSS-sized canvas over the renderer. Start it before fetching maps. Keep controls inactive until both the opening has ended and the requested 3D frame exists. The host owns Skip, progress messaging, retry and fallback.

```ts
import { playBigBang, openingDefaults } from "orbital-space-engine/intro";

const opening = playBigBang(overlayCanvas, {
  minimumDuration: openingDefaults.minimumDuration, // seconds
  onFinish: dismissOverlay,
});

// In the engine progress callback
opening.update(loaded / total, false);

// After selecting the initial pose and successfully calling engine.advance(0)
opening.update(1, true);
```

The snippets show separate points in your host lifecycle. Remove the overlay in `dismissOverlay`. For Skip, call `opening.dispose()` and dismiss it yourself, keeping a static wait if the world is still loading. Dispose on teardown and failure. Reduced motion ends the effect automatically, including when the preference changes. Hidden tabs pause the clock. The host chooses whether to mount it, allow skipping and remember visits. The explorer uses the exported defaults. The renderer works independently.
