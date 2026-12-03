# Using Orbital

The engine lives in [src/engine](../src/engine). It needs a browser canvas, WebGL 2, Three.js and the configured image URLs. No React, router, service or game rules are required. The [explorer](../src/explorer/Explorer.tsx) is one host. The last [browser test](../tests/explorer.spec.ts) uses an empty page, a fifth body and its own clock.

## Mount in another host

This example assumes a module in `src/`, a sized canvas with `touch-action: none`, and the included `public/art` directory served at `/art`. When moving the source into another project, copy the engine directory and artwork, install compatible Three.js and TypeScript types, and adjust the asset URLs if needed. There is no published package.

```ts
import { SpaceEngine } from "./engine/engine";
import { bindInput } from "./engine/input";
import { system } from "./engine/system";

export async function mount(canvas: HTMLCanvasElement, signal: AbortSignal) {
  const engine = await SpaceEngine.open(canvas, system, signal, {
    arrived: id => console.info("Arrived", id ?? "home"),
    failed: error => console.error(error),
  });
  const size = () => engine.resize(
    canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio
  );
  const observer = new ResizeObserver(size);
  observer.observe(canvas);
  size();
  const unbind = bindInput(canvas, engine.nav, (x, y) => {
    const id = engine.pick(x, y);
    if (id) engine.travel(id);
  }, () => engine.invalidate());
  engine.setReduced(matchMedia("(prefers-reduced-motion: reduce)").matches);
  engine.play();
  return {
    engine,
    dispose() {
      unbind();
      observer.disconnect();
      engine.dispose();
    },
  };
}
```

Catch rejected opens in the caller. Abort the signal to cancel startup. After opening, call the returned cleanup on teardown, including when a pending mount completes after its host has gone away. For a full application, expose keyboard alternatives, react to changes in motion preferences, pause on hidden tabs and offer recovery. The explorer shows these patterns.

## Ownership and timing

- Use `play()` and `pause()` for the browser loop. For a game loop, omit `play()` and call `advance(deltaSeconds)` once per frame with a nonnegative step. This updates the camera, draws the scene and delivers events. Only run one clock. In manual mode handle thrown rendering errors in the host.
- `scene` is a Three.js scene. Attach host objects there and dispose their resources yourself. The engine writes `camera` every frame. The authored shaders use their own sunlight model. Match that direction when lighting new meshes. Picking and path clearance cover configured bodies only.
- `travel(id)` flies to orbit. `travel(id, true)` flies to the close pass. `travel(null)` goes home. A second request during a flight returns false. `skip()` finishes, `cancel()` restores the source view and `snap(id)` changes location immediately without an arrival event. Use valid IDs. Commit history on `arrived` after rendering.
- `nav.rotate(dx, dy)` accepts radians. `nav.zoom(logFactor)` accepts a signed logarithmic step. `nav.setMode("look" | "orbit")` changes the inspection pivot at a body. Call `invalidate()` after direct input or scene edits so an idle reduced-motion view redraws. `setReduced(true)` settles active travel and freezes autonomous movement.
- `progress(loaded, total)` counts decoded unique maps. `frame(state)` provides projected CSS pixel positions relative to the canvas, visibility, distance to surface, altitude and flight progress. The engine reuses the frame and markers. Copy values you retain. `pick` takes viewport client coordinates and returns the hit body ID or null.
- Opening validates the system and loads its maps together. A failed request cancels its siblings. Draw the first frame before reporting visual readiness. On context loss, dispose, offer a fresh canvas and reopen or provide a simple alternative. The supplied UI also handles deep links and history outside the engine.

## Add a world

Add this entry to `system.bodies` in [system.ts](../src/engine/system.ts). Refresh and use Destinations or `/#/world/test-moon`. Remove the entry and refresh to reverse it. An unrecognized link opens the system view.

```ts
{
  id: "test-moon",
  name: "Moon",
  surface: "ember",
  center: [90, 50, 130],
  radius: 3.39,
  approach: [-0.94, 0.29, 0.06],
}
```

IDs start with a lowercase letter and use lowercase letters, digits and hyphens. Give each body a unique ID, positive radius and nonzero outward arrival direction. Positions are right-handed, Y up. One unit is 1,000 km. Keep Home and inspection paths clear of neighbors. Validation rejects overlaps and navigation checks available orbit space. Inspect new routes at wide and tall aspects. Treat the system as fixed for one engine instance and reopen to change the catalog.

The presets are `ocean`, `ringed`, `ember` and `ice`. Each supplies shaders, a close view and default maps. Override images with `maps: { terrain, detail, thumbnail }` using local URLs. The thumbnail is optional. Match the [generator](../src/scene/art/generate.py) and [surface shader](../src/engine/materials/surface.ts). Terrain is a longitude-wrapped color map. Ocean detail uses red for land, green for weather and blue for relief. Rocky and icy shading use blue relief. Ring detail is a radial strip with density in red. The system sky is directional. The visible sun is a light source and cannot be visited.

## Limits and next work

This is a single bounded system with fixed body centers, spinning surfaces, a distant sky and time-compressed flights. Aster measures 6,371 km in radius and Halo 51,000 km. Separations, debris sizes, drift and lighting are art-directed. The camera stays outside the surfaces. There is no gravitational simulation, surface collision for game actors, terrain streaming, floating origin or arbitrary astronomical scale support.

For greater realism, start with one low pass. Add distance-dependent terrain detail, cloud height and shadows, then compare grazing views and frame times on a physical phone. Profile memory before loading more full-resolution maps. Larger moving systems will also need time-dependent positions, camera-relative coordinates and streaming.
