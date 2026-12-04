// Project candidate labels and hide ones blocked by a nearer globe.
// Coordinates are CSS pixels, independent of the drawing resolution.
import {
  Vector2,
  Vector3,
  type Group,
  type PerspectiveCamera,
  type Raycaster,
} from "three";
import type { Marker } from "./engine.js";

export function projectMarkers(
  camera: PerspectiveCamera,
  roots: Group[],
  markers: Map<string, Marker>,
  width: number,
  height: number,
  ray: Raycaster,
) {
  const eye = camera.position;
  const temp = new Vector3(),
    local = new Vector3();
  for (const root of roots) {
    const marker = markers.get(root.name)!;
    const radius = root.scale.x;
    marker.km = Math.max(0, eye.distanceTo(root.position) - radius) * 1000;
    marker.visible = false;
    local.copy(root.position).applyMatrix4(camera.matrixWorldInverse);
    if (local.z >= radius) continue;
    temp.copy(root.position).project(camera);
    let x = (temp.x + 1) * 0.5 * width,
      y = (1 - temp.y) * 0.5 * height;
    // For a nearby partial disk, put its label on the visible surface.
    const near = eye.distanceTo(root.position) < radius * 2.5;
    if (near || x < 45 || x > width - 45 || y < 90 || y > height - 126) {
      x = Math.max(65, Math.min(width - 75, x));
      y = Math.max(105, Math.min(height * 0.72, y));
    }
    ray.setFromCamera(
      new Vector2((x / width) * 2 - 1, 1 - (y / height) * 2),
      camera,
    );
    let closest = Infinity,
      visible = "";
    for (const other of roots) {
      const offset = temp.copy(other.position).sub(eye);
      const z = offset.dot(ray.ray.direction);
      const d = other.scale.x ** 2 - (offset.lengthSq() - z * z);
      if (z > 0 && d >= 0 && z - Math.sqrt(d) < closest) {
        closest = z - Math.sqrt(d);
        visible = other.name;
      }
    }
    if (visible !== root.name) continue;
    // Place a label just above the limb whenever there is room.
    // The surface itself remains selectable independently of labels.
    const apparent =
      (radius * height * camera.projectionMatrix.elements[5]) /
      (2 * Math.max(0.001, -local.z));
    const above = y - apparent - 22;
    marker.x = x;
    marker.y = !near && above > 96 ? above : y;
    marker.visible = true;
  }
}
