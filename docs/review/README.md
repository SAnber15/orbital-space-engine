# Orbital 6.1 release review

Start the [explorer](../../README.md#run-locally) or [embed the engine](../local-package.md). The candidate adds a GPU readiness check, smaller device budgets, smoother interrupted orbit framing and a framework-free integration API.

![The configured worlds expanding out of the opening](reveal.jpg)

The release scene above and the Halo pass below are local Chrome captures at 1440 × 900. The reveal uses live expansion. The ring pass uses reduced motion.

## Portrait opening

| Waiting for graphics | Entering the system | Home |
| --- | --- | --- |
| ![The charging singularity with Loading universe beside Orbital](portrait-hold.jpg) | ![The full-width reveal with Entering universe beside Orbital](portrait-reveal.jpg) | ![Halo above the near-horizontal limb of Aster](portrait-home.jpg) |

These frames come from the optimized local build in WebKit 27.2 with touch emulation at 390 × 844 CSS pixels, DPR 2, normal motion and low quality. One texture request was deliberately delayed by 6.1 seconds. The logo kept the same position. The prepared image filled the frame throughout the reveal. The [opening guide](../engine.md#optional-startup-sequence) explains how to change the messages and tune the graphics budget.

## First visits

The opening spends at least five seconds charging, then contracts and expands for roughly another three seconds. Slow visits hold the pulsing point until the requested view is ready. The large flash only starts after preparation. Skip bypasses the presentation and keeps the readiness check. Reduced motion goes directly to the requested view once ready.

| Production preview | Desktop | Constrained simulation |
| --- | ---: | ---: |
| CSS viewport | 1440 × 900 | 390 × 844 |
| Device pixel ratio | 1 | 2 |
| Automatic profile | High | Low |
| Resource transfer | 4.29 MB | 2.42 MB |
| Start of expansion | 5.30 s | 8.52 s |
| Controls available | 8.30 s | 11.52 s |
| Longest animation callback gap during expansion | 50 ms | 17 ms |
| Longest callback gap during preparation | 100 ms | 200 ms |

[Raw timing samples](startup-portrait.json) cover one run per column on an Apple M1 Pro, Chrome 158 via Playwright, local production preview, fresh browser profiles, HTTP cache disabled and GPU shader disk cache disabled. The constrained run used a touch viewport, two reported logical processors, 4× CPU throttling, 100 ms configured latency and 3 Mbps download. Both used the same Metal GPU. Times are relative to navigation. Resource transfer sums browser resource entries, excluding the HTML document. Callback intervals can miss compositor stalls. These are observations on one machine.

The desktop drawing buffer measured 1080 × 675 shortly after arrival, and the constrained buffer measured 390 × 844. The adaptive scale can change again during use. The [earlier samples](startup.json) predate the startup probe.

With one map deliberately held for 5.15 seconds on desktop, the longest observed animation callback gap fell from 667 ms on `3becf0a` to 83 ms during preparation. The original indefinite stall was not reproduced. Tests independently hold and fail GPU completion to exercise the gate, Skip and retry.

Reproduce the two standard cases with `PW_CHANNEL=chrome npm run review:startup` on an accelerated machine. Localhost, throttling and viewport emulation cannot establish physical phone performance.

## Graphics budgets

| Profile | Map set | Pixel ceiling | DPR ceiling | Stars | Ring population |
| --- | --- | ---: | ---: | ---: | ---: |
| High | Full | 3,600,000 | 1.8 | 72,000 | 100% |
| Medium | Compact | 1,600,000 | 1.5 | 54,000 | 60% |
| Low | Compact | 850,000 | 1 | 36,000 | 32% |

Auto uses Low when the browser reports data saving, at most 4 GB of device memory or at most four logical processors. A coarse primary pointer or up to six logical processors otherwise selects Medium. Remaining devices start at High. These are hints. Every profile can reduce drawing resolution as frame times rise. Override with `?quality=low`, `?quality=medium`, `?quality=high` or the host’s `quality` option.

The ten smaller maps and unchanged ring strip need an estimated **34.2 MiB** at RGBA8 with full mip chains. The full set needs **136.6 MiB** by the same calculation. These figures exclude CPU copies, render targets, geometry, driver overhead and other textures. Actual memory use was not measured. Low also omits multisampling on a new low-profile context, reduces cloud and mesh work, and reveals a prepared frame with a full-screen fade. High retains the original map resolution and live expansion when the device can keep up.

### Same camera, different budgets

I measured the main draw using `engine.renderStats` after each preset arrival in Chrome at 1440 × 900, DPR 1, reduced motion, adaptive scale 1. The counts exclude any separate ring shadow draw. They measure submitted geometry. Frame rate also depends on pixel shading, driver work and hardware.

| Profile | Buffer | Aster low orbit | Halo ring pass |
| --- | --- | ---: | ---: |
| High | 1440 × 900 | 1,289,732 triangles | 921,810 triangles |
| Medium | 1440 × 900 | 526,972 | 465,610 |
| Low | 1166 × 728 | 240,052 | 178,690 |

### Software rendering

Forcing Chrome to use SwiftShader at 390 × 844 produced a 4.8 second pause during preparation even on Low. In automatic mode the explorer now opens Simple view before fetching planet maps when the browser identifies a known software renderer. **Open 3D view** opts in at lower detail and keeps the selected world. An explicit quality URL also opts in. Detection stays local and some browsers hide the renderer name. Simple view remains available manually.

The final SwiftShader check opened the linked Lyra page with zero full scene map requests. Opting in fetched the compact set, reached 3D and preserved Lyra. [See the software fallback](software.jpg).

An embedding app can pass `softwareRendering: "reject"` and handle `SoftwareRendererError` with its own fallback. The default permits software rendering and uses Low in automatic mode.

![Halo ring pass in the desktop explorer](halo.jpg)

## Narrow screens

The captures below use WebKit 27.2 with touch emulation at 390 × 844 CSS pixels, DPR 2, motion enabled and Low selected. The first shows Home and the second shows Ember's selectable landmarks.

<img src="mobile-home.jpg" width="280" alt="Home on a narrow screen with Halo above Aster's sunrise"> <img src="mobile.jpg" width="280" alt="Ember in wide orbit with two visible landmarks and a gold arrow to Umbra Basin">

## Portrait and startup verification

The updated explorer passed 72 unit tests, 40 Chrome browser tests, both builds, the 180-route flight review, the standalone renderer check and installation in a separate app. Tests now hold the resized GPU frame to verify the flash waits, check the logo position from the first HTML through arrival, and exercise custom and visually hidden status messages. The camera checks cover desktop parity, portrait framing, orbital clearance and resizing.

## Earlier 6.1 verification log

The local review used Node 24.23.0 and npm 11.21.3. A fresh source copy passed `npm ci`, lint, strict typing, 70 unit tests, the explorer build, the library build and the standalone renderer checks. The flight review sampled 180 routes at 600 intervals each. Minimum measured clearance beyond the protected envelopes was 22.95 km.

All 37 Chrome browser tests passed, including interruption, direct links, delayed and failed loading, GPU readiness, reduced motion, fallback, touch input, changing the catalog and embedded lifecycle events. Fifteen axe scans across desktop Chrome and narrow WebKit views reported no violations. These automated scans cover selected states. Manual assistive technology testing remains open.

The locally built archive installed into an independent Vite project. Its file list, strict declarations, production build, custom map directory, landmark arrival and Home all passed. The static build still prints Vite’s size warning for the dynamically imported renderer (about 654 kB before compression and 176 kB gzip). Simple view can be requested directly to bypass that import.

## Review checklist

- Open a fresh visit and a direct link such as `/#/world/halo`. Try Skip before and during the expansion.
- Start a transfer, cancel it, then try the ring pass. Switch back to orbit and drag during recentering.
- Select Ember and Atlas Crater. Check the angled surface view, arrows, zoom and Home.
- Compare automatic graphics with Low and `?view=simple`. Enable reduced motion and revisit a deep link.
- Run `npm run test:install` and inspect the temporary example. It uses the packaged API and its own text outside the scene.

The source is available under MIT. The package is built locally and has no npm release. Physical testing on a lower-end phone and integrated graphics remains open.
