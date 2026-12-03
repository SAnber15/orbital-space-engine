import { expect, it } from "vitest";
import { Quaternion, Vector3 } from "three";
import { planFlight, type Pose, type Obstacle } from "./flight";

const origin = new Vector3();
const pose = (x: number, y: number, z: number): Pose => ({
  eye: new Vector3(x, y, z),
  rotation: new Quaternion(),
  fov: 52,
});
const sphere = (x: number, y: number, z: number, radius: number): Obstacle => ({
  center: new Vector3(x, y, z),
  radius,
});

it("is seekable, leaves the source untouched and settles exactly on the authored framing", () => {
  const from = pose(-8, 1, 17),
    to = pose(2, 0, 4);
  to.rotation.setFromAxisAngle(new Vector3(0, 1, 0), 0.42);
  to.fov = 43;
  const flight = planFlight(from, to, origin, [sphere(0, 0, 0, 2)]);
  const mid = flight.sample(0.5);
  expect(flight.sample(-10)).toEqual(from);
  expect(flight.sample(10)).toEqual(to);
  flight.sample(0.5).eye.setScalar(99);
  expect(flight.sample(0.5)).toEqual(mid);
  expect(mid.eye.distanceTo(from.eye)).toBeGreaterThan(
    flight.sample(0.05).eye.distanceTo(from.eye) * 4,
  );
  expect(mid.eye.distanceTo(to.eye)).toBeGreaterThan(
    flight.sample(0.95).eye.distanceTo(to.eye) * 4,
  );
  expect(flight.duration).toBeGreaterThanOrEqual(11);
  expect(flight.duration).toBeLessThanOrEqual(20);
});
it("turns and zooms without inventing translation when already at the target", () => {
  const a = pose(0, 2, 0),
    b = pose(0, 2, 0);
  b.rotation.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
  b.fov = 30;
  const mid = planFlight(a, b, a.eye, []).sample(0.5);
  expect(mid.eye).toEqual(a.eye);
  expect(mid.rotation.angleTo(a.rotation)).toBeCloseTo(Math.PI / 2);
  expect(mid.fov).toBe(41);
});
it("skims the far side without a pole flip, including approaches starting just above the limb", () => {
  const from = pose(0, 10.0001, 0),
    to = pose(0, -10.0001, 0);
  from.rotation.setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
  to.rotation.setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
  const flight = planFlight(from, to, origin, [sphere(0, 0, 0, 10)]);
  let last = from;
  for (let i = 1; i <= 640; i++) {
    const p = flight.sample(i / 640);
    expect(p.eye.length()).toBeGreaterThanOrEqual(10 - 1e-8);
    expect(last.rotation.angleTo(p.rotation)).toBeLessThan(0.08);
    expect(p.rotation.length()).toBeCloseTo(1);
    last = p;
  }
});
it("detours around multiple blockers, small moons and narrow gaps on arbitrary axes", () => {
  const bodies = [
    sphere(0, 0, 0, 12),
    sphere(24.1, 0, 0, 12),
    sphere(15, 0, -39, 1.1),
    sphere(-14, 6, 44, 13),
    sphere(0, 0, -120, 32),
  ];
  let minimum = Infinity,
    maxStep = 0;
  for (let i = 0; i < 28; i++) {
    const first = bodies[i % bodies.length],
      second = bodies[(i + 2) % bodies.length];
    const a = pose(0, 0, 0),
      b = pose(0, 0, 0);
    a.eye
      .setFromSphericalCoords(first.radius * 1.0001, i * 0.83, i * 1.31)
      .add(first.center);
    b.eye
      .setFromSphericalCoords(second.radius * 1.0001, i * 1.43, i * 2.05)
      .add(second.center);
    const flight = planFlight(a, b, second.center, bodies);
    let last = a;
    for (let j = 1; j <= 500; j++) {
      const p = flight.sample(j / 500);
      for (const body of bodies)
        minimum = Math.min(
          minimum,
          p.eye.distanceTo(body.center) - body.radius,
        );
      maxStep = Math.max(maxStep, last.rotation.angleTo(p.rotation));
      last = p;
    }
  }
  expect(minimum).toBeGreaterThanOrEqual(-1e-8);
  expect(maxStep).toBeLessThan(0.11);
});
it("keeps the destination in frame during cruise and resolves a small world's approach gradually", () => {
  const flight = planFlight(pose(0, 0, 950), pose(0, 0, 3), origin, [
    sphere(0, 0, 0, 1),
  ]);
  const mid = flight.sample(0.5),
    forward = new Vector3(0, 0, -1).applyQuaternion(mid.rotation);
  expect(forward.angleTo(mid.eye.clone().negate())).toBeLessThan(0.02);
  expect(mid.eye.length()).toBeLessThan(200);
  expect(mid.eye.length()).toBeGreaterThan(12);
  expect(Math.abs(mid.eye.x)).toBeGreaterThan(0.25);
});

it.each([1, 0.1])(
  "bends smoothly past a moon of radius %s below the route spacing",
  (radius) => {
    const start = pose(0, 0, 880),
      end = pose(0, 0, 8);
    const direct = planFlight(start, end, origin, []);
    const moon = { center: direct.sample(0.4).eye, radius };
    const rerouted = planFlight(start, end, origin, [moon]);
    let previous = start;
    let velocity: Vector3 | undefined;
    for (let i = 1; i <= 1200; i++) {
      const current = rerouted.sample(i / 1200);
      expect(current.eye.distanceTo(moon.center)).toBeGreaterThanOrEqual(
        moon.radius - 1e-8,
      );
      expect(previous.rotation.angleTo(current.rotation)).toBeLessThan(0.03);
      const step = current.eye.clone().sub(previous.eye);
      if (velocity) expect(velocity.angleTo(step)).toBeLessThan(0.2);
      velocity = step;
      previous = current;
    }
  },
);

it("returns to an arbitrary shot even when the aim point coincides with its endpoint", () => {
  const start = pose(-2, 1, 3),
    end = pose(0, 0, 0);
  end.rotation.setFromAxisAngle(new Vector3(0, 1, 0), 2.7);
  const flight = planFlight(start, end, end.eye, []);
  expect(flight.sample(0.999).rotation.angleTo(end.rotation)).toBeLessThan(
    0.001,
  );
  expect(flight.sample(1)).toEqual(end);
});
