# Using Orbital

The engine lives in [src/engine](../src/engine). It needs a browser canvas, WebGL 2, Three.js and the configured image URLs. No React, router, service or game rules are required. The [explorer](../src/explorer/Explorer.tsx) is one host. A [browser test](../tests/explorer.spec.ts) uses an empty page, an extra body and its own clock.

## Optional startup sequence

The explorer draws the initial point, inward spiral and flash on a temporary transparent canvas. The outgoing streaks belong to the stars in the 3D sky. Planet surfaces block them and translucent rings filter them. The lighter presentation omits outgoing streaks because it has no separate depth information. During release, the same clock drives the real 3D renderer. The package exposes it separately as `orbital-space-engine/intro`. Importing the renderer alone adds no delay or startup UI. See the [integration notes](local-package.md#optional-opening).

The [defaults](../src/engine/settings.ts) enable the sequence on every full visit, permit Skip and set `minimumDuration` to five seconds. Override these in [Opening.tsx](../src/explorer/Opening.tsx). Setting `playOnEveryVisit` to false remembers the first start in local storage where available. Returning to 3D and retrying always bypass the opening. The browser motion preference takes priority. The host keeps navigation inactive until the animation ends or is bypassed and a frame exists.

The host prepares shaders in batches, uploads maps between paints and warms a representative expansion when needed. A WebGL fence confirms the requested frame has finished. A resize or new link during preparation triggers another draw. The opening can hold on the pulsing point while that happens. The flash has its own short CSS fade. Skip bypasses the animation while preserving the readiness check.

**Change the messages** in [index.html](../index.html). The first HTML and the React header share the same styles and copy. Edit the name in `.brand` and the path in `#orbital-mark` to change both headers. Edit the text of `.opening-status` for the loading message and its `data-entering` attribute for the ready message. Add `hidden` to that span to suppress both visually while keeping the accessible announcement in React. The name stays in place as the status fades during expansion.

**Tune startup cost** in [settings.ts](../src/engine/settings.ts). When the opening is active, the explorer excludes the first draw and measures three further GPU completions. Their median includes display scheduling. Above 46 ms it starts at 75% linear resolution, above 92 ms at 50%. It adjusts geometric detail and waits for the resized frame before releasing the pulse. The normal adaptive loop can recover detail during exploration. This keeps the selected map set and avoids downloading it again.

The low profile and draws with a median above 95 ms use a full-screen fade and camera easing on the prepared image. The edges stay covered throughout. Other visits use live 3D expansion. Change the cutoff with `slowDrawMs` in [Opening.tsx](../src/explorer/Opening.tsx). The map batch has a 30 second deadline. Graphics preparation has its own 30 seconds of visible time. Failures offer Retry and Simple view. Later frame times still depend on the device.

The renderer reads the current camera and all configured body groups on each expansion draw. It interpolates each bearing from the forward axis toward the destination direction, including bodies that finish behind the viewer. Distance and apparent size affect pacing. Whole groups move together. The camera approaches along its view axis, so a linked orbit and a rotated portrait view work without special choreography. Each draw restores the camera and group transforms even on error. A final progress value of one resumes normal drawing, labels and picking.

The sky shader moves the existing star catalogue outward and widens the field sampled from the sky map. The sun travels with the sky. Lighting and eclipses use the settled system as a reference. This is a cinematic effect with compressed scale and possible temporary overlaps. It simulates no physical formation, gravity or collision history.

## Mount in another host

Start with [createOrbitalEngine](local-package.md) for an independent mount, events and optional navigation. The following example shows direct control of an existing canvas.

The [plain TypeScript example](../examples/mount.ts) opens the renderer, binds pointer input, observes the canvas size, follows the motion preference and pauses hidden tabs. A [browser test](../tests/embed.spec.ts) runs it in a blank document. For a separate project, follow the [package instructions](local-package.md).

Give the canvas a CSS size and `touch-action: none`. From a module beside the example, call the helper with a canvas and an abort signal.

```ts
import { mount } from "./mount";

const controller = new AbortController();
const canvas = document.querySelector("canvas")!;
const engine = await mount(canvas, controller.signal, console.error);
engine.travel("halo");

// When the host leaves this view, call controller.abort().
```

Catch startup errors in the host. Expose keyboard alternatives and a fallback when graphics are unavailable. The [explorer](../src/explorer/Explorer.tsx) demonstrates both.

## Change travel speed

Edit `travelSettings` in [cameraSettings.ts](../src/engine/cameraSettings.ts) for project defaults. The [settings entry](../src/engine/settings.ts) and public package export the same values. Supply positive seconds. Shorter times mean faster movement. Override either duration when opening an instance.

```ts
const engine = await SpaceEngine.open(canvas, system, signal, {}, {
  travel: { transferSeconds: 4, localSeconds: 2 },
});
```

The defaults are 3 seconds between different bodies or Home and 1.5 seconds for a view change on the same body. Direct links open immediately. The browser host pauses hidden tabs. Rendering stalls can skip intermediate frames. Independent callers can pass the same partial durations to `new Navigation(system, aspect, overrides)`. The opening clock is separate.

## Camera range and Home

Set optional `portraitHome` in the [system catalog](../src/engine/catalog.ts) to compose a separate tall-screen Home. Its `radial` vector points from the Home orbit center toward the camera, `facing` sets the view direction and `bankDegrees` sets the roll. The camera moves along the same altitude and blends the two shots as width divided by height goes from 1 to 0.55. The sample places Halo above Aster’s limb. Worlds stay in their original positions. Systems without the field retain automatic banking. A distant Home without an orbital anchor only changes orientation and lens.

Home keeps its configured pose and `nav.active === null`. The engine chooses the nearest surface whose safe orbit range contains the Home eye. In the example this is Aster. Read `nav.pivot` to find the body available for orbit controls. A distant Home without a pivot retains optical zoom.

Free look and orbit share the same distance limits, including clearance for nearby moons and rings. Zoom moves the camera first and adjusts the lens at the limits. Pulling back from a horizon follows the original sightline so the globe comes into frame. Switching to orbit aims at the pivot. Use `snap(null)` to reset Home immediately.

For an active world, zoom slows near the surface. In orbit, [approachSurface](../src/engine/views.ts) derives the pitch from the centered pose on each frame. Reversing the zoom retraces that path. Ringed worlds skip the pitch. Free look retains the chosen bearing. Orbit shortcuts still use planned flights.

Tune the continuous approach in [cameraSettings.ts](../src/engine/cameraSettings.ts). `zoomOriginRadii` controls near-ground sensitivity. `tiltStart` sets the start of the pitch above the safe minimum radius. `horizonFraction` controls the final angle. Keep `lowExit` slightly larger than `lowEnter` to avoid repeated mode changes near the boundary. These thresholds are distances above the safe minimum, measured in body radii. `nav.low` follows altitude during manual zoom.

## Add a landmark

Add an optional `landmarks` array to any body in the [catalog](../src/engine/catalog.ts). Remove an entry to remove its pin and both menu entries.

```ts
landmarks: [
  { id: "atlas", name: "Atlas Crater", latitude: 8.66, longitude: 15.2 },
]
```

IDs must be unique within a body. Use lowercase letters, digits and hyphens, starting with a letter. Latitude spans −90 to 90 degrees, positive north. Longitude spans −180 to 180 degrees, increasing to the right from the left seam of the terrain image. For a map point at fractions `u, v` from the top left, use `90 - 180 * v` for latitude and `360 * u` for longitude, subtracting 360 if the result exceeds 180.

[Landmark projection](../src/engine/landmarks.ts) inverts the surface shader's current spin and applies the same axial tilt. It samples the existing displacement map at load time to approximate pin height. Horizon visibility uses the reference sphere. Small ridges, polar blending, clouds and transparent rings can differ from this approximation.

Call `engine.visitLandmark("ember", "atlas")` from any view. It returns false for an unknown site or a busy camera. It shares the inspection flight, Skip, Cancel and reduced-motion behavior. On arrival, `nav.landmark` is the site ID. Changing world, recentering, inspecting unnamed ground or zooming out of low orbit clears the selection. The arrival callback still receives the body ID.

`frame.landmarks` maps local IDs to markers while visiting a world. It is empty at Home and during travel. For sites, `km` measures distance to the surface point. An obstruction identifies the host globe when the site lies beyond the horizon. With no visible rim, use the supplied edge bearing along the surface. The [explorer](../src/explorer/Landmarks.tsx) provides an index and keeps the names out of the rendering code.

## Markers and highlighting

Read each entry of `frame.markers` in the order below. The engine supplies a suggested icon position `x, y` in canvas-relative CSS pixels. The distance `km` runs from the camera to the reference surface. Arrow bearings are clockwise radians from screen right.

| First matching condition | Suggested display |
| --- | --- |
| `marker.obstruction` | Draw a dashed arrow pointing toward the hidden world. Show its name and distance. |
| `marker.visible` | Draw a circle and name above the globe. This flag tracks the label anchor. |
| `marker.bearing !== undefined` | Draw an arrow at the viewport edge with the name and distance. Part of the globe may still be on screen. |

The [projection](../src/engine/markers.ts) follows the upper tangent of the reference sphere with a 22 CSS pixel gap. Orbit, zoom and camera rotation all use this same anchor. Hosts can use `bearing` directly for either arrow.

A nearer reference sphere can cover the projected center or the anchor icon before the last crescent disappears. Either triggers the dashed arrow. When both center and anchor are outside the frame, the usual edge arrow applies. Rings, atmosphere and terrain relief are excluded. A host can also pass a CSS pixel rectangle to `marker.obstructionAt?.(box)` to check its text placement. The explorer tries the other side of the icon before moving the label to the rim.

For a custom layout, `obstruction.id` identifies the nearest covering world. `target` gives the projected hidden center, clamped to the frame. Optional `center` gives the blocker's center when in view. Each `rim` sample supplies a visible tangent point `x, y` and an outward unit normal `nx, ny`. Place the label outside that tangent and aim the arrow from its final location toward `target`. An empty rim calls for an edge placement.

The explorer separates [placement](../src/explorer/markerLayout.ts) from [motion and accessible text](../src/explorer/markerLabels.ts). It reserves room for controls, then places ordinary labels, blocked labels and edge arrows in that order. The destination picker remains available if a label cannot fit.

Call `engine.highlight(engine.pick(event.clientX, event.clientY))` for a pointer over the canvas, or pass a body ID from your own label. Call `engine.highlight(null)` to clear. The effect uses the existing surface and ring materials and requests a redraw. The [explorer adapter](../src/explorer/highlight.ts) also handles keyboard focus and clears feedback during gestures and travel.

## Inspect a surface

`surfaceAt(clientX, clientY)` returns the nearest reference globe hit or null. Pass its ID and outward world direction to `inspect`. The camera looks down on the selected area and holds surface rotation there while cloud motion continues. A ringed body uses a longer lens from outside the dense belt. Skip, Cancel and reduced motion follow the ordinary travel path. The URL records the body. Reload restores wide orbit. A click on a ring can select the body, but only a globe hit has a surface direction. The mathematical sphere ignores small height offsets at ridges.

Supply the optional fifth callback to `bindInput` to distinguish double taps and double clicks. With it, a single canvas pick waits up to 300 ms for a second tap. Labels and picker buttons remain immediate. Without it, the four-argument API still picks immediately.

## Ownership and timing

- Use `play()` and `pause()` for the browser loop. For a game loop, omit `play()` and call `advance(deltaSeconds)` once per frame with a nonnegative step. This updates the camera, draws the scene and delivers events. Only run one clock. In manual mode handle thrown rendering errors in the host.
- `scene` is a Three.js scene. Attach host objects there and dispose their resources yourself. The engine writes `camera` every frame. The authored shaders use their own sunlight model. Match that direction when lighting new meshes. Picking and path clearance cover configured bodies only.
- `travel(id)` flies to orbit. `travel(id, true)` flies to the close pass. `travel(null)` goes home. A second request during a flight returns false. `skip()` finishes, `cancel()` restores the source view and `snap(id)` changes location immediately without an arrival event. Use valid IDs. Commit history on `arrived` after rendering.
- `nav.rotate(dx, dy)` accepts radians. `nav.zoom(logFactor)` accepts a signed logarithmic step. `nav.setMode("look" | "orbit")` switches between turning in place and circling the pivot. Call `invalidate()` after direct input or scene edits so an idle reduced-motion view redraws. `setReduced(true)` settles active travel and freezes autonomous movement.
- `progress(loaded, total)` counts decoded unique maps. `frame(state)` provides projected CSS pixel positions relative to the canvas, visibility, distance to surface, altitude and flight progress. The engine reuses the frame and markers. Copy values you retain. `pick` takes viewport client coordinates and returns the hit body ID or null.
- The [graphics profile](review/README.md) sets the initial map, geometry and pixel budgets. High caps density at 1.8 and the drawing buffer at 3.6 million pixels. Sustained slow callbacks can reduce both dimensions to 75% and then 50%. Fast intervals gradually restore detail. CSS layout and picking stay at the same scale. The [geometry pool](../src/engine/geometry.ts) reuses spheres by resolution. Projected size and render scale select mesh detail and shader sampling. `renderStats` reports scale, triangles and calls from the last main draw. The optional ring shadow pass is separate. Manual stepping and reduced motion use the selected profile’s buffer cap.
- Opening validates the system and loads its maps together. A failed request cancels its siblings. Call `await engine.prepare(signal)` before reporting readiness. On context loss, dispose, offer a fresh canvas and reopen or provide a simple alternative. The supplied UI also handles deep links and history outside the engine.

## Add a world

Add this entry to `system.bodies` in [catalog.ts](../src/engine/catalog.ts). Refresh and use Destinations or `/#/world/vesper`. Remove the entry and refresh to reverse it. An unrecognized link opens the system view.

```ts
{
  id: "vesper",
  name: "Vesper",
  parentId: "lyra",
  features: { atmosphere: false, saturation: 0.1, relief: 1.3 },
  surface: "ember",
  center: [-215, 74, 28],
  radius: 1.7,
  approach: [-0.94, 0.29, 0.06],
}
```

IDs start with a lowercase letter and use lowercase letters, digits and hyphens. Give each body a unique ID, positive radius and nonzero outward arrival direction. Positions are right-handed, Y up. One unit is 1,000 km. Keep Home and inspection paths clear of neighbors. Validation rejects overlaps and navigation checks available orbit space. Inspect new routes at wide and tall aspects. Treat the system as fixed for one engine instance and reopen to change the catalog.

Leave out `parentId` for a planet. It describes a moon relationship for the picker and scale readout. Centers remain fixed and absolute. Parent IDs must exist and form no cycles. Remove or reassign moons before removing their parent. Use a body-level `thumbnail` URL to customize the picker without replacing surface maps.

The presets are `ocean`, `ringed`, `ember` and `ice`. Each supplies shaders, a close view and default maps. Override images with `maps: { terrain, detail, thumbnail }` using local URLs. The thumbnail is optional. Match the [generator](../src/scene/art/generate.py) and [surface shader](../src/engine/materials/surface.ts). Terrain is a longitude-wrapped color map. Ocean detail uses red for land, green for weather and blue for relief. Rocky and icy shading use blue relief. Ring detail is a radial strip with density in red. The system sky is directional. The visible sun is a light source and cannot be visited.

## Planet features

Start from a surface preset and override only the layers you need in `features`. See [Frost](../examples/frost.ts), [feature resolution](../src/engine/features.ts) and the [development example](http://127.0.0.1:5173/?system=lab#/world/frost). Remove the query to restore the six standard bodies. Each body can have its own map URLs and layer settings. The engine shares maps by URL.

| Option | Meaning |
| --- | --- |
| `surface` on the body | `ocean`, `ember`, `ice` or `ringed`. The last name preserves the v3 banded gas preset. Set `features.rings: false` for a bare gas giant. |
| `atmosphere` | Boolean or partial object. Set RGB molecular optical `depth`, `aerosol` depth and fractional scale `height` (0.0003–0.008). Densities are artistic controls. |
| `clouds` | Boolean or partial object. Requires atmosphere. Defaults on for ocean. Choose `coverage` (0–1 weather threshold control), `density` (0.1–3), `height` (0.001–0.015 radii to the top) and `map` (green channel). Custom non-ocean weather defaults to the ocean weather map. |
| `rings` | Boolean or partial object. Configure [radii, thickness, composition, density, motion and fragments](rings/README.md). The camera and flight envelope adapt to the belt on any surface. |
| `microRelief` | Optional repeating slope and height map for solid surfaces. Use `"/art/rock-relief.webp"` or `"/art/ice-relief.webp"`. Omit it to skip the extra map. Zero relief also skips it. See [encoding](artwork.md). |
| `relief` | 0–2. Scales displacement and relief shading. Zero gives a smooth silhouette. Gas uses zero. |
| `saturation` | 0 for grayscale through 1 for the original surface color, before tint. |
| `tint` | Linear RGB multipliers, each 0–4, applied beneath optional weather. |
| `inclination`, `tilt` | X and Z angles in radians in Three.js ZXY order, shared by rings and camera. |
| `longitude`, `spin` | Initial sampling angle in radians and angular speed in radians per second. Negative speed reverses rotation. |

Use `false` to remove a layer or `true` to enable its defaults. For example, a bare rocky moon can use `features: { atmosphere: false, relief: 1.3 }`. Disabling atmosphere also disables inherited ocean weather. Explicit clouds without atmosphere are rejected. Keep custom image URLs available to the browser and use a separate texture for radial ring data. A custom gas body can still supply the legacy ring strip in `maps.detail`.

The engine validates input, resolves the map set and creates one material combination per body at open. Camera clearance and close framing follow the resolved rings. Thumbnails are simple preset illustrations. Supply a matching custom thumbnail for a mixed world when needed.

## Rendering and flight

Aster integrates cloud density along view rays and samples toward the light for self-shadowing and ground shadows. The same density field extends above the silhouette. Sunlit close views resolve smaller lobes and channels between cloud tops. Thin cirrus moves separately. Rocky and icy bodies displace mesh vertices with the height map, then shade finer features and sample the local terrain horizon. The mesh concentrates existing vertices on the near hemisphere during approach. Smaller features fade by projected pixel size. Gas belts include a sheared oval storm and narrow streamers. Ringlets share their optical depth with the shadow on the planet. The [ring pass](rings/README.md) moves through sparse debris outside the dense core. Moons receive an approximation of light reflected by the parent. The sky responds to bright bodies and glare. Other bodies can cast a penumbra across a surface. This uses a finite apparent sun and fixed positions.

Flights use the [two adjustable durations](#change-travel-speed). Both lens axes have limits. Wide orbits use available distance and portrait framing to fit the subject. Perspective still stretches shapes near frame edges. Curved paths spend time according to apparent growth, turn and nearby clearance. The camera tracks slightly behind the turn, limits lens changes and eases into drift. Cancel restores the source pose. Skip and reduced motion remain available.

## Limits and next work

This is a single bounded system with fixed body centers, spinning surfaces, a distant sky and time-compressed flights. Aster measures 6,371 km in radius and Halo 51,000 km. Separations, debris sizes, drift and lighting are art-directed. The camera stays outside the surfaces. There is no gravitational simulation, surface collision for game actors, terrain streaming, floating origin or arbitrary astronomical scale support.

For greater realism, compare a low pass with reference footage, stream sharper near-surface geometry, refine multiple scattering and measure sustained frame times on a physical phone. Profile memory before loading more full-resolution maps. Larger moving systems will also need time-dependent positions, camera-relative coordinates and streaming.
