// A renderer owns this pool. All bodies use unit spheres and share vertex
// buffers, including atmospheric shells. Allocate a level only on first use.
import { BufferAttribute, MathUtils, SphereGeometry } from "three";
import { qualitySettings as q } from "./settings.js";

// A continuous grid budget controls both the chosen mesh and the amount
// by which its new vertices have left their parent edges.
export function sphereLevel(
  radiusPixels: number,
  relief: boolean,
  scale: number,
  shell = false,
) {
  const budget = MathUtils.smoothstep(scale, q.minimumScale, 1);
  const maximum = shell
    ? q.mediumSegments
    : MathUtils.lerp(
        q.closeBudgetSegments,
        relief ? q.reliefSegments : q.largeSegments,
        budget,
      );
  const desired = Math.min(
    maximum,
    Math.max(q.smallSegments, radiusPixels * (relief ? 1.25 : 0.85)),
  );
  let segments = q.smallSegments;
  while (segments < desired) segments *= 2;
  return {
    segments,
    blend:
      segments === q.smallSegments
        ? 1
        : MathUtils.smoothstep(desired, segments / 2, segments),
  };
}
export function sphereSegments(
  radiusPixels: number,
  relief: boolean,
  scale: number,
) {
  return sphereLevel(radiusPixels, relief, scale).segments;
}

// Three's latitude grid splits each quad from upper left to lower right.
// Every new vertex bisects a horizontal, vertical or diagonal parent edge.
// Reuse the exact endpoints, including duplicated seam and pole vertices.
function parentEdges(mesh: SphereGeometry, segments: number) {
  const pos = mesh.getAttribute("position"),
    stride = segments + 1;
  const a = new Float32Array(pos.count * 3),
    b = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const delta = ((i % stride) % 2) + (Math.floor(i / stride) % 2) * stride;
    for (let j = 0; j < 3; j++) {
      a[i * 3 + j] = pos.array[(i - delta) * 3 + j];
      b[i * 3 + j] = pos.array[(i + delta) * 3 + j];
    }
  }
  mesh.setAttribute("parentA", new BufferAttribute(a, 3));
  mesh.setAttribute("parentB", new BufferAttribute(b, 3));
}

export class SpherePool {
  private levels = new Map<string, SphereGeometry>();
  get(segments: number, radius = 1) {
    const key = segments + "/" + radius;
    let mesh = this.levels.get(key);
    if (!mesh) {
      mesh = new SphereGeometry(radius, segments, segments / 2);
      parentEdges(mesh, segments);
      this.levels.set(key, mesh);
    }
    return mesh;
  }
  dispose() {
    for (const geometry of this.levels.values()) geometry.dispose();
    this.levels.clear();
    this.levels.clear();
  }
}
