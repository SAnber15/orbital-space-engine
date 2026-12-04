// A renderer owns this pool. All bodies use unit spheres and share vertex
// buffers, including atmospheric shells. Allocate a level only on first use.
import { SphereGeometry } from "three";
import { qualitySettings as q } from "./settings.js";

export function sphereSegments(
  radiusPixels: number,
  relief: boolean,
  scale: number,
) {
  if (radiusPixels < q.smallRadius) return q.smallSegments;
  // Keep a round near horizon even when the drawing buffer shrinks.
  if (scale <= q.minimumScale && radiusPixels >= q.largeRadius)
    return q.closeBudgetSegments;
  if (radiusPixels < q.largeRadius) return q.mediumSegments;
  return relief && scale >= 1 ? q.reliefSegments : q.largeSegments;
}

export class SpherePool {
  private levels = new Map<string, SphereGeometry>();
  get(segments: number, radius = 1) {
    const key = segments + "/" + radius;
    let mesh = this.levels.get(key);
    if (!mesh) {
      mesh = new SphereGeometry(radius, segments, segments / 2);
      this.levels.set(key, mesh);
    }
    return mesh;
  }
  dispose() {
    for (const geometry of this.levels.values()) geometry.dispose();
    this.levels.clear();
  }
}
