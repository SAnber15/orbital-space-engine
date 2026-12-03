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
        b.radius + 1.8 * receiver.radius + solarRadius * z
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
