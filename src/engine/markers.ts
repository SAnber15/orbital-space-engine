import {
  MathUtils,
  Vector2,
  Vector3,
  type Group,
  type Mesh,
  type PerspectiveCamera,
  type Raycaster,
} from "three";
import { nearestSurface } from "./picking.js";
import type { Marker } from "./engine.js";

// Find the viewport ray nearest the center direction. Clamping a projected
// center alone misses large, partly visible globes, especially behind the eye.
// In camera space a ray is (x,y,-1). On each side maximize its dot product
// with the center after normalization, testing the endpoints at the corners.
function closestRay(center: Vector3, sx: number, sy: number) {
  const { x, y, z } = center;
  if (-z > 0 && Math.abs(x) <= -z * sx && Math.abs(y) <= -z * sy)
    return new Vector2(x / (-z * sx), y / (-z * sy));
  const best = new Vector2();
  let score = -Infinity;
  const tryRay = (u: number, v: number) => {
    const dot = (u * x + v * y - z) / Math.hypot(u, v, 1);
    if (dot > score) {
      score = dot;
      best.set(u / sx, v / sy);
    }
  };
  for (const sign of [-1, 1]) {
    const u = sign * sx,
      v = sign * sy;
    tryRay(u, sy);
    tryRay(u, -sy);
    if (u * x > z)
      tryRay(u, Math.max(-sy, Math.min(sy, (y * (1 + u * u)) / (u * x - z))));
    if (v * y > z)
      tryRay(Math.max(-sx, Math.min(sx, (x * (1 + v * v)) / (v * y - z))), v);
  }
  return best;
}

// Clockwise from screen right. Work before perspective division so a body
// behind the viewer never acquires a mirrored bearing. Choose right at antipodes.
function bearing(local: Vector3) {
  if (Math.hypot(local.x, local.y) < local.length() * 1e-8) return 0;
  return Math.atan2(-local.y, local.x);
}

function visibleRing(
  belt: Mesh,
  camera: PerspectiveCamera,
  roots: Group[],
  ray: Raycaster,
) {
  const point = new Vector3(),
    ndc = new Vector2();
  for (let i = 0; i < 64; i++) {
    const angle = (i * Math.PI) / 32;
    point
      .set(Math.cos(angle) * 1.78, 0, Math.sin(angle) * 1.78)
      .applyMatrix4(belt.matrixWorld);
    const distance = point.distanceTo(camera.position);
    point.project(camera);
    if (
      point.z > 1 ||
      point.z < -1 ||
      Math.abs(point.x) > 1 ||
      Math.abs(point.y) > 1
    )
      continue;
    ndc.set(point.x, point.y);
    ray.setFromCamera(ndc, camera);
    if ((nearestSurface(ray.ray, roots)?.distance ?? Infinity) > distance)
      return true;
  }
  return false;
}

export function projectMarkers(
  camera: PerspectiveCamera,
  roots: Group[],
  markers: Map<string, Marker>,
  width: number,
  height: number,
  ray: Raycaster,
  belts?: ReadonlyMap<Group, Mesh>,
) {
  const sx = 1 / camera.projectionMatrix.elements[0],
    sy = 1 / camera.projectionMatrix.elements[5];
  for (const root of roots) {
    const marker = markers.get(root.name)!;
    const radius = root.scale.x,
      distance = camera.position.distanceTo(root.position);
    marker.km = Math.max(0, distance - radius) * 1000;
    marker.visible = false;
    marker.bearing = undefined;
    const local = root.position.clone().applyMatrix4(camera.matrixWorldInverse);
    const ndc = closestRay(local, sx, sy);
    ray.setFromCamera(ndc, camera);
    const outside = ray.ray.distanceSqToPoint(root.position) > radius * radius;
    const belt = belts?.get(root);
    if (outside) {
      // The first visible ring sample can jump between opposite arcs. Use
      // it only for visibility and keep the label tied to the globe.
      if (!belt || !visibleRing(belt, camera, roots, ray))
        marker.bearing = bearing(local);
    } else if (nearestSurface(ray.ray, roots)?.id !== root.name) {
      // A nearer globe can cover the center but leave a visible crescent.
      // If the whole target is occulted, turning cannot reveal it.
      const center = ndc.clone();
      let found = false;
      for (let i = 0; i < 12; i++) {
        const angle = (i * Math.PI) / 6,
          r = (0.91 * radius) / Math.max(radius, -local.z);
        ndc.set(
          center.x + (Math.cos(angle) * r) / sx,
          center.y + (Math.sin(angle) * r) / sy,
        );
        if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1) continue;
        ray.setFromCamera(ndc, camera);
        if (nearestSurface(ray.ray, roots)?.id === root.name) {
          found = true;
          break;
        }
      }
      if (!found) continue;
    }
    const x = ((ndc.x + 1) * width) / 2,
      y = ((1 - ndc.y) * height) / 2;
    const near = distance < radius * 2.5;
    const apparent = (radius * height) / (2 * sy * Math.max(0.001, -local.z));
    const above = y - apparent - 22;
    marker.x = Math.max(35, Math.min(width - 35, x));
    marker.y = near
      ? Math.max(105, Math.min(height * 0.72, y))
      : Math.max(42, Math.min(height - 72, above > 96 ? above : y));
    if (marker.bearing === undefined) {
      marker.visible = true;
      continue;
    }

    // Just beyond the limb, keep the same projected label height on a side
    // edge. Farther away, ease toward the true bearing, even behind the eye.
    const dx = Math.cos(marker.bearing),
      dy = Math.sin(marker.bearing);
    const reach = Math.min(width / Math.abs(dx), height / Math.abs(dy)) / 2;
    const gap =
      local.angleTo(new Vector3(ndc.x * sx, ndc.y * sy, -1)) -
      Math.asin(Math.min(1, (radius * (belt ? 1.79 : 1)) / distance));
    const blend = MathUtils.smoothstep(gap, 0, Math.PI / 6);
    const edgeX = Math.abs(ndc.x) >= 1 ? x : marker.x;
    const edgeY = Math.abs(ndc.y) >= 1 ? y : marker.y;
    marker.x = MathUtils.lerp(edgeX, width / 2 + dx * reach, blend);
    marker.y = MathUtils.lerp(edgeY, height / 2 + dy * reach, blend);
  }
}
