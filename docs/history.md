# Project history

Orbital began as the rendering part of a larger project. This repository follows the engine from its first generated textures through the standalone explorer. The earlier application and its v1 and v2 milestones stay in the original repository. The first standalone milestone is v3.

| Tag | What changed |
| --- | --- |
| [v3](https://github.com/SAnber15/orbital-space-engine/tree/v3) | Independent renderer, free look, orbital navigation, direct links and a lightweight fallback |
| [v4](https://github.com/SAnber15/orbital-space-engine/tree/v4) | Composable planet layers, volumetric weather, terrain displacement, eclipse lighting and a reusable local package |
| [v5](https://github.com/SAnber15/orbital-space-engine/tree/v5) | A readiness-aware opening that stays animated during long loads |
| [v6](https://github.com/SAnber15/orbital-space-engine/tree/v6) | Short configurable transfers, surface inspection, two moons, improved shading and adaptive geometry |

Between v5 and v6, the opening began expanding the configured system directly. Star streaks moved into the sky shader so nearby objects could obscure them. See the [v6 walkthrough and measurements](v6/README.md).

Since v6, [Home and free look](architecture.md#find-a-world) share the orbital zoom range. Labels track one point above each globe. Arrows show surface distances and distinguish off-screen anchors from destinations hidden behind a nearer globe. Hover and keyboard focus highlight the body and its label together. The main branch also includes [surface landmarks](architecture.md#surface-landmarks), direct travel from the destination index and continuous zoom into a tilted low orbit.

The [close-up pass](surfaces/README.md) adds reusable rock and ice fields, denser geometry near the camera, finer cloud structure and more detailed rings. The explorer matches orbit control sizes, routes trackpad pinches over controls to the camera and uses filled gold arrows for landmarks.

The [ring pass](rings/README.md) gives belts finite thickness, orbiting ice and dust, local shadows and configurable framing. The renderer also blends between nested globe meshes, samples longer cloud shadows near sunset and adds reflected light from planets to their moons.

## 6.1 release candidate

The [review build](review/README.md) waits for GPU completion before the reveal, selects graphics budgets before downloading maps and smooths interrupted camera recentering. The [embedding API](local-package.md) adds commands, events, optional controls and disposal. The locally built archive includes declarations, the MIT license and dependency notices. The package remains marked private in npm to prevent accidental publication.

## How the history was extracted

The first 16 commits correspond to real changes in the original project. They retain the original authors and author dates. Their subjects describe the engine-specific work. Each carries a `Source-commit` reference to its original revision. The committer dates record the import.

The extraction leaves out unrelated application code, planning material, dependencies and recordings. Setup files and documentation were adapted so the standalone milestones can be built independently. These changes give the commits new Git IDs. The original history remains intact.

Each imported tag was checked with a clean npm install, lint, its unit suite and a production build. The separate engine package was also built at v4, v5 and v6. These local checks used Node 24 and npm 11. See [Contributing](../CONTRIBUTING.md) for current commands.
