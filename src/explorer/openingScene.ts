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
    const scale = 1 - (1 - progress) ** 3;
    const edge = Math.max(0, (progress - 0.68) / 0.32);
    el.style.transform = "scale(" + scale + ")";
    el.style.maskImage =
      "radial-gradient(ellipse closest-side, black " +
      (51 + 95 * edge) +
      "%, transparent " +
      (100 + 98 * edge) +
      "%)";
  } else {
    el.style.transform = "";
    el.style.maskImage = "";
  }
  if (progress === 1) delete el.dataset.expansion;
}
