import { ringDefaults } from "./ringSettings.js";
import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import { cameraSettings as lens } from "./cameraSettings.js";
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
const slope = (fov: number) => Math.tan(MathUtils.degToRad(fov / 2));
const angle = (slope: number) => MathUtils.radToDeg(2 * Math.atan(slope));
export function maxFov(aspect: number) {
  return Math.min(
    lens.maxVerticalFov,
    angle(slope(lens.maxHorizontalFov) / aspect),
  );
}

export function homePose(s: System, aspect: number): Pose {
  const landscapeFov = Math.max(lens.homeFov, angle(0.62 / aspect));
  const portrait = 1 - MathUtils.smoothstep(aspect, 0.55, 1.0);
  const shot = s.portraitHome;
  if (shot && portrait > 0) {
    const eye = new Vector3(...s.home);
    const anchor = homeAnchor(s);
    if (anchor) {
      const center = new Vector3(...anchor.center);
      const radial = eye.sub(center);
      const arc = new Quaternion().setFromUnitVectors(
        radial.clone().normalize(),
        new Vector3(...shot.radial).normalize(),
      );
      eye.applyQuaternion(new Quaternion().slerp(arc, portrait)).add(center);
    }
    const target = facing(new Vector3(...shot.facing)).multiply(
      new Quaternion().setFromAxisAngle(
        new Vector3(0, 0, 1),
        MathUtils.degToRad(-shot.bankDegrees),
      ),
    );
    return {
      eye,
      rotation: facing(new Vector3(...s.facing)).slerp(target, portrait),
      fov: Math.min(
        maxFov(aspect),
        MathUtils.lerp(landscapeFov, lens.maxVerticalFov, portrait),
      ),
    };
  }
  // Keep the original automatic framing for systems without an authored shot.
  const bank = shot ? 0 : 1 - MathUtils.smoothstep(aspect, 0.44, 1.07);
  return {
    eye: new Vector3(...s.home),
    rotation: facing(new Vector3(...s.facing))
      .multiply(
        new Quaternion().setFromAxisAngle(
          new Vector3(0, 0, 1),
          -MathUtils.degToRad(lens.portraitBank) * bank,
        ),
      )
      .multiply(
        new Quaternion().setFromAxisAngle(
          new Vector3(1, 0, 0),
          MathUtils.degToRad(lens.portraitPitch) * bank,
        ),
      ),
    fov: Math.min(maxFov(aspect), landscapeFov),
  };
}

function closeRadius(b: Body) {
  const rings = resolvePlanet(b).rings;
  return (
    b.radius *
    (rings
      ? lens.ringPassRadii + rings.outerRadius - ringDefaults.outerRadius
      : lens.lowOrbitRadii)
  );
}
export function limits(s: System, b: Body) {
  // Keep the whole inspection sphere clear of every neighboring body.
  const center = new Vector3(...b.center);
  const near = closeRadius(b);
  if (near <= clearance(b)) throw Error("Unsafe close view for " + b.id);
  const far = Math.min(
    lens.maxOrbitRadii * b.radius,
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
// Home is still its own destination. Borrow the nearest safe orbit for
// camera controls only. A distant overview can keep its optical zoom.
export function homeAnchor(s: System) {
  const eye = new Vector3(...s.home);
  let closest = Infinity,
    anchor: Body | undefined;
  for (const b of s.bodies) {
    const distance = eye.distanceTo(new Vector3(...b.center));
    const { near, far } = limits(s, b);
    const altitude = distance - b.radius;
    if (distance >= near && distance <= far && altitude < closest) {
      anchor = b;
      closest = altitude;
    }
  }
  return anchor;
}

export function orbitPose(s: System, b: Body, aspect: number): Pose {
  const { near, far } = limits(s, b);
  const direction = new Vector3(...b.approach).normalize();
  const base = Math.min(lens.orbitFov, maxFov(aspect));
  const width = Math.min(1, aspect);
  const rings = hasRings(b);
  const coverage = width * (rings ? lens.ringedCoverage : lens.orbitCoverage);
  // Fit the globe against the shorter axis and the full ring envelope
  // against the available width. Widen the lens when a moon limits the dolly.
  const subjects = [{ radius: b.radius, coverage }];
  if (rings)
    subjects.push({ radius: clearance(b), coverage: aspect * lens.ringWidth });
  const distance = clamp(
    Math.max(
      ...subjects.map(
        ({ radius, coverage }) =>
          radius * Math.sqrt(1 + 1 / (slope(base) * coverage) ** 2),
      ),
    ),
    near,
    far,
  );
  const required = Math.max(
    ...subjects.map(
      ({ radius, coverage }) =>
        radius / (Math.sqrt(distance ** 2 - radius ** 2) * coverage),
    ),
  );
  // Tall screens have ample room along the diagonal. Bank the ring plane
  // into that space when a close neighbor prevents backing up further.
  const bank = rings
    ? MathUtils.degToRad(lens.portraitRingBank) *
      (1 - MathUtils.smoothstep(aspect, 0.48, 0.85))
    : 0;
  return {
    eye: direction
      .clone()
      .multiplyScalar(distance)
      .add(new Vector3(...b.center)),
    rotation: facing(direction.negate()).multiply(
      new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), bank),
    ),
    fov: Math.min(maxFov(aspect), angle(required)),
  };
}
// Rotate the entire authored shot about world up. This preserves both the
// ring bank and polar approaches without rebuilding Euler angles each frame.
export function driftOrbit(p: Pose, b: Body, seconds: number): Pose {
  const center = new Vector3(...b.center);
  const yaw = new Quaternion().setFromAxisAngle(
    up,
    seconds * lens.orbitRadiansPerSecond,
  );
  return {
    eye: p.eye.clone().sub(center).applyQuaternion(yaw).add(center),
    rotation: yaw.multiply(p.rotation).normalize(),
    fov: p.fov,
  };
}

