# Inside the engine

The explorer and renderer communicate through a canvas, a catalog and a small set of callbacks. The renderer owns the camera. The host decides how to request a trip, display progress and respond to arrival.

```mermaid
flowchart LR
    Profile["Device hints or host quality override"] --> Layers
    Catalog["World catalog"] --> Layers["Resolve features and maps"]
    Layers --> Scene["Globes, atmosphere, rings and sky"]
    App["External app"] --> Mount["createOrbitalEngine"]
    Mount --> Intent
    Host["Explorer controls and links"] --> Intent["Travel or inspect"]
    Intent --> Nav["Navigation"]
    Catalog --> Sites["Rotating surface landmarks"]
    Sites --> Intent
    Nav -->|Scroll or pinch| Camera
    Nav --> Path["Plan and sample a flight"]
    Path --> Camera["Camera pose"]
    Camera --> Render["Draw frame"]
    Scene --> Shadows["Nearby ring fragment shadows"]
    Shadows --> Render
    Scene --> Render
    Clock["Browser or host clock"] --> Nav
    Clock --> Budget["Frame budget"]
    Budget --> Render
    Render --> Events["Labels, bearings, progress and arrival"]
    Sites --> Events
    Events --> Host
    Events --> Mount
    Mount --> App
```

## First visit

```mermaid
flowchart TD
    Open["Start the optional pulse"] --> Maps["Fetch and decode selected maps"]
    Maps --> Prepare["Compile by world and upload textures between paints"]
    Prepare --> Warm["Warm the expansion if needed"]
    Warm --> Draw["Draw requested view and poll GPU fence"]
    Draw --> Probe{"Opening requested?"}
    Probe -->|Yes| Sample["Time three more GPU frames and choose starting detail"]
    Sample --> Confirm["Confirm the final buffer and any changed view"]
    Probe -->|No| Confirm
    Confirm --> Gate{"Opening still active?"}
    Gate -->|Yes| Reveal["Finish the minimum charge and reveal"]
    Gate -->|Skip or reduced motion| Ready["Enable navigation"]
    Reveal --> Ready
    Maps -->|Failure| Recovery["Retry or Simple view"]
    Prepare -->|Failure| Recovery
    Draw -->|Failure| Recovery
```

The explorer owns this presentation. The [mount API](local-package.md) resolves after preparation, so an embedding app can choose its own opening. [Measured first visits](review/README.md) include both reveal paths.

## Find a world

