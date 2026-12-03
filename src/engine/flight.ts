import {
  CatmullRomCurve3,
  MathUtils,
  Matrix4,
  Quaternion,
  Vector3,
} from "three";

/** World coordinates in thousands of km, vertical field of view in degrees. */
export type Pose = { eye: Vector3; rotation: Quaternion; fov: number };
/** Include rings and the camera's near-plane margin in the exclusion radius. */
export type Obstacle = { center: Vector3; radius: number };

const { clamp, lerp, smoothstep } = MathUtils;
const forward = new Vector3(0, 0, -1);
const rollAxis = new Vector3(0, 0, 1);
const copyPose = (p: Pose): Pose => ({
  eye: p.eye.clone(),
  rotation: p.rotation.clone(),
  fov: p.fov,
});

function perpendicular(axis: Vector3, preferred: Vector3) {
  const side = preferred.clone().projectOnPlane(axis);
  if (side.lengthSq() < 1e-10)
    side.set(Math.abs(axis.y) < 0.9 ? 0 : 1, 1, 0).projectOnPlane(axis);
  return side.normalize();
}

// Replace the part of a route inside a clearance sphere with the short arc
// between its entry and exit. Test whole segments, even for very small moons.
// The first or last point may already be in the extra clearance envelope.
function skirt(
  path: Vector3[],
  center: Vector3,
  radius: number,
  side: Vector3,
) {
  let first = -1,
    last = -1;
  const entry = new Vector3(),
    exit = new Vector3();
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i];
    const d = b.clone().sub(a);
    const length = d.length();
    if (!length) continue;
    d.divideScalar(length);
    const offset = center.clone().sub(a);
    const along = offset.dot(d);
    const halfSquared = radius ** 2 - offset.cross(d).lengthSq();
    if (halfSquared <= 0) continue;
    const half = Math.sqrt(halfSquared);
    const lo = Math.max(0, along - half),
      hi = Math.min(length, along + half);
    if (lo >= hi) continue;
    if (first < 0) {
      first = i;
      entry.copy(a).addScaledVector(d, lo);
    }
    last = i;
    exit.copy(a).addScaledVector(d, hi);
  }
  if (first < 0) return path;
  const a = entry.sub(center),
    b = exit.sub(center);
  const startRadius = a.length(),
    endRadius = b.length();
  const angle = a.angleTo(b);
  a.normalize();
  const tangent = b.clone().normalize().projectOnPlane(a);
  if (tangent.lengthSq() < 1e-12) tangent.copy(perpendicular(a, side));
  tangent.normalize();
  const result = path.slice(0, first);
  const steps = Math.max(1, Math.ceil(angle / 0.18));
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const r = lerp(startRadius, endRadius, f);
    const lift = (radius - r) * Math.sin(f * Math.PI) * Math.min(1, angle);
    result.push(
      center
        .clone()
        .addScaledVector(a, (r + lift) * Math.cos(angle * f))
        .addScaledVector(tangent, (r + lift) * Math.sin(angle * f)),
    );
  }
  return result.concat(path.slice(last));
}

// Chords of an arc can graze a surface, especially for a near-surface
// endpoint. Project the final interpolated position too, between samples.
function outside(point: Vector3, obstacles: Obstacle[]) {
  for (const { center, radius } of obstacles) {
    if (point.distanceToSquared(center) >= radius * radius) continue;
    point.sub(center);
    if (!point.lengthSq()) point.set(0, 1, 0);
    point.setLength(radius).add(center);
  }
  return point;
}

// Ease velocity over the start and end of a shot with a constant middle.
// Integrating smoothstep gives continuous speed and acceleration at the joins.
function glide(t: number, depart: number, arrive: number) {
  const area = 1 - (depart + arrive) * 0.5;
  const ramp = (x: number) => x * x * x * (1 - 0.5 * x);
  if (t < depart) return (depart * ramp(t / depart)) / area;
  if (t > 1 - arrive) return 1 - (arrive * ramp((1 - t) / arrive)) / area;
  return (t - 0.5 * depart) / area;
}