// Transport the old horizon to the new sightline, including polar views.
export function aimFrom(rotation: Quaternion, direction: Vector3) {
  return new Quaternion()
    .setFromUnitVectors(forward(rotation), direction.clone().normalize())
    .multiply(rotation)
    .normalize();
}
// Look straight down the selected world-space normal from a safe radius.
export function inspectPose(
  s: System,
  b: Body,
  aspect: number,
  normal: Vector3,
  rotation: Quaternion,
): Pose {
  return {
    eye: new Vector3(...b.center).addScaledVector(normal, limits(s, b).near),
    rotation: aimFrom(rotation, normal.clone().negate()),
    fov: Math.min(
      maxFov(aspect),
      hasRings(b) ? lens.ringedInspectFov : lens.inspectFov,
    ),
  };
}

export function turn(
  p: Pose,
  dx: number,
  dy: number,
  center?: Vector3,
  frame = new Quaternion(),
): Pose {
  // Yaw about the shot's original up axis. Repeated diagonal drags must
  // preserve the horizon, including deliberately banked portrait shots.
  const relative = frame.clone().invert().multiply(p.rotation);
  const angles = new Euler().setFromQuaternion(relative, "YXZ");
  angles.y += dx;
  angles.x = clamp(angles.x + dy, -Math.PI * 0.497, Math.PI * 0.497);
  angles.z = 0;
  const rotation = frame
    .clone()
    .multiply(new Quaternion().setFromEuler(angles))
    .normalize();
  const eye = center
    ? center
        .clone()
        .addScaledVector(forward(rotation), -center.distanceTo(p.eye))
    : p.eye;
  return { eye, rotation, fov: p.fov };
}
// Keep the same point of ground under the center of the lens as the
// horizon comes into view. Work from a centered orbit each time so a
// reversed zoom retraces the shot without accumulating pitch or roll.
export function approachSurface(p: Pose, b: Body): Pose {
  if (hasRings(b)) return p;
  const center = new Vector3(...b.center),
    radial = p.eye.clone().sub(center);
  const distance = radial.length(),
    ratio = distance / b.radius;
  const blend =
    1 - MathUtils.smoothstep(ratio - lens.lowOrbitRadii, 0, lens.tiltStart);
  if (!blend) return p;
  radial.normalize();
  const pitch = blend * lens.horizonFraction * Math.asin(1 / ratio);
  // In the center-eye-ground triangle the angle at the eye is pitch.
  const arc = Math.asin(Math.min(1, ratio * Math.sin(pitch))) - pitch;
  const vertical = up.clone().applyQuaternion(p.rotation);
  const eye = center
    .clone()
    .addScaledVector(radial, distance * Math.cos(arc))
    .addScaledVector(vertical, -distance * Math.sin(arc));
  const sight = center.addScaledVector(radial, b.radius).sub(eye);
  return { eye, rotation: aimFrom(p.rotation, sight), fov: p.fov };
}

