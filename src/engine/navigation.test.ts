import { expect, it } from "vitest";
import { Vector3 } from "three";
import { Navigation } from "./navigation";
import { clearance, system, validateSystem, type System } from "./system";
import { forward, limits, sunlightAt } from "./views";

it("keeps each authored transfer and low pass outside all clearance spheres", () => {
  for (const aspect of [0.46, 1.6]) {
    const n = new Navigation(system, aspect);
    for (const a of [null, ...system.bodies.map((b) => b.id)]) {
      for (const b of [null, ...system.bodies.map((b) => b.id)]) {
        n.snap(a);
        n.travel(b, a === b && b !== null);
        for (let i = 0; i <= 80; i++) {
          const p = n.trip!.path.sample(i / 80);
          for (const body of system.bodies)
            expect(
              p.eye.distanceTo(new Vector3(...body.center)),
            ).toBeGreaterThanOrEqual(clearance(body) - 1e-6);
          expect(p.rotation.length()).toBeCloseTo(1);
        }
        n.tick(n.trip!.path.duration);
        expect(n.active).toBe(b);
      }
    }
  }
});
it("preserves the actual inspection pose on cancel, including a low pass", () => {
  const n = new Navigation(system, 1.6);
  n.snap("halo", true);
  n.tick(0.5);
  n.rotate(0.5, -0.2);
  n.tick(1);
  const before = n.pose;
  expect(n.travel("ember")).toBe(true);
  expect(n.travel("lyra")).toBe(false);
  n.tick(2);
  expect(n.pose.eye.equals(before.eye)).toBe(false);
  n.cancel();
  expect(n.pose).toEqual(before);
  expect(n.low).toBe(true);
  expect(n.active).toBe("halo");
});
it("settles a flight on motion change, stays still and permits deliberate inspection", () => {
  const n = new Navigation(system, 1);
  n.travel("lyra");
  n.tick(1);
  n.setReduced(true);
  expect(n.active).toBe("lyra");
  expect(n.trip).toBeNull();
  const view = n.pose;
  n.tick(4);
  expect(n.pose).toEqual(view);
  n.rotate(0.6, 0.4);
  n.tick(0.01);
  const center = new Vector3(...n.body!.center);
  expect(n.pose.eye.equals(view.eye)).toBe(false);
  expect(
    forward(n.pose.rotation).angleTo(center.clone().sub(n.pose.eye)),
  ).toBeLessThan(1e-6);
  n.zoom(-20);
  n.tick(0.01);
  expect(n.pose.eye.distanceTo(center)).toBeCloseTo(
    limits(system, n.body!).near,
  );
  n.setMode("look");
  const eye = n.pose.eye.clone();
  n.rotate(2, 0.3);
  n.tick(0.01);
  expect(n.pose.eye).toEqual(eye);
  n.travel(null);
  expect(n.active).toBeNull();
});
it("accepts another configured body without changing navigation", () => {
  const extended: System = {
    ...system,
    bodies: [
      ...system.bodies,
      {
        ...system.bodies[2],
        id: "test-moon",
        name: "Moon",
        center: [90, 50, 130],
      },
    ],
  };
  validateSystem(extended);
  const n = new Navigation(extended, 1.5);
  n.travel("test-moon");
  n.skip();
  expect(n.body?.name).toBe("Moon");
  expect(() =>
    validateSystem({ ...system, bodies: [...system.bodies, system.bodies[0]] }),
  ).toThrow();
  expect(() =>
    validateSystem({ ...system, home: system.bodies[0].center }),
  ).toThrow();
});
it("occludes a distant sun with a foreground body only", () => {
  const eye = new Vector3(),
    sun = new Vector3(0, 0, -1);
  const blocker = {
    ...system.bodies[0],
    center: [0, 0, -10] as [number, number, number],
  };
  expect(sunlightAt(eye, sun, [blocker], 0.0075)).toBe(0);
  expect(sunlightAt(eye, sun.negate(), [blocker], 0.0075)).toBe(1);
});

it("paces transfers and local passes separately without whip pans or abrupt zooms", () => {
  let fastestPan = 0;
  for (const aspect of [0.46, 1.6]) {
    const n = new Navigation(system, aspect);
    for (const from of [null, ...system.bodies.map((b) => b.id)]) {
      for (const { id } of system.bodies) {
        n.snap(from);
        n.travel(id, from === id);
        const path = n.trip!.path;
        expect(path.duration).toBeGreaterThanOrEqual(from === id ? 7 : 13);
        expect(path.duration).toBeLessThanOrEqual(from === id ? 11 : 20);
        const maxFov = Math.max(path.sample(0).fov, path.sample(1).fov);
        let last = path.sample(0);
        for (let i = 1; i <= 360; i++) {
          const pose = path.sample(i / 360);
          const rate =
            (last.rotation.angleTo(pose.rotation) * 360) / path.duration;
          fastestPan = Math.max(fastestPan, rate);
          expect(pose.fov).toBeLessThanOrEqual(maxFov + 1.3);
          last = pose;
        }
      }
    }
  }
  expect((fastestPan * 180) / Math.PI).toBeLessThan(38);
});

it("eases into orbital drift consistently across different frame steps", () => {
  for (const low of [false, true]) {
    const a = new Navigation(system, 1.6),
      b = new Navigation(system, 1.6);
    for (const n of [a, b]) {
      n.travel("aster", low);
      n.tick(n.trip!.path.duration);
    }
    const arrival = a.pose.eye.clone();
    a.tick(0.1);
    const initial = arrival.distanceTo(a.pose.eye);
    a.tick(0.9);
    const cruising = a.pose.eye.clone();
    a.tick(0.1);
    expect(initial).toBeGreaterThan(0);
    expect(initial).toBeLessThan(0.2 * cruising.distanceTo(a.pose.eye));
    for (let i = 0; i < 66; i++) b.tick(1 / 60);
    expect(a.pose.eye.distanceTo(b.pose.eye)).toBeLessThan(1e-8);
    expect(a.pose.rotation.angleTo(b.pose.rotation)).toBeLessThan(1e-6);
  }
});
