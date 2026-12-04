import { hasRings, validateFeatures, type PlanetFeatures } from "./features.js";
// One scene unit is 1,000 km. Positions are fixed in a common right-handed
// frame. Distances are compressed for the fictional system, never per shot.
export type Triple = [number, number, number];
export type Surface = "ocean" | "ringed" | "ember" | "ice";
export type Body = {
  id: string;
  name: string;
  // Optional metadata for a moon. Coordinates remain absolute, like its parent.
  parentId?: string;
  thumbnail?: string;
  surface: Surface;
  features?: PlanetFeatures;
  maps?: { terrain: string; detail: string; thumbnail?: string };
  center: Triple;
  radius: number;
  // Outward vector from the center to the preferred arrival camera.
  approach: Triple;
};
export type System = {
  name: string;
  sunlight: Triple;
  home: Triple;
  facing: Triple;
  sky: string;
  bodies: Body[];
};
export { system } from "./catalog.js";
export const clearance = (b: Body) => b.radius * (hasRings(b) ? 1.87 : 1.052);
export function validateSystem(s: System) {
  const ids = new Set<string>();
  const vector = (v: Triple) => v.length === 3 && v.every(Number.isFinite);
  const direction = (v: Triple) => vector(v) && Math.hypot(...v) > 0;
  const distance = (a: Triple, b: Triple) =>
    Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  if (
    !vector(s.home) ||
    !direction(s.facing) ||
    !direction(s.sunlight) ||
    !s.sky
  )
    throw Error("Invalid system frame");
  for (const b of s.bodies) {
    if (
      !/^[a-z][a-z0-9-]*$/.test(b.id) ||
      ids.has(b.id) ||
      !b.name.trim() ||
      !["ocean", "ringed", "ember", "ice"].includes(b.surface) ||
      (b.maps && (!b.maps.terrain || !b.maps.detail)) ||
      !vector(b.center) ||
      !direction(b.approach) ||
      !Number.isFinite(b.radius) ||
      b.radius <= 0
    )
      throw Error("Invalid body " + b.id);
    validateFeatures(b);
    ids.add(b.id);
    if (distance(s.home, b.center) <= clearance(b))
      throw Error("Home intersects " + b.id);
    for (const other of s.bodies)
      if (
        b !== other &&
        distance(b.center, other.center) <= clearance(b) + clearance(other)
      )
        throw Error("Overlapping bodies " + b.id + " and " + other.id);
  }
  const parents = new Map(s.bodies.map((b) => [b.id, b.parentId]));
  for (const body of s.bodies) {
    const seen = new Set([body.id]);
    let id = body.parentId;
    while (id !== undefined) {
      if (!parents.has(id) || seen.has(id))
        throw Error("Invalid parent for " + body.id);
      seen.add(id);
      id = parents.get(id);
    }
  }
}
