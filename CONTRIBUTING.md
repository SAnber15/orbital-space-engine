# Working on Orbital

Start with the [local setup](README.md#run-locally) and the [code map](docs/code-map.md). The map is organized by the change you want to make. For an overview of the frame loop and camera, see [Inside the engine](docs/architecture.md).

## Check a change

Use Node 24 and the committed npm lockfile. From the repository root, run `npm ci` once and then choose the checks that cover your change.

| Command | What it checks |
| --- | --- |
| `npm test` | Navigation, flight geometry, layer validation, opening timing and quality adaptation |
| `npm run check` | Lint, unit tests, strict types, both builds and sampled camera clearance |
| `npm run test:engine` | The built package in a blank browser page, including eclipses, picking, resolution changes and trail occlusion |
| `npm run test:install` | Pack and install into a separate temporary Vite project, check declarations, build and exercise the public API |
| `npm run review:startup` | Measure a fresh desktop profile and a CPU/network-throttled mobile viewport in Chromium |
| `npm run test:e2e` | Explorer, startup, embedding, links, interruptions, accessibility paths and failure recovery |

The browser checks use Playwright. Install its Chromium build once with `npx playwright install chromium`. With Chrome already installed, macOS and Linux users can instead run the following.

```sh
PW_CHANNEL=chrome npm run test:engine
PW_PORT=5188 PW_CHANNEL=chrome npm run test:e2e
```

Playwright starts or reuses a development server. Pick a free port if another project is running. On software-only runners, use `PW_QUALITY=low npm run test:e2e` to opt into the 3D journeys. The automatic fallback test runs separately within the suite. Software WebGL can be slow. Include the browser, GPU or software renderer, viewport and motion preference when reporting a rendering problem.

The [GitHub workflow](.github/workflows/check.yml) runs the main checks, package smoke test and independent installation on pull requests or manual dispatch. Run interactive journeys separately before changing a camera path, shader or input behavior.

## Live demo

Cloudflare Pages runs `npm run check` on pushes to `main`. When the checks pass, Pages publishes the static explorer from `dist/` to [orbital.sameer.build](https://orbital.sameer.build/). Automatic branch previews are off. To review the production build locally, run `npm run check` followed by `npm run preview`.

## Keep changes easy to review

- Put world-specific choices in the catalog or feature presets. Keep React, links and UI state in the explorer.
- For camera changes, try a flight, cancel midway, skip a second flight and inspect an off-center point. Check both wide and tall screens.
- For visual changes, include comparable frames and explain what to look for. Keep screenshots out of the runtime asset directory.
- For new artwork, document its origin and redistribution terms. See the [map conventions](docs/artwork.md).
- For public API changes, update the [package guide](docs/local-package.md) and exercise the independent host.

The [review instructions](docs/v6/README.md#reproduce) explain how to refresh the recorded stills and measurements. Those commands overwrite the review captures. Use a separate checkout when experimenting.