Home starts above Aster. Pulling back reveals the globe while the camera keeps its original direction. Press **O** to center Aster and orbit it. **Home** returns to the starting composition. In portrait, the camera follows an arc at the same altitude to frame Halo above the horizon. Adjust the [catalog shot](engine.md#camera-range-and-home) independently of the landscape view.

![The same Home camera pulled back to show the full globe of Aster](navigation/pullback.jpg)

Each world keeps one label as you turn. Its anchor sits 22 CSS pixels above the top of the projected globe. The anchor follows the camera directly. The label eases around other names and controls without switching to a different point on the surface.

| Marker | What it means |
| --- | --- |
| Circle and dot | The anchor is in view. Hover over the globe, rings or label to highlight them together. Keyboard focus gives the same feedback. |
| Continuous arrow outline | The anchor is outside the frame. Follow the arrow to bring it back, even if you can still see part of the globe. |
| Dashed arrow outline | A nearer globe covers the world’s center or its marker. A crescent can still be visible. The arrow sits just outside the nearer globe and points inward. Hover for the blocking world's name. Screen readers also get the direction and the name of the blocker. |

Both arrows show distance to the surface. Select a label to travel or recenter the current world. The same button keeps keyboard focus through the reversible [circle-to-arrow animation](../src/explorer/markerIcon.ts). Reduced motion makes the change immediate.

![Four dashed arrows around Rime point toward Halo, Ember, Aster and Selene. Lyra is visible to the right.](navigation/blocked.jpg)

To reproduce this view on desktop, open Rime in wide orbit and press **Shift + Left** twice. If the globe fills the screen or there is too little space around it, the dashed arrow moves to the screen edge. When both the destination and its anchor leave the frame, the regular edge arrow takes over.

<img src="navigation/phone.jpg" width="260" alt="Portrait orbit at Lyra with five other worlds labeled along the edge, each with its surface distance">

On narrow screens, a name and distance can stack above or below a dashed arrow. If no placement fits, **Destinations** still lists every world. Press **L** to toggle labels. See the [camera and marker API](engine.md#camera-range-and-home) for the projection rules.

The Home, pullback and Rime frames used Chrome at 1440 × 900 CSS pixels. The Lyra frame used WebKit touch emulation at 390 × 844 and 2× pixel density. All used the optimized local build with reduced motion.

## Surface landmarks

Only the current world's landmarks appear in the scene. On Ember, **Atlas Crater** and **Twin Pits** start on the near side. **Umbra Basin** starts beyond the horizon. Each has its own selectable gold marker in both wide and low orbit.

| Continuous descent | Low orbit shortcut |
| --- | --- |
| [![Looking toward the horizon while zooming toward the center of Ember](navigation/descent.jpg)](navigation/descent.jpg) | [![Atlas Crater on the angled ground with two filled gold arrows above the horizon](navigation/horizon.jpg)](navigation/horizon.jpg) |

Scroll, pinch or use **+** and **−** to move continuously. In orbit around a solid world, the camera tilts as it descends and keeps the central patch of ground in view. Drag to move across the surface. Free look preserves the viewing direction while zooming. The **Low orbit** button still flies to an authored pass, where dragging turns the camera in place. Ringed worlds keep clearance from the dense belt. The [Ring pass](rings/README.md) skims the sparse outer stream.

The [explorer gesture handler](../src/explorer/zoomGestures.ts) routes trackpad pinches and two-finger gestures over controls to the camera. The canvas handles its own input. Ordinary scrolling still works inside open lists, and explicit browser zoom shortcuts remain available.

Visible pins follow the rotating surface. Names stay upright. A thin line connects a displaced pin to its location. All landmark arrows are filled gold. World arrows keep their outlines. A hidden site gets an inward arrow just beyond the visible horizon. When the horizon is outside the frame, the edge arrow indicates the surface direction. Arrows show straight-line distance from the camera. In tight spaces a compact arrow reveals its name on hover or keyboard focus.

Select a pin, arrow or entry in **Landmarks** to inspect that site. The camera centers the location and holds its longitude. Zoom back out to release the selection, or choose **Wide orbit** for the original approach. **L** toggles both world and landmark markers.

<img src="navigation/index.jpg" width="260" alt="Ember expanded in Destinations with three named sites and their coordinates">

**Destinations** works from anywhere. Choose a world to enter orbit or expand its landmark count to visit a specific site directly. Simple view lists names and coordinates. The browser link still records the world and opens wide orbit on reload.

The descent and pass above used the optimized local build in Chrome at 1440 × 900 CSS pixels. The index used WebKit touch emulation at 390 × 844 and 2× pixel density. All used reduced motion. [Configure landmarks and camera behavior](engine.md#add-a-landmark).

### Local navigation checks

A Chrome sweep rotated and zoomed around Ember at 1120 × 700, 390 × 844, 320 × 568 and 740 × 360. All 216 sampled views retained their markers and kept visible names and icons within the frame. This check used reduced motion. Compact arrows were checked by icon bounds. Separate touch emulation covered pinch zoom and interrupted travel. In Chrome, a synthesized trackpad pinch over **Low orbit** changed the camera altitude while the viewport scale stayed at 1 and the toolbar width held steady. Dispatched WebKit gesture events produced the same behavior. Physical trackpad and phone testing remain open.

## Follow a double-click

1. [Input](../src/engine/input.ts) distinguishes a tap from a drag, pinch or second tap. Hosts that only supply a single-pick callback keep immediate selection.
2. [SpaceEngine](../src/engine/engine.ts) synchronizes the camera before casting a ray. This matters when a direct link changes between frames. The [nearest reference sphere](../src/engine/picking.ts) supplies a body ID and outward direction. Mesh detail can change without moving that target.
3. [Views](../src/engine/views.ts) constructs a pose above the chosen point. Ringed bodies need extra clearance and a longer lens. A ridge just beyond the reference sphere's silhouette can be missed.
4. [Navigation](../src/engine/navigation.ts) accepts one trip at a time. The [planner](../src/engine/flight.ts) routes around clearance spheres, samples the curve and eases camera orientation. Nearby turns and apparent growth affect the distribution of time along the path.
5. Cancel restores the departure pose. Skip samples the endpoint. Reduced motion settles immediately. After the destination is drawn, the explorer commits the body link. The selected longitude stays still during inspection.

## Follow a frame

The browser loop supplies elapsed seconds. A game or offline capture tool can instead call `advance(dt)`. Use one clock per engine. The explorer pauses hidden tabs.

The camera pose determines the apparent size of each body. The [sphere pool](../src/engine/geometry.ts) shares nested latitude grids. When resolution doubles, new vertices begin at the midpoint of the corresponding displaced parent edge. They move to their finer surface coordinates as the projected size grows. The same rule runs in reverse on departure. The [frame budget](../src/engine/resolution.ts) responds to sustained slow frames and restores detail gradually. Drawing buffer dimensions still change in steps under sustained load. A separate smoothed scale eases mesh and shader budgets. Resolution changes leave CSS hit coordinates and labels alone.

[Planet construction](../src/engine/planets.ts) combines a preset, overrides and shared textures. The [surface shader](../src/engine/materials/surface.ts) assembles the relevant layers. Light crosses an atmosphere with separate molecular and aerosol profiles. Cloud rays sample density and approximate the light reaching each sample. On approach, the vertex shader concentrates the existing sphere mesh toward the eye and samples a finer height level. Optional rotating rock and ice fields add slopes, color and local shadows. These fine features affect shading. Picking and clearance still use reference spheres. [Compare close views](surfaces/README.md). The star field sits behind the scene, so planets occlude outgoing trails during the reveal.

For ringed worlds a near-field solar depth pass runs before the main draw when its contribution is visible. The [ring renderer](rings/README.md) integrates optical depth along each ray and blends in orbiting particles by their projected footprint. Moon lighting includes a directional contribution based on parent colour, angular size and illuminated phase.

## Resource ownership

| Owner | Lifetime |
| --- | --- |
| Optional mount | Creates its own canvas, observes size and visibility, binds optional controls and publishes navigation events |
| Direct host | Canvas, controls, history, visibility, failure UI and any objects it adds to the scene |
| Engine | Renderer, shared map cache, noise texture, sphere pool and animation loop |
| Body | Material uniforms, tilted group, optional rings, instanced fragments and local shadow target |
| Optional opening | Temporary overlay and expansion progress. The final draw restores normal transforms. |

Abort a pending open when leaving a view. Once mounted, detach listeners and call `dispose()`. The [plain TypeScript example](../examples/mount.ts) connects both lifetimes to one abort signal. The [React host](../src/explorer/mountScene.ts) also handles projected labels, readiness and retry.

Only the selected size of each unique map loads at startup. Adaptive rendering reduces drawing work while the decoded maps remain resident. See the [measurements](v6/README.md) before increasing map resolution or adding many unique worlds.
