# Orbital Space Engine

A real-time planetary renderer built with **TypeScript, Three.js and WebGL 2**. Fly between six worlds, watch sunlight cross the cloud tops, skim the rings of a gas giant or select a crater for a closer look.

**[Launch the live demo](https://orbital.sameer.build/)** · [Start at Halo](https://orbital.sameer.build/#/world/halo) · [Watch the ring pass · 10 s](docs/rings/pass.webm?raw=true)

[Run locally](#run-locally) · [Embed the engine](docs/local-package.md) · [Build a world](#build-a-world) · [Inside the engine](docs/architecture.md) · [Performance](docs/review/README.md)

![Sunrise above Aster. Orange sunlight catches the tops of a cloud bank beneath a thin blue atmospheric limb.](docs/surfaces/sunrise.jpg)

*Low orbit over Aster, rendered in WebGL 2. The images here are captures from the engine and its example explorer.*

Orbital renders the scene on your device. Custom GLSL shaders handle atmospheric scattering, volumetric clouds, terrain relief and ring shadows. The camera plans a clear path to each destination. The [React explorer](src/explorer) adds labels, deep links and a cinematic opening. You can also [embed the engine](docs/local-package.md) in a plain JavaScript or TypeScript app.

**Project status** · [6.1 release candidate](docs/review/README.md) · [MIT license](LICENSE) · [Source guide](docs/code-map.md) · [Contributing](CONTRIBUTING.md)

## Run locally

Use Node.js 24, npm 11 and a WebGL 2 browser. The repository includes all maps. No API keys or backend are needed.

```sh
git clone https://github.com/SAnber15/orbital-space-engine.git
cd orbital-space-engine
npm ci
npm run dev
```

Open the address Vite prints, usually [localhost:5173](http://localhost:5173/). For a lightweight view without WebGL, open [Simple view](http://localhost:5173/?view=simple).

The default graphics setting adapts to the device. Recognized software renderers start in Simple view with the option to try 3D. Try [low quality](http://localhost:5173/?quality=low) to reduce the initial download and rendering cost. [See the startup measurements](docs/review/README.md).

## Explore the system

**Start at Home.** On tall screens, the [portrait view](docs/review/README.md#portrait-opening) frames Halo above Aster’s horizon. Scroll back or pinch to pull away from Aster. Drag to look around. Select a world to see its orbit controls. The **O** shortcut also lets you circle Aster from Home. Press **Home** to restore the opening view.

![The Home view with Halo and its rings highlighted. Lyra’s label sits at the left edge with its distance underneath.](docs/navigation/home.jpg)

Hover over a world, its rings or its name to highlight the object and label together. Each name follows one point above the globe. When that point leaves the screen, the circle becomes an arrow at the edge. A **dashed arrow** beside a nearer world points toward a destination hidden behind it. Both arrows show the distance to the surface. Select either to fly there. [See examples on desktop and mobile](docs/architecture.md#find-a-world).

**Try a descent.** Open **Destinations** and select **Ember**. Scroll or pinch toward the ground. The camera tilts toward the horizon while keeping the same spot centered. Reverse the gesture to pull back, or use the orbit buttons for preset views.

**Visit a landmark.** Gold markers belong to the current world. Select **Atlas Crater** to inspect it, or follow the solid gold arrow to **Umbra Basin** on the far side. The **Landmarks** button lists local sites. From anywhere, expand **3 landmarks** under Ember in **Destinations** to fly directly to a site.

| Ember · wide orbit | Atlas Crater · inspection |
| --- | --- |
| [![Gold surface markers and a far-side arrow around Ember](docs/navigation/landmarks.jpg)](docs/navigation/landmarks.jpg) | [![Close view of the rim of Atlas Crater](docs/navigation/atlas.jpg)](docs/navigation/atlas.jpg) |

[See the angled pass and mobile index](docs/architecture.md#surface-landmarks) · [Configure a landmark](docs/engine.md#add-a-landmark)

**Fly along the rings.** Open **Halo**, drag until the belt is edge-on, then select **Ring pass**. Watch individual pieces of ice drift across the bands. [Watch the approach](docs/rings/pass.webm?raw=true) · [Configure a ring system](docs/rings/README.md)

| Halo · edge-on | Halo · outer stream |
| --- | --- |
| [![The thin ring plane crossing Halo](docs/rings/edge.jpg)](docs/rings/edge.jpg) | [![Ice fragments above the outer bands](docs/rings/pass.jpg)](docs/rings/pass.jpg) |
| **Ember · surface inspection** | **Rime · fractured ice** |
| [![The weathered rim and dark floor of Atlas Crater](docs/surfaces/atlas.jpg)](docs/surfaces/atlas.jpg) | [![Crossing faults and pressure ridges on Rime](docs/surfaces/rime.jpg)](docs/surfaces/rime.jpg) |

[Compare the same locations before and after the terrain update](docs/surfaces/README.md)

<details>
<summary>Controls and accessibility</summary>

| Action | Input |
| --- | --- |
| Look around or orbit | Drag or arrow keys. Hold Shift for larger keyboard steps. |
| Zoom | Wheel, pinch or + / −. Pinching over controls zooms the camera. Ordinary scrolling still moves open lists. |
| Inspect a spot | Double-click, double-tap or press I for the center |
| Highlight a world | Hover over it or its name, or Tab to its marker |
| Choose a destination | Select a body or its label, or press D |
| Inspect a named location | Select a gold marker or choose a site from Landmarks |
| Switch between orbit and free look | O at Home or in wide orbit |
| Skip or cancel travel | S or Escape |
| Return to the system | Home |
| Toggle labels or all controls | L or H |
| Open help and motion settings | ? |

The explorer respects reduced motion, supports keyboard navigation and offers retry or simple view if graphics fail. Each destination has a link such as `/#/world/selene`. Reloading opens wide orbit.

</details>

## How it works

- **One continuous scene.** Four planets and two moons share a coordinate system. A [flight planner](src/engine/flight.ts) curves the camera around nearby bodies and allocates time according to how quickly the destination grows in view.
- **Light at orbital scale.** [GLSL materials](src/engine/materials) integrate atmospheric scattering and cloud density along view rays. Terrain casts local shadows. Moons receive reflected light from their parent. Rings have a dense core, a diffuse dust layer and orbiting fragments that cast shadows.
- **More detail on approach.** Finer meshes start on the previous surface and gradually resolve more relief near the camera. Optional [rock and ice maps](docs/artwork.md) add eroded slopes, pressure ridges and short shadows as you descend.
- **A stable inspection point.** A [ray hit](src/engine/picking.ts) gives the surface direction independently of mesh resolution. The camera moves above it and holds the body's rotation while weather continues.
- **An opening that follows readiness.** The optional [singularity sequence](src/engine/intro.ts) waits for maps and shaders, samples completed GPU frames and adjusts resolution before revealing the configured system. Deep links, added worlds and reduced motion use the same startup path.

The system is fictional. Positions are fixed, separations are compressed and travel is camera choreography. Gravity, landings and orbital mechanics are outside the current model.

## Build a world

Add a definition to the [catalog](src/engine/catalog.ts). This example gives a rocky moon a nearly monochrome surface and removes its atmosphere.

```ts
{
  id: "vesper",
  name: "Vesper",
  parentId: "lyra",
  center: [-215, 74, 28],
  radius: 1.7,
  approach: [-0.94, 0.29, 0.06],
  surface: "ember",
  features: {
    atmosphere: false, saturation: 0.1, relief: 1.3,
    microRelief: "/art/rock-relief.webp",
  },
}
```

One unit is 1,000 km. Coordinates are absolute. Omit `parentId` for a planet. The picker, opening, flight planner and direct links all read the catalog. Try the separate [Frost example](examples/frost.ts) at [the development lab](http://localhost:5173/?system=lab#/world/frost) to see ice, weather and rings combined.

| To change… | Start with… |
| --- | --- |
| Planets, moons, sizes and positions | [World catalog](src/engine/catalog.ts) |
| Named surface locations | [Landmark coordinates](docs/engine.md#add-a-landmark) · [Ember example](src/engine/catalog.ts) |
| Atmosphere, terrain, clouds and rings | [Layer reference](docs/engine.md#planet-features) |
| Ring thickness, composition, bands and motion | [Ring guide](docs/rings/README.md) · [Defaults](src/engine/ringSettings.ts) |
| Travel speed, zoom and framing | [Camera settings](src/engine/cameraSettings.ts) |
| Startup messages and portrait Home framing | [First-paint copy](index.html) · [Portrait camera in the catalog](src/engine/catalog.ts) · [Tuning guide](docs/engine.md#optional-startup-sequence) |
| Input, opening and rendering budgets | [Engine settings](src/engine/settings.ts) · [Graphics profiles](src/engine/quality.ts) |
| World labels and hover feedback | [Projection](src/engine/markers.ts) · [Placement](src/explorer/markerLayout.ts) · [Transitions](src/explorer/markerLabels.ts) · [Highlight handling](src/explorer/highlight.ts) |
| The interface or an individual shader | [Code map](docs/code-map.md) |

## Use the renderer in another project

Build a local package with `npm run build:engine` and `npm pack ./dist-engine --offline`. Install the archive alongside Three.js and serve its art directory. Give the container a height, then mount the engine in your app.

```ts
import { createOrbitalEngine } from "orbital-space-engine";

const space = await createOrbitalEngine({
  container: document.querySelector<HTMLElement>("#universe")!,
  interface: true,
});

space.on("landmarkSelected", site => console.log(site.name));
space.visitLandmark("ember", "atlas");
// Call space.dispose() when leaving the view.
```

Set `interface: false` to supply your own controls and content. For a custom simulation clock, use the lower-level renderer directly.

[Installation and events](docs/local-package.md) · [Two-file browser example](examples/embedded) · [Custom canvas host](examples/mount.ts) · [Public exports](src/engine/index.ts)

## Measurements

The [6.1 review](docs/review/README.md) covers cold startup, graphics budgets, mobile captures and the independent package install. The compact maps reduce estimated RGBA8 texture storage with mipmaps from **136.6 MiB to 34.2 MiB** for the included worlds. Actual GPU memory depends on the driver and other buffers.

See the [terrain update comparison](docs/surfaces/README.md) for render timings and map sizes. The following measurements are from v6.

In a local Chrome run on an Apple M1 Pro, two transfers took **3.008 s** and **3.015 s**. Two local moves took **1.503 s** and **1.507 s**. Both durations are configurable per host.

When frame intervals grow, the engine reduces drawing resolution, mesh detail and shader samples. In a controlled comparison of the same sunrise, submitted geometry fell from **318,820 to 66,340 triangles**. The comparison used simulated slow frames. Physical phone performance remains unmeasured.

[Side-by-side captures, test conditions and raw results](docs/v6/README.md)

## Project notes

- [Watch the v6 walkthrough](docs/v6/flight.webm?raw=true)
- [Contributing and running checks](CONTRIBUTING.md)
- [How the artwork is generated](docs/artwork.md)
- [Milestones and source history](docs/history.md)
- [Possible future work](docs/future-features.md)

Created by **Sameer Anber**. Original code and artwork are available under the [MIT license](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md).
