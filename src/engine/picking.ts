import { Sphere, Vector3, type Group, type Ray } from "three";

// Use the same reference globe for markers and inspection. This keeps the
// selected direction independent of mesh detail, clouds and transparent air.
// A displaced ridge at the very limb can extend beyond the reference sphere.
export function nearestSurface(ray: Ray, roots: Iterable<Group>) {
  const sphere = new Sphere(),
    point = new Vector3();
  let nearest: { id: string; distance: number; direction: Vector3 } | null =
    null;
  for (const body of roots) {
    sphere.set(body.position, body.scale.x);
    if (!ray.intersectSphere(sphere, point)) continue;
    const distance = ray.origin.distanceTo(point);
    if (nearest && nearest.distance <= distance) continue;
    nearest = {
      id: body.name,
      distance,
      direction: point.clone().sub(body.position).normalize(),
    };
  }
  return nearest;
}