export function magnify(
  s: System,
  p: Pose,
  factor: number,
  b?: Body,
  aspect = 1,
  track?: Pose,
  surfaceZoom = false,
): Pose {
  const cap = maxFov(aspect);
  const bound = (fov: number) => Math.min(cap, Math.max(lens.minFov, fov));
  if (!b) return { ...p, fov: bound(angle(slope(p.fov) * factor)) };
  const { near, far } = limits(s, b);
  const center = new Vector3(...b.center),
    offset = p.eye.clone().sub(center);
  // Dolly at the current focal length until a clearance limit is reached.
  // At either end, continue optically. On reversal undo that optical zoom
  // before moving again. This avoids jumps when switching from free look.
  const old = offset.length();
  const normal = slope(Math.min(track?.fov ?? lens.orbitFov, cap));
  const current = slope(p.fov);
  const desired = current * factor;
  const optical =
    factor < 1
      ? clamp(normal, desired, current)
      : clamp(normal, current, desired);
  const origin = surfaceZoom ? b.radius * lens.zoomOriginRadii : 0;
  const distance = clamp(
    origin + ((old - origin) * desired) / optical,
    near,
    far,
  );
  offset.setLength(distance);
  if (track) {
    // A horizon shot looks past the center. Back away along its original
    // sightline so the planet comes into view without steering the viewer.
    // Solve for the requested orbital radius. Reversing retraces the shot.
    const start = track.eye.clone().sub(center);
    const back = forward(track.rotation).negate();
    const depth = start.dot(back);
    const radius = start.length();
    if (depth > 0 && distance > radius) {
      const next = Math.sqrt(
        depth * depth + distance * distance - radius * radius,
      );
      offset.copy(start).addScaledVector(back, next - depth);
    } else offset.copy(start).setLength(distance);
  }
  return {
    ...p,
    eye: offset.add(center),
    fov: bound(angle(((old - origin) * desired) / (distance - origin))),
  };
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
  const { inclination, tilt, rings } = resolvePlanet(b);
  let radial: Vector3, direction: Vector3, vertical: Vector3;
  if (rings) {
    vertical = new Vector3(0, 1, 0).applyEuler(
      new Euler(inclination, 0, tilt, "ZXY"),
    );
    radial = new Vector3(...b.approach).projectOnPlane(vertical).normalize();
    if (radial.lengthSq() < 0.1)
      radial = new Vector3()
        .copy(Math.abs(vertical.y) < 0.9 ? up : new Vector3(1, 0, 0))
        .projectOnPlane(vertical)
        .normalize();
    radial.applyAxisAngle(vertical, seconds * lens.ringRadiansPerSecond);
    const tangent = vertical.clone().cross(radial);
    // Frame the limb consistently for other belt sizes. Leave more of
    // the planet visible when a portrait crop narrows the horizontal view.
    const limb = Math.asin(b.radius / closeRadius(b));
    const offset = MathUtils.lerp(
      -0.055,
      0.107,
      MathUtils.smoothstep(aspect, 0.5, 1.2),
    );
    direction = radial
      .clone()
      .negate()
      .addScaledVector(tangent, Math.tan(limb + offset))
      .addScaledVector(vertical, -0.139)
      .normalize();
    // Skim above the midplane with the far limb in view.
    radial
      .addScaledVector(
        vertical,
        ((0.031 + 0.72 * rings.thickness) * b.radius) / closeRadius(b),
      )
      .normalize();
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
      seconds * lens.lowRadiansPerSecond;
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
    // Navigation validates the orbit envelope once at construction. The
    // moving pass only needs the radius, even in systems with many moons.
    eye: center.addScaledVector(radial, closeRadius(b)),
    rotation,
    fov: Math.min(
      maxFov(aspect),
      MathUtils.lerp(
        lens.portraitLowFov,
        lens.lowFov,
        MathUtils.smoothstep(aspect, 0.5, 1.2),
      ),
    ),
  };
}
