import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import type { Pose } from "./flight.js";
import type { Body, System } from "./system.js";
import { hasRings, resolvePlanet } from "./features.js";
import { clearance } from "./system.js";

const up = new Vector3(0, 1, 0);
const clamp = MathUtils.clamp;
export const forward = (q: Quaternion) =>
  new Vector3(0, 0, -1).applyQuaternion(q);
export const facing = (d: Vector3) =>
  new Quaternion().setFromRotationMatrix(
    new Matrix4().lookAt(new Vector3(), d, up),
  );
export function homePose(s: System, aspect: number): Pose {
  const vertical = Math.max(
    52,
    MathUtils.radToDeg(2 * Math.atan(0.52 / aspect)),
  );
  return {
    eye: new Vector3(...s.home),
    // Bank the portrait view to fit the same sunrise and gas giant diagonally.
    rotation: facing(new Vector3(...s.facing)).multiply(
      new Quaternion().setFromAxisAngle(
        new Vector3(0, 0, 1),
        -0.93 * (1 - MathUtils.smoothstep(aspect, 0.47, 1.14)),
      ),
    ),
    fov: Math.min(112, vertical),
  };
}
export function limits(s: System, b: Body) {
  // Keep the whole inspection sphere clear of every neighboring body.
  const center = new Vector3(...b.center);
  const near = b.radius * (hasRings(b) ? 1.95 : 1.067);
  const far = Math.min(
    10 * b.radius,
    ...s.bodies
      .filter((n) => n !== b)
      .map(
        (n) =>
          center.distanceTo(new Vector3(...n.center)) - clearance(n) - 0.001,
      ),
  );
  if (far <= near) throw Error("No inspection clearance for " + b.id);
  return { near, far };
}
export function orbitPose(s: System, b: Body, aspect: number): Pose {
  const { near, far } = limits(s, b);
  const direction = new Vector3(...b.approach).normalize();
  const fov = 48;
  const width = Math.min(1, aspect);
  const coverage = hasRings(b) ? 0.64 : 0.8;
  const distance =
    b.radius *
    Math.sqrt(
      1 + 1 / (Math.tan(MathUtils.degToRad(fov / 2)) * coverage * width) ** 2,
    );
  return {
    eye: direction
      .clone()
      .multiplyScalar(clamp(distance, near, far))
      .add(new Vector3(...b.center)),
    rotation: facing(direction.negate()),
    fov,
  };
}
export function turn(p: Pose, dx: number, dy: number, center?: Vector3): Pose {
  if (!center)
    return {
      ...p,
      rotation: p.rotation
        .clone()
        .multiply(new Quaternion().setFromEuler(new Euler(dy, dx, 0, "YXZ")))
        .normalize(),
    };
  const angles = new Euler().setFromQuaternion(p.rotation, "YXZ");
  angles.y += dx;
  angles.x = clamp(angles.x + dy, -Math.PI * 0.497, Math.PI * 0.497);
  angles.z = 0;
  const rotation = new Quaternion().setFromEuler(angles);
  const eye = center
    .clone()
    .addScaledVector(forward(rotation), -center.distanceTo(p.eye));
  return { eye, rotation, fov: p.fov };
}
export function magnify(s: System, p: Pose, factor: number, b?: Body): Pose {
  if (!b) return { ...p, fov: clamp(p.fov * factor, 12, 115) };
  const { near, far } = limits(s, b);
  const center = new Vector3(...b.center),
    offset = p.eye.clone().sub(center);
  // Dolly down to the safe altitude, then allow optical magnification.
  const old = offset.length(),
    equivalent =
      ((old * Math.tan(MathUtils.degToRad(p.fov / 2))) /
        Math.tan(MathUtils.degToRad(24))) *
      factor;
  const distance = clamp(equivalent, near, far);
  const fov = clamp(
    MathUtils.radToDeg(
      2 * Math.atan((equivalent / distance) * Math.tan(MathUtils.degToRad(24))),
    ),
    25,
    76,
  );
  return { ...p, eye: offset.setLength(distance).add(center), fov };
}
export function sunlightAt(
  eye: Vector3,
  sun: Vector3,
  bodies: Body[],
  solarRadius: number,
) {
  let visible = 1;
  for (const b of bodies) {
    const delta = new Vector3(...b.center).sub(eye);
    const angle =
      delta.angleTo(sun) - Math.asin(Math.min(1, b.radius / delta.length()));
    visible = Math.min(
      visible,
      MathUtils.smoothstep(angle, -solarRadius, solarRadius),
    );
  }
  return visible;
}

// A moving camera just above the atmosphere, or alongside the rings.
// Orient the frame with the local horizon so the ground stays below the eye.
export function lowPose(s: System, b: Body, aspect: number, seconds = 0): Pose {
  const sun = new Vector3(...s.sunlight).normalize();
  const center = new Vector3(...b.center);
  const roll = new Quaternion().setFromAxisAngle(
    new Vector3(0, 0, 1),
    b.surface === "ember" ? 0.24 : b.surface === "ice" ? 0.09 : -0.16,
  );
  const ring = hasRings(b);
  let radial: Vector3, direction: Vector3, vertical: Vector3;
  if (ring) {
    const { inclination, tilt } = resolvePlanet(b);
    vertical = new Vector3(0, 1, 0).applyEuler(
      new Euler(inclination, 0, tilt, "ZXY"),
    );
    radial = new Vector3(...b.approach).projectOnPlane(vertical).normalize();
    if (radial.lengthSq() < 0.1)
      radial = new Vector3(1, 0, 0).projectOnPlane(vertical).normalize();
    radial.applyAxisAngle(vertical, seconds * 0.016);
    const tangent = vertical.clone().cross(radial);
    direction = radial
      .clone()
      .negate()
      .addScaledVector(tangent, 0.38)
      .addScaledVector(vertical, -0.12)
      .normalize();
    radial.addScaledVector(vertical, 0.065).normalize();
  } else {
    const side = new Vector3(...b.approach).projectOnPlane(sun);
    if (side.lengthSq() < 1e-6)
      side
        .copy(Math.abs(sun.y) < 0.9 ? up : new Vector3(1, 0, 0))
        .projectOnPlane(sun);
    side.normalize();
    const along = sun.clone().cross(side).normalize();
    const angle =
      (b.surface === "ember" ? 0.13 : b.surface === "ice" ? 0.07 : -0.2) +
      seconds * 0.006;
    radial = side
      .clone()
      .multiplyScalar(Math.cos(angle))
      .addScaledVector(sun, Math.sin(angle));
    const tangent = sun
      .clone()
      .multiplyScalar(Math.cos(angle))
      .addScaledVector(side, -Math.sin(angle));
    direction = tangent
      .addScaledVector(
        along,
        b.surface === "ember"
          ? -0.82
          : b.surface === "ice"
            ? 1.4
            : Math.min(0.32, 0.24 * aspect),
      )
      .normalize()
      .addScaledVector(radial, -0.53)
      .normalize();
    vertical = radial;
  }
  const rotation = new Quaternion()
    .setFromRotationMatrix(
      new Matrix4().lookAt(new Vector3(), direction, vertical),
    )
    .multiply(roll);
  return {
    eye: center.addScaledVector(radial, limits(s, b).near),
    rotation,
    fov: aspect < 0.8 ? 78 : 62,
  };
}
