# Close views

Select **Ember → Atlas Crater**, then zoom in to the limit. The dark floor stays relatively smooth. Sunlight picks out slumped walls, impact debris and smaller pits along the rim. On Rime, long fractures cross older ridges and patches of frost.

| Earlier renderer | Current renderer |
| --- | --- |
| [![Atlas Crater with a smooth rim](atlas-before.jpg)](atlas-before.jpg) | [![Atlas Crater with eroded walls and local shadows](atlas.jpg)](atlas.jpg) |
| [![Rime with faint streaks](rime-before.jpg)](rime-before.jpg) | [![Pressure ridges and crossing ice faults on Rime](rime.jpg)](rime.jpg) |

These are matching Chrome captures from optimized local builds at 1280 × 800, device scale 1, with reduced motion. The earlier build is [ec492f6](https://github.com/SAnber15/orbital-space-engine/commit/ec492f65dd4c073d4df1a8e583a4993d7808b380). The captures hide controls and keyboard outlines. To repeat the Rime view, open Rime, choose **Low orbit**, press **I** to inspect the center and zoom in fully.

| Aster · low orbit | Halo · ring pass |
| --- | --- |
| [![Sunlit cloud tops at the edge of night](sunrise.jpg)](sunrise.jpg) | [![Ice fragments against the rings and cloud bands](rings.jpg)](rings.jpg) |

## What changes on approach

- **Geometry.** The [vertex shader](../../src/engine/materials/air.ts) shifts existing sphere vertices toward the camera and samples a finer level of the displacement map. Broad ridges can change the horizon.
- **Local relief.** The optional [rock and ice fields](../artwork.md#close-terrain) rotate with the surface. Their slopes, heights and shadows blend away with distance. The finest cracks and rubble affect shading. They have no collision geometry.
- **Weather and water.** Smaller lobes break up dense cloud tops. The renderer spends extra samples on short shadows in overhead sunlight. Narrow cirrus streaks, coastal shallows and wind-dependent glint add detail between cloud banks.
- **Rings and gas.** Sheared streamers cross the bands. Fine ring divisions affect both transparency and the shadow on the globe. Nearby fragments retain broken silhouettes under softer lighting.

The two new maps total **816,712 bytes** on disk. The demo loads each once at startup. At RGBA8 with a full mip chain, the pair would occupy about **2.67 MiB** of texture storage. Actual allocation depends on the browser and driver. The maps repeat and the worlds remain fictional.

## Local checks

`npm run test:engine` compares a 96 × 96 center patch of the same rocky world with the optional field enabled and disabled. In Chrome the mean absolute red-channel difference on a 0–255 scale was zero in wide orbit and 16.95 at maximum zoom. This checks distance filtering. Visual quality still needs human review.

One paired run produced the following times in milliseconds. Results varied between runs, especially on Ember. A single paired run cannot establish a speedup or guarantee a frame rate.

| View | Earlier median | Current median | Current 95th percentile |
| --- | ---: | ---: | ---: |
| Home | 10.3 | 12.0 | 12.5 |
| Aster low orbit | 19.1 | 19.8 | 22.4 |
| Atlas Crater at maximum zoom | 13.9 | 10.4 | 14.7 |
| Rime low orbit | 8.7 | 9.4 | 14.8 |
| Halo ring pass | 4.1 | 3.7 | 7.9 |

The timing sample used headless Chrome 158 on an Apple M1 Pro through ANGLE Metal. Each local development build drew into a 1280 × 800 WebGL buffer at full quality. The host called `advance(1 / 60)` and read one pixel synchronously after each frame. Each view had 24 warmup frames followed by 60 timed draws. These timings include the GPU wait and readback. They exclude the explorer interface, browser presentation and automatic resolution changes. Expect variation with load and hardware. Physical phone performance remains unmeasured.
