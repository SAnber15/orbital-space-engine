# Inside the engine

The explorer and renderer communicate through a canvas, a catalog and a small set of callbacks. The renderer owns the camera. The host decides how to request a trip, display progress and respond to arrival.

```mermaid
flowchart LR
    Catalog["World catalog"] --> Layers["Resolve features and maps"]
    Layers --> Scene["Globes, atmosphere, rings and sky"]
    Host["Host controls and links"] --> Intent["Travel or inspect"]
    Intent --> Nav["Navigation"]
    Nav --> Path["Plan and sample a flight"]
    Path --> Camera["Camera pose"]
    Camera --> Render["Draw frame"]
    Scene --> Render
    Clock["Browser or host clock"] --> Nav
    Clock --> Budget["Frame budget"]
    Budget --> Render
    Render --> Events["Labels, bearings, progress and arrival"]
    Events --> Host
```

## Find a world

Home starts above Aster. Pulling back reveals the globe while the camera keeps its original direction. Press **O** to center Aster and orbit it. **Home** returns to the sunrise.

![The same Home camera pulled back to show the full globe of Aster](navigation/pullback.jpg)

Each world keeps one label as you turn. Its anchor sits 22 CSS pixels above the top of the projected globe. The anchor follows the camera directly. The label eases around other names and controls without switching to a different point on the surface.

| Marker | What it means |
| --- | --- |
| Circle and dot | The anchor is in view. Hover over the globe, rings or label to highlight them together. Keyboard focus gives the same feedback. |
| Continuous arrow outline | The anchor is outside the frame. Follow the arrow to bring it back, even if you can still see part of the globe. |
| Dashed arrow outline | A nearer globe completely covers this world. The arrow sits just outside the nearer globe and points inward. Hover for the blocking world's name. Screen readers also get the direction and the name of the blocker. |

Both arrows show distance to the surface. Select a label to travel or recenter the current world. The same button keeps keyboard focus through the reversible [circle-to-arrow animation](../src/explorer/markerIcon.ts). Reduced motion makes the change immediate.

![Four dashed arrows around Rime point toward Halo, Ember, Aster and Selene. Lyra is visible to the right.](navigation/blocked.jpg)

To reproduce this view on desktop, open Rime in wide orbit and press **Shift + Left** twice. If the globe fills the screen or there is too little space around it, the dashed arrow moves to the screen edge. When both the destination and its anchor leave the frame, the regular edge arrow takes over.

<img src="navigation/phone.jpg" width="260" alt="Portrait orbit at Lyra with five other worlds labeled along the edge, each with its surface distance">

On narrow screens, a name and distance can stack above or below a dashed arrow. If no placement fits, **Destinations** still lists every world. Press **L** to toggle labels. See the [camera and marker API](engine.md#camera-range-and-home) for the projection rules.

The Home, pullback and Rime frames used Chrome at 1440 × 900 CSS pixels. The Lyra frame used WebKit touch emulation at 390 × 844 and 2× pixel density. All used the optimized local build with reduced motion.

## Follow a double-click

1. [Input](../src/engine/input.ts) distinguishes a tap from a drag, pinch or second tap. Hosts that only supply a single-pick callback keep immediate selection.
2. [SpaceEngine](../src/engine/engine.ts) synchronizes the camera before casting a ray. This matters when a direct link changes between frames. The [nearest reference sphere](../src/engine/picking.ts) supplies a body ID and outward direction. Mesh detail can change without moving that target.
3. [Views](../src/engine/views.ts) constructs a pose above the chosen point. Ringed bodies need extra clearance and a longer lens. A ridge just beyond the reference sphere's silhouette can be missed.
4. [Navigation](../src/engine/navigation.ts) accepts one trip at a time. The [planner](../src/engine/flight.ts) routes around clearance spheres, samples the curve and eases camera orientation. Nearby turns and apparent growth affect the distribution of time along the path.
5. Cancel restores the departure pose. Skip samples the endpoint. Reduced motion settles immediately. After the destination is drawn, the explorer commits the body link. The selected longitude stays still during inspection.

## Follow a frame

The browser loop supplies elapsed seconds. A game or offline capture tool can instead call `advance(dt)`. Use one clock per engine. The explorer pauses hidden tabs.

The camera pose determines the apparent size of each body. The [sphere pool](../src/engine/geometry.ts) shares buffers at a few resolutions. The [frame budget](../src/engine/resolution.ts) responds to sustained slow frames and restores detail gradually. Resolution changes leave CSS hit coordinates and labels alone.

[Planet construction](../src/engine/planets.ts) combines a preset, overrides and shared textures. The [surface shader](../src/engine/materials/surface.ts) assembles the relevant layers. Light crosses an atmosphere with separate molecular and aerosol profiles. Cloud rays sample density and approximate the light reaching each sample. Height maps displace rocky surfaces, while smaller features change shading. The star field sits behind the scene, so planets occlude outgoing trails during the reveal.

## Resource ownership

| Owner | Lifetime |
| --- | --- |
| Host | Canvas, controls, history, visibility, failure UI and any objects it adds to the scene |
| Engine | Renderer, shared map cache, noise texture, sphere pool and animation loop |
| Body | Material uniforms, tilted group, optional rings and instanced fragments |
| Optional opening | Temporary overlay and expansion progress. The final draw restores normal transforms. |

Abort a pending open when leaving a view. Once mounted, detach listeners and call `dispose()`. The [plain TypeScript example](../examples/mount.ts) connects both lifetimes to one abort signal. The [React host](../src/explorer/mountScene.ts) also handles projected labels, readiness and retry.

All unique maps load at startup. Adaptive rendering reduces drawing work while the decoded maps remain resident. See the [measurements](v6/README.md) before increasing map resolution or adding many unique worlds.