function route(start: Pose, end: Pose, focus: Vector3, obstacles: Obstacle[]) {
  const axis = end.eye.clone().sub(start.eye).normalize();
  const distance = start.eye.distanceTo(end.eye);
  const preferred = new Vector3(1, 0.45, 0).applyQuaternion(start.rotation);
  const offset = end.eye.clone().sub(focus).projectOnPlane(axis);
  // Approach from the same side as the final orbit when possible.
  const side = perpendicular(
    axis,
    offset.length() > distance * 0.015 ? offset : preferred,
  );
  let path = Array.from({ length: 33 }, (_, i) => {
    const t = i / 32;
    // Carry a broad lateral offset a little longer on approach for parallax.
    return start.eye
      .clone()
      .lerp(end.eye, t)
      .addScaledVector(side, distance * (0.36 + 0.18 * t) * t * (1 - t));
  });
  for (const body of obstacles) {
    // Keep the clearance envelopes disjoint, including tight moon passages.
    // On a long transfer, waiting until the literal limb of a tiny moon to
    // turn would produce a sharp swerve. Start that detour earlier, unless
    // the shot itself starts or finishes right beside the body.
    const room =
      Math.min(
        start.eye.distanceTo(body.center),
        end.eye.distanceTo(body.center),
      ) - body.radius;
    const bypass = Math.min(distance * 0.004, room * 0.5);
    let margin = Math.min(
      Math.max(body.radius * 0.24, bypass),
      distance * 0.08,
    );
    for (const other of obstacles) {
      if (body === other) continue;
      const gap =
        body.center.distanceTo(other.center) - body.radius - other.radius;
      margin = Math.min(margin, Math.max(0, gap * 0.4));
    }
    path = skirt(path, body.center, body.radius + margin, side);
  }
  const points = path.filter(
    (p, i) => !i || p.distanceToSquared(path[i - 1]) > 1e-18,
  );
  // An obstacle can meet the direct path at a steep angle. Round the
  // transition before fitting the spline. Weight by chord length, with
  // enough separation to avoid a kink where a knot almost meets an exit.
  for (let pass = 0; pass < 5; pass++) {
    const original = points.slice();
    for (let i = 1; i < points.length - 1; i++) {
      const a = original[i - 1],
        p = original[i],
        b = original[i + 1];
      const left = a.distanceTo(p),
        right = p.distanceTo(b);
      if (left + right === 0) continue;
      const line = a.clone().lerp(b, clamp(left / (left + right), 0.2, 0.8));
      points[i] = outside(p.clone().lerp(line, 0.55), obstacles);
    }
  }
  const spline = new CatmullRomCurve3(points);
  const samples = [start.eye.clone()];
  // Resolve small nearby objects more finely than distant empty space.
  function append(
    lo: number,
    a: Vector3,
    hi: number,
    b: Vector3,
    depth: number,
  ) {
    const length = a.distanceTo(b);
    let nearest = Math.max(distance * 1e-5, a.distanceTo(focus));
    for (const body of obstacles)
      nearest = Math.min(nearest, a.distanceTo(body.center));
    if (depth < 14 && (depth < 2 || length > nearest * 0.055)) {
      const mid = (lo + hi) / 2;
      const p = outside(spline.getPoint(mid), obstacles);
      append(lo, a, mid, p, depth + 1);
      append(mid, p, hi, b, depth + 1);
    } else if (length > 1e-12) samples.push(b);
  }
  const n = points.length - 1;
  for (let i = 0; i < n; i++)
    append(i / n, points[i], (i + 1) / n, points[i + 1], 0);
  return samples;
}

/**
 * Plan once, then sample in any order. Endpoints must be outside disjoint
 * exclusion spheres. The caller owns the clock, pause, skip and cancellation.
 */
