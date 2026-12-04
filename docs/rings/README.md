# Flying along Halo’s rings

[Watch the 10-second approach](pass.webm?raw=true) · [Open Halo locally](http://localhost:5173/#/world/halo)

Drag in wide orbit until the ring becomes a thin line across the globe. Continue past the plane to see its opposite face. Choose **Ring pass** to skim the outer stream. Drag to look along the belt, or zoom in to see the gaps between bands.

| Wide orbit | Exactly in the ring plane |
| --- | --- |
| [![Halo with the illuminated face of the rings in view](wide.jpg)](wide.jpg) | [![The ring remains visible as a narrow diagonal across Halo](edge.jpg)](edge.jpg) |
| **Ring pass** | **Closer view** |
| [![Nearby ice fragments above the outer bands](pass.jpg)](pass.jpg) | [![Shadows and gaps between individual bands](close.jpg)](close.jpg) |

## Give any world rings

Set `features.rings` in the [catalog](../../src/engine/catalog.ts). Use `true` for the defaults, `false` to remove the belt, or supply just the fields you want to change. For example, this builds a narrower rocky belt with a slower drift.

```ts
features: {
  rings: {
    innerRadius: 1.32,
    outerRadius: 1.64,
    composition: "rock",
    thickness: 0.005,
    rotationSpeed: -0.001,
    debris: false,
  },
}
```

![Ember with a custom rocky belt and individual fragments disabled](rock-example.jpg)

This capture uses a temporary catalog containing only Ember with the settings above. The shipped Ember stays ring-free.

The package exports `RingSettings` and [`ringDefaults`](../../src/engine/ringSettings.ts). The engine validates each definition when the system opens. Leave enough space around the planet for the new flight envelope.

| Setting | Default | Meaning |
| --- | --- | --- |
| `innerRadius`, `outerRadius` | 1.17, 1.79 | Distances from the center in planet radii. Start at 1.07 or above, span at least 0.05 and end at 4 or below. |
| `thickness` | 0.0036 | Nominal full depth of the dense core in planet radii, from 0.0001 to 0.05. The dust skirt extends farther. |
| `density` | 1 | Optical depth multiplier, from 0.01 to 4. |
| `composition` | `"ice"` | Choose `"ice"`, `"mixed"` or `"rock"` for colour and light response. |
| `particleScale` | 1 | Fragment size multiplier, from 0.1 to 2. |
| `bandVariation` | 1 | Contrast of divisions, from 0 to 2. |
| `dustDensity` | 0.22 | Diffuse dust strength, from 0 to 2. Zero also hides the fine motes. |
| `rotationSpeed` | 0.002 | Radians per second at the outer edge, from −0.1 to 0.1. Negative reverses travel. Zero freezes orbital motion and tumble. |
| `debris` | `true` | Set to `false` to draw only the volume and skip the local fragment shadow map. |
| `map` | `"/art/rings.webp"` | A horizontal radial profile. Red gives optical depth from the inner edge at left to the outer edge at right. Paint dark gaps for separate bands. A custom gas preset can also inherit its detail map. |

## How the transition works

1. The [volume shader](../../src/engine/materials/rings.ts) follows the viewing ray through a dense midplane and a thinner dust skirt. It integrates the near and far arcs separately and stops at the planet. A narrow belt spreads over the pixel footprint at long range. The same radial profile casts the shadow on the planet.
2. The [particle field](../../src/engine/ringField.ts) seeds 9,750 mesh instances and 52,000 small camera-facing motes per enabled belt. These are possible particles across the entire circumference. Local density, projected size and viewing distance determine how many contribute to the frame. Reversing a zoom reveals the same population. Moving particles continue along their orbits.
3. The [fragment shaders](../../src/engine/materials/ringParticles.ts) rotate inner material faster, tumble larger pieces and approximate light passing through ice. A nearby 768 × 768 solar depth map lets larger pieces shade one another and the belt. Its influence fades with distance, at the map boundary and under sustained frame pressure.
4. The [camera](../../src/engine/views.ts) frames the configured belt and approaches a sparse stream just outside the dense outer edge. The pass keeps the limb in frame on narrow screens. The [picker](../../src/engine/ringVolume.ts) tests both faces and the edges, leaving the central hole open.

Thickness, fragment size, separation and speed are exaggerated for visibility. The dense belt uses integrated light, and close fragments fade before intersecting the camera. The simulation has no fragment collisions, gravitational interactions or individual fragment selection. Picking treats the annulus as a single destination, including thin internal divisions. Reduced motion freezes automatic drift and tumble.

## Review conditions

The four opening stills and the rocky example use the engine directly with reduced motion, at 1280 × 800 and device scale 1 in Chrome 158 on an Apple M1 Pro. The video uses the same local renderer without controls. A scripted tilt crosses the plane, then the normal Ring pass flight and drift take over. The recording advances the simulation at 30 fixed steps per second. Playback speed does not measure live frame rate.

In a separate check, disabling the local shadow contribution in the same Ring pass view brightened 16,325 pixels by at least two red-channel levels.

The [browser regression](../../tests/rings.spec.ts) checks pixels just above, on and below the plane, tests picking, crosses the former four-radius cutoff and checks motion and pause. The [unit checks](../../src/engine/rings.test.ts) cover custom dimensions, clearance, repeatable orbits, reflected light and mesh transitions.

### Motion and cost

A separate Chrome sweep drew 121 views at 800 × 500, with motion frozen and the camera moving from 4.06 to 3.94 radii in steps of 0.001. At the old cutoff, consecutive images changed by **0.152** on average per RGB channel (0–255). The mean across the sweep was also **0.152**, with a maximum of **0.164**. This checks that specific approach for a discontinuity.

| View | Median draw | 95th percentile |
| --- | ---: | ---: |
| Wide orbit | 5.2 ms | 6.9 ms |
| Edge-on | 3.1 ms | 3.8 ms |
| Ring pass | 6.3 ms | 7.2 ms |

These measurements used the local development renderer in headless Chrome 158 on Apple M1 Pro through ANGLE Metal, at 1280 × 800 and full detail. Each fixed view had 24 warmup draws and 60 timed redraws with a synchronous one-pixel readback. Timings include the GPU wait and exclude the explorer UI, startup and browser presentation. Physical phone performance remains unmeasured.

With simulated 80 ms animation callbacks, the drawing buffer stepped from 1280 to 960 to 640 pixels wide and local fragment shadows faded out. After sustained 16 ms callbacks the buffer returned to 1280 pixels and the shadow weight recovered above 0.99.

The optimized explorer was also checked in Chrome at 1440 × 900 and in WebKit touch emulation at 390 × 844 and 320 × 568. The 15 sampled screens had no axe violations.

<img src="phone.jpg" width="260" alt="Portrait ring pass with Halo on the left, ice above the belt and navigation controls around the edges">

### Reproduce the captures

To reproduce the four engine stills, start `npm run dev` and run `node scripts/ring-review.mjs` in a second terminal. Set `BASE_URL` if using another port, `PW_CHANNEL=chrome` for installed Chrome and `REVIEW_DIR` for another output folder. Set `FFMPEG` to a VP9-capable executable to also regenerate the video.
