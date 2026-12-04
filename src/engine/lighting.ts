import { clearance } from "./system.js";
import {
  MathUtils,
  Vector3,
  Vector4,
  type PerspectiveCamera,
  type Quaternion,
} from "three";
import type { Body } from "./system.js";
import { solarRadius } from "./skyShaders.js";

// Fixed centers allow us to discard bodies whose shadow cones can never
// reach the receiver. Coordinates are expressed in its tilted local frame.
export function eclipseSources(
  receiver: Body,
  bodies: Body[],
  sun: Vector3,
  inverseAxis: Quaternion,
) {
  const sources: Vector4[] = [];
  for (const b of bodies) {
    if (b === receiver) continue;
    const delta = new Vector3(...b.center).sub(new Vector3(...receiver.center));
    const z = delta.dot(sun);
    if (
      z <= 0 ||
      delta.clone().cross(sun).length() >
        b.radius + clearance(receiver) + solarRadius * z
    )
      continue;
    delta.applyQuaternion(inverseAxis).divideScalar(receiver.radius);
    sources.push(
      new Vector4(delta.x, delta.y, delta.z, b.radius / receiver.radius),
    );
  }
  return sources;
}

// Approximate metering for the sky. A sunlit disk filling the frame should
// wash out faint stars. A fixed exposure per view also makes seeking stable.
export function skyExposure(
  camera: PerspectiveCamera,
  sun: Vector3,
  visible: number,
  bodies: Body[],
) {
  const forward = camera.getWorldDirection(new Vector3());
  const half = MathUtils.degToRad(camera.fov / 2);
  const extent = Math.atan(Math.tan(half) * Math.hypot(camera.aspect, 1));
  const glare =
    visible *
    (1 -
      MathUtils.smoothstep(forward.angleTo(sun), extent * 0.42, extent * 1.14));
  let brightness = 0;
  for (const b of bodies) {
    const delta = new Vector3(...b.center).sub(camera.position);
    const angular = Math.asin(Math.min(1, b.radius / delta.length()));
    const separation = delta.angleTo(forward);
    const coverage =
      Math.min(1, (angular / half) ** 2 / Math.max(0.55, camera.aspect)) *
      (1 -
        MathUtils.smoothstep(
          separation,
          Math.max(0, angular - extent),
          angular + extent,
        ));
    const phase = (1 - delta.normalize().dot(sun)) * 0.5;
    brightness += coverage * (0.18 + 0.82 * phase);
  }
  return MathUtils.clamp(1 / (1 + 2.7 * brightness + 0.92 * glare), 0.18, 1);
}

// Broad reflected colour in linear light. Use the same tint for a
// planet's rings and for the illuminated face seen from a nearby moon.
export function reflectedTint(body: Body) {
  const c =
    body.surface === "ocean"
      ? new Vector3(0.34, 0.57, 1)
      : body.surface === "ice"
        ? new Vector3(0.68, 0.86, 1)
        : body.surface === "ember"
          ? new Vector3(0.68, 0.36, 0.19)
          : new Vector3(1, 0.76, 0.53);
  return c.multiply(new Vector3(...(body.features?.tint ?? [1, 1, 1])));
}

export function parentLight(
  body: Body,
  bodies: Body[],
  sun: Vector3,
  inverseAxis: Quaternion,
) {
  const parent = bodies.find((b) => b.id === body.parentId);
  const direction = new Vector3(),
    color = new Vector3();
  if (parent) {
    direction.fromArray(parent.center).sub(new Vector3(...body.center));
    const size = parent.radius / direction.length();
    const angle = direction.clone().negate().angleTo(sun);
    const phase =
      (Math.sin(angle) + (Math.PI - angle) * Math.cos(angle)) / Math.PI;
    color
      .copy(reflectedTint(parent))
      .multiplyScalar(0.58 * size * size * phase);
    direction.normalize().applyQuaternion(inverseAxis);
  }
  return { direction, color };
}
