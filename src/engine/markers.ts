import { Vector3, type Group, type PerspectiveCamera } from "three";
import type { Marker } from "./engine.js";

type Point = { x: number; y: number };
export type LimbPoint = Point & { nx: number; ny: number };
export type Obstruction = {
  id: string;
  target: Point;
  center?: Point;
  rim: LimbPoint[];
};

const gap = 22; // CSS pixels above the upper tangent, independent of zoom.
const tau = 2 * Math.PI;

// Camera coordinates here use screen right, screen down and positive depth.
// A globe occupies a circular cone of directions, even when its projected
// outline is elliptical or extends beyond the camera plane.
function globe(root: Group, camera: PerspectiveCamera) {
  const n = root.position.clone().applyMatrix4(camera.matrixWorldInverse);
  const distance = n.length();
  n.set(n.x, -n.y, -n.z).normalize();
  const sin = Math.min(1, root.scale.x / distance);
  return { id: root.name, n, distance, sin, cos: Math.sqrt(1 - sin * sin) };
}
type Globe = ReturnType<typeof globe>;

function anchor({ n, sin }: Globe, focal: number) {
  // Tangency in the vertical/depth plane gives the top of the projected
  // sphere. The tangent point has the same lateral coordinate as its center.
  const length = Math.hypot(n.y, n.z);
  const angle = Math.atan2(n.y, n.z) - Math.asin(Math.min(1, sin / length));
  const tangent = Math.sqrt(Math.max(0, length * length - sin * sin));
  const z = tangent * Math.cos(angle);
  const point = new Vector3(
    n.x,
    tangent * Math.sin(angle) - (gap * Math.max(0, z)) / focal,
    z,
  );
  // Behind the eye, use the center bearing without perspective inversion.
  // Blend only outside the viewport so this never moves a visible anchor.
  if (z < 0) point.lerp(n, Math.min(1, (-z * 3) / point.length()));
  return point;
}

function project(
  direction: Vector3,
  width: number,
  height: number,
  focal: number,
) {
  const x = width / 2,
    y = height / 2;
  const { z } = direction;
  let dx = direction.x;
  const dy = direction.y;
  if (z <= 0 && Math.hypot(dx, dy) < 1e-8) dx = 1;
  const border = Math.max(Math.abs(dx) / x, Math.abs(dy) / y);
  const visible = z > 0 && border <= z / focal;
  const scale = visible ? focal / z : 1 / border;
  return {
    x: x + dx * scale,
    y: y + dy * scale,
    visible,
    bearing: visible ? undefined : Math.atan2(dy, dx),
  };
}

function blockerFor(body: Globe, globes: Globe[]) {
  let nearest: Globe | undefined;
  for (const other of globes) {
    if (
      other.distance >= body.distance ||
      other.sin < body.sin ||
      (nearest && nearest.distance <= other.distance)
    )
      continue;
    // Full coverage iff center separation + target angular radius fits
    // inside the nearer disk. Even a thin exposed crescent is discoverable.
    if (other.n.dot(body.n) >= other.cos * body.cos + other.sin * body.sin)
      nearest = other;
  }
  return nearest;
}

// Project the blocking globe's tangent circle. Each outward normal defines
// a supporting line, so a host can keep the entire label outside the disk.
// An empty arc means the limb is off screen, including a frame full of ground.
function visibleRim(body: Globe, width: number, height: number, focal: number) {
  const { n, sin, cos } = body;
  const u = new Vector3(0, -1, 0).projectOnPlane(n);
  if (u.lengthSq() < 1e-8) u.set(1, 0, 0).projectOnPlane(n);
  u.normalize();
  const v = new Vector3().crossVectors(n, u);
  const rim: LimbPoint[] = [];
  const samples = Math.min(
    512,
    Math.max(96, Math.ceil((tau * focal * sin) / 12)),
  );
  for (let i = 0; i < samples; i++) {
    const angle = (tau * i) / samples,
      a = Math.cos(angle),
      b = Math.sin(angle);
    const rx = u.x * a + v.x * b,
      ry = u.y * a + v.y * b,
      rz = u.z * a + v.z * b;
    const depth = n.z * cos + rz * sin;
    if (depth <= 0) continue;
    const x = width / 2 + (focal * (n.x * cos + rx * sin)) / depth;
    const y = height / 2 + (focal * (n.y * cos + ry * sin)) / depth;
    if (x < 0 || y < 0 || x > width || y > height) continue;
    const nx = rx * cos - n.x * sin,
      ny = ry * cos - n.y * sin,
      length = Math.hypot(nx, ny);
    rim.push({ x, y, nx: nx / length, ny: ny / length });
  }
  return rim;
}

export function projectMarkers(
  camera: PerspectiveCamera,
  roots: Group[],
  markers: Map<string, Marker>,
  width: number,
  height: number,
) {
  const focal = (height * camera.projectionMatrix.elements[5]) / 2;
  const globes = roots.map((root) => globe(root, camera));
  const rims = new Map<string, LimbPoint[]>();
  for (const body of globes) {
    const marker = markers.get(body.id)!;
    marker.km = body.distance * (1 - body.sin) * 1000;
    marker.obstruction = undefined;
    Object.assign(marker, project(anchor(body, focal), width, height, focal));
    const blocker = blockerFor(body, globes);
    if (!blocker) continue;
    const target = project(body.n, width, height, focal);
    // If both directions are outside the frame, guide the viewer to the
    // anchor first. Once in frame, point inward from the blocking limb.
    if (!target.visible && !marker.visible) continue;
    let rim = rims.get(blocker.id);
    if (!rim) {
      rim = visibleRim(blocker, width, height, focal);
      rims.set(blocker.id, rim);
    }
    const center = project(blocker.n, width, height, focal);
    marker.obstruction = {
      center: center.visible ? { x: center.x, y: center.y } : undefined,
      id: blocker.id,
      target: { x: target.x, y: target.y },
      rim,
    };
    marker.visible = false;
    // A simple host can use this default. The explorer also accounts for
    // text width, controls and other labels when choosing a point on the rim.
    let best = Infinity;
    marker.x = target.x;
    marker.y = target.y;
    for (const point of rim) {
      const x = point.x + gap * point.nx,
        y = point.y + gap * point.ny;
      const cost = (x - target.x) ** 2 + (y - target.y) ** 2;
      if (cost + 1e-6 >= best) continue;
      best = cost;
      marker.x = x;
      marker.y = y;
    }
    if (!rim.length) {
      const sides = [target.y, width - target.x, height - target.y, target.x];
      switch (sides.indexOf(Math.min(...sides))) {
        case 0:
          marker.y = 0;
          break;
        case 1:
          marker.x = width;
          break;
        case 2:
          marker.y = height;
          break;
        case 3:
          marker.x = 0;
          break;
      }
    }
    marker.bearing = Math.atan2(target.y - marker.y, target.x - marker.x);
  }
}
