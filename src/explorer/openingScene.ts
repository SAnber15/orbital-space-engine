import type { SpaceEngine } from "../engine/engine";
import { opening as openingSettings } from "./Opening";

// The host chooses between live 3D expansion and the slow-device composite.
export function drawOpeningScene(
  e: SpaceEngine | null,
  slowDraw: boolean,
  progress: number,
) {
  if (!e) return;
  const el = e.canvas;
  // Choose once per shot. On very slow graphics paths, expanding the
  // already drawn frame avoids blocking Skip with repeated GPU work.
  el.dataset.expansion ??= slowDraw ? "composite" : "scene";
  if (el.dataset.expansion === "scene")
    e.setExpansion(progress, openingSettings);
  else if (progress < 1) {
    // Push outward with the flash, then gently settle onto the exact
    // camera framing. The prepared image always covers all four edges.
    const push = 0.55 * progress * (1 - progress) ** 3;
    const t = Math.min(1, progress / 0.26);
    el.style.transform = "scale(" + (1 + push) + ")";
    el.style.opacity = String(t * t * (3 - 2 * t));
  } else {
    el.style.transform = "";
    el.style.opacity = "";
  }
  if (progress === 1) delete el.dataset.expansion;
}