export function planFlight(
  start: Pose,
  end: Pose,
  focus: Vector3,
  obstacles: Obstacle[],
  local = false,
) {
  const from = copyPose(start),
    to = copyPose(end);
  const distance = from.eye.distanceTo(to.eye);
  const turn = from.rotation.angleTo(to.rotation);
  if (distance < 1e-7)
    return {
      duration: 1.4 + turn * 1.75,
      sample(t: number): Pose {
        const u = smoothstep(t, 0, 1);
        return {
          eye: from.eye.clone().lerp(to.eye, u),
          rotation: from.rotation.clone().slerp(to.rotation, u),
          fov: lerp(from.fov, to.fov, u),
        };
      },
    };
  const bounds = obstacles.map(({ center, radius }) => ({
    center: center.clone(),
    radius,
  }));
  const points = route(from, to, focus, bounds);
  const last = points.length - 1;
  const directions = points.map((p) => focus.clone().sub(p).normalize());
  // Home or an arbitrary camera shot may pass through its aim point. In that
  // case interpolate the authored orientation instead of spinning around it.
  const track = points.every((p) => p.distanceTo(focus) > distance * 1e-4);
  const attitudes: Quaternion[] = [];
  const times = [0];
  for (let i = 1; i <= last; i++) {
    const a = points[i - 1],
      b = points[i],
      length = a.distanceTo(b);
    let nearest = Infinity;
    for (const { center } of bounds)
      nearest = Math.min(nearest, a.distanceTo(center));
    // Spend time in proportion to apparent scale change. A constant world
    // speed makes a small distant destination grow only in the last frame.
    const growth = track ? length / a.distanceTo(focus) : 0;
    const angle = track ? directions[i - 1].angleTo(directions[i]) : 0;
    times.push(
      times[i - 1] +
        length / distance +
        0.65 * growth +
        (0.27 * length) / nearest +
        0.65 * angle,
    );
  }
  if (track) {
    // Parallel transport the final horizon back along the sightline. A fixed
    // world-up lookAt can roll 180 degrees when the sightline crosses a pole.
    const finalForward = forward.clone().applyQuaternion(to.rotation);
    attitudes[last] = new Quaternion()
      .setFromUnitVectors(finalForward, directions[last])
      .multiply(to.rotation);
    for (let i = last - 1; i >= 0; i--)
      attitudes[i] = new Quaternion()
        .setFromUnitVectors(directions[i + 1], directions[i])
        .multiply(attitudes[i + 1])
        .normalize();
  }
  // Acquire the target near the departure horizon first. Spread any residual
  // twist needed to meet the arrival horizon over the entire transfer. Near a
  // pole the horizon is ambiguous, so keep the transported frame instead.
  const up = new Vector3(0, 1, 0).applyQuaternion(from.rotation);
  const firstAim =
    track && Math.abs(up.dot(directions[0])) < 0.99
      ? new Quaternion().setFromRotationMatrix(
          new Matrix4().lookAt(from.eye, focus, up),
        )
      : track
        ? attitudes[0]
        : from.rotation;
  const horizon = track
    ? attitudes[0].clone().invert().multiply(firstAim)
    : new Quaternion();
  const initialOffset = firstAim.clone().invert().multiply(from.rotation);
  const finalOffset = track
    ? attitudes[last].clone().invert().multiply(to.rotation)
    : new Quaternion();
  // Let the lens find a far-off target before translation gathers speed.
  // A low pass then pans away from the center toward the local horizon.
  const acquire = track ? from.rotation.angleTo(firstAim) / Math.PI : 0;
  const settle = finalOffset.angleTo(new Quaternion()) / Math.PI;
  const acquireBy = local ? 0.6 : 0.21 + 0.34 * acquire;
  const settleFrom = local ? 0.34 : 0.72 - 0.4 * settle;
  const duration = local
    ? clamp(7.2 + 0.45 * Math.log1p(distance) + 1.6 * (acquire + settle), 7, 11)
    : clamp(
        7.8 + 1.32 * Math.log1p(distance) + 3.0 * acquire + 0.27 * turn,
        11,
        20,
      );
  const bank =
    Math.sign(
      new Vector3(1, 0, 0).applyQuaternion(from.rotation).dot(directions[0]),
    ) || 1;
  function segment(u: number) {
    const target = u * times[last];
    let lo = 0,
      hi = last;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (times[mid] < target) lo = mid;
      else hi = mid;
    }
    return { lo, hi, f: (target - times[lo]) / (times[hi] - times[lo]) };
  }
  return {
    duration,
    sample(t: number): Pose {
      if (t <= 0) return copyPose(from);
      if (t >= 1) return copyPose(to);
      const u = glide(t, 0.14 + 0.18 * acquire, 0.16);
      const cruise = Math.sin(Math.PI * u);
      const { lo, hi, f } = segment(u);
      const eye = outside(points[lo].clone().lerp(points[hi], f), bounds);
      // A brief tracking delay lets a moving subject drift through frame
      // during a turn. Taper it to zero to meet both exact endpoint poses.
      const pan = segment(u - (0.22 / duration) * cruise);
      const rotation = track
        ? attitudes[pan.lo]
            .clone()
            .slerp(attitudes[pan.hi], pan.f)
            .multiply(new Quaternion().slerp(horizon, 1 - u))
            .multiply(
              new Quaternion().slerp(
                initialOffset,
                1 - smoothstep(t, 0, acquireBy),
              ),
            )
            .multiply(
              new Quaternion().slerp(finalOffset, smoothstep(t, settleFrom, 1)),
            )
        : from.rotation.clone().slerp(to.rotation, u);
      rotation.multiply(
        new Quaternion().setFromAxisAngle(
          rollAxis,
          bank * 0.038 * cruise * Math.cos(Math.PI * u),
        ),
      );
      return { eye, rotation, fov: lerp(from.fov, to.fov, u) + 1.2 * cruise };
    },
  };
}
