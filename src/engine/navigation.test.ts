import { expect, it } from "vitest";
import { Euler, MathUtils, PerspectiveCamera, Vector3 } from "three";
import { cameraSettings } from "./cameraSettings";
import { resolvePlanet } from "./features";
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
        expect(path.duration).toBe(from === id ? 1.5 : 3);
        const maxFov = Math.max(path.sample(0).fov, path.sample(1).fov);
        let last = path.sample(0);
        for (let i = 1; i <= 360; i++) {
          const pose = path.sample(i / 360);
          const rate =
            (last.rotation.angleTo(pose.rotation) * 360) / path.duration;
          fastestPan = Math.max(fastestPan, rate);
          expect(pose.fov).toBeLessThanOrEqual(maxFov + 1e-8);
          last = pose;
        }
      }
    }
  }
  // Even a near reversal should stay below three degrees per 60 Hz frame.
  expect(MathUtils.radToDeg(fastestPan) / 60).toBeLessThan(3);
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

it("uses independent per-instance timing for home, transfers, local moves and stationary turns", () => {
  const n = new Navigation(system, 1.6, {
    transferSeconds: 4,
    localSeconds: 0.8,
  });
  n.travel("selene");
  n.tick(2);
  expect(n.progress).toBeCloseTo(0.5);
  n.tick(2);
  n.travel("selene");
  expect(n.trip?.path.duration).toBe(0.8);
  n.skip();
  n.travel("selene", true);
  expect(n.trip?.path.duration).toBe(0.8);
  n.skip();
  n.travel(null);
  expect(n.trip?.path.duration).toBe(4);
  const fresh = new Navigation(system, 1.6, { localSeconds: 1 });
  fresh.travel("rime");
  for (let i = 0; i < 179; i++) fresh.tick(1 / 60);
  expect(fresh.active).toBeNull();
  fresh.tick(1 / 60);
  expect(fresh.active).toBe("rime");
  expect(() => new Navigation(system, 1, { localSeconds: 0 })).toThrow();
  expect(
    () => new Navigation(system, 1, { transferSeconds: Infinity }),
  ).toThrow();
});

it("centers surface hits at a safe altitude and holds them until another intent", () => {
  for (const body of system.bodies) {
    const n = new Navigation(system, 1.6);
    n.snap(body.id);
    const center = new Vector3(...body.center);
    const direction = new Vector3(0, 4, 0);
    const hit = center.clone().addScaledVector(direction, body.radius / 4);
    const oldDistance = n.pose.eye.distanceTo(hit);
    expect(n.inspect(body.id, direction)).toBe(true);
    expect(n.trip?.inspecting).toBe(true);
    expect(n.trip?.path.duration).toBe(1.5);
    direction.setScalar(0);
    for (let i = 0; i < 120; i++) {
      n.tick(1 / 80);
      for (const other of system.bodies)
        expect(
          n.pose.eye.distanceTo(new Vector3(...other.center)),
        ).toBeGreaterThanOrEqual(clearance(other) - 1e-7);
    }
    expect(n.inspecting).toBe(true);
    expect(n.low).toBe(true);
    expect(n.mode).toBe("look");
    expect(n.pose.eye.distanceTo(hit)).toBeLessThan(oldDistance);
    expect(forward(n.pose.rotation).angleTo(hit.sub(n.pose.eye))).toBeLessThan(
      1e-6,
    );
    const inspected = n.pose;
    expect(n.tick(20)).toBe(false);
    expect(n.pose).toEqual(inspected);
    n.travel(body.id);
    n.tick(0.4);
    n.cancel();
    expect(n.pose).toEqual(inspected);
    expect(n.inspecting).toBe(true);
    n.travel(body.id);
    n.skip();
    expect(n.inspecting).toBe(false);
    expect(n.low).toBe(false);
    expect(n.mode).toBe("orbit");
  }
});

it("routes inspection through cancellation, busy rejection, skip and reduced motion", () => {
  const n = new Navigation(system, 1);
  const hit = new Vector3(0.7, 0.4, 0.3);
  const start = n.pose;
  expect(n.inspect("missing", hit)).toBe(false);
  expect(n.inspect("aster", new Vector3())).toBe(false);
  expect(n.inspect("aster", new Vector3(NaN, 0, 1))).toBe(false);
  expect(n.inspect("aster", hit)).toBe(true);
  expect(n.trip?.path.duration).toBe(3);
  expect(n.inspect("halo", hit)).toBe(false);
  n.tick(1);
  n.cancel();
  expect(n.pose).toEqual(start);
  expect(n.inspecting).toBe(false);
  n.inspect("aster", hit);
  n.skip();
  const arrival = n.pose;
  n.snap(null);
  n.inspect("aster", hit);
  n.tick(0.5);
  n.setReduced(true);
  expect(n.pose).toEqual(arrival);
  n.snap(null);
  expect(n.inspect("aster", hit)).toBe(true);
  expect(n.trip).toBeNull();
  expect(n.pose).toEqual(arrival);
  expect(n.inspecting).toBe(true);
});

it("bounds both lens axes and keeps the authored horizon after a closed sequence of drags", () => {
  for (const aspect of [390 / 844, 1.6, 32 / 9]) {
    const n = new Navigation(system, aspect);
    n.setReduced(true);
    for (const [id, low] of [
      [null, false],
      ["aster", true],
      ["halo", false],
    ] as const) {
      n.snap(id, low);
      const start = n.pose.rotation.clone();
      for (const [dx, dy] of [
        [0.9, 0],
        [0, 0.7],
        [-0.9, 0],
        [0, -0.7],
      ]) {
        n.rotate(dx, dy);
        n.tick(0);
      }
      expect(start.angleTo(n.pose.rotation)).toBeLessThan(1e-6);
      n.zoom(15);
      n.tick(0);
      const width =
        2 * Math.atan(aspect * Math.tan(MathUtils.degToRad(n.pose.fov / 2)));
      expect(n.pose.fov).toBeLessThanOrEqual(
        cameraSettings.maxVerticalFov + 1e-8,
      );
      expect(MathUtils.radToDeg(width)).toBeLessThanOrEqual(
        cameraSettings.maxHorizontalFov + 1e-8,
      );
      n.zoom(-30);
      n.tick(0);
      expect(n.pose.fov).toBeCloseTo(cameraSettings.minFov);
    }
  }
});

it("refits portrait rings smoothly, including when the viewport changes mid-flight", () => {
  const aspect = 390 / 844;
  const n = new Navigation(system, 1.6);
  n.travel("halo");
  n.tick(1);
  const before = n.pose;
  n.resize(aspect);
  expect(n.pose).toEqual(before);
  const end = n.trip!.path.sample(1);
  n.tick(2);
  expect(n.pose).toEqual(end);
  n.tick(cameraSettings.reframeSeconds / 2);
  expect(n.pose.eye.equals(end.eye)).toBe(false);
  const midway = n.pose.eye.clone();
  n.tick(cameraSettings.reframeSeconds / 2);
  expect(n.pose.eye.equals(midway)).toBe(false);
  const camera = new PerspectiveCamera(n.pose.fov, aspect, 0.01, 4000);
  camera.position.copy(n.pose.eye);
  camera.quaternion.copy(n.pose.rotation);
  camera.updateMatrixWorld();
  const b = n.body!;
  const { inclination, tilt } = resolvePlanet(b);
  for (let i = 0; i < 360; i++) {
    const a = MathUtils.degToRad(i);
    const rim = new Vector3(Math.cos(a), 0, Math.sin(a))
      .multiplyScalar(1.79 * b.radius)
      .applyEuler(new Euler(inclination, 0, tilt, "ZXY"))
      .add(new Vector3(...b.center))
      .project(camera);
    expect(Math.abs(rim.x)).toBeLessThan(0.92);
    expect(Math.abs(rim.y)).toBeLessThan(0.92);
  }
  const frame = n.pose.rotation.clone();
  n.tick(0.02);
  expect(n.pose.rotation.angleTo(frame)).toBeLessThan(0.001);
});

it("damps simultaneous drag and zoom consistently across frame rates", () => {
  const coarse = new Navigation(system, 1.6);
  const fine = new Navigation(system, 1.6);
  for (const n of [coarse, fine]) {
    n.snap("aster");
    n.rotate(0.4, -0.32);
    n.zoom(-1.3);
  }
  const start = coarse.pose;
  coarse.tick(0.05);
  const halfway = coarse.pose;
  expect(start.rotation.angleTo(halfway.rotation)).toBeGreaterThan(0);
  coarse.tick(0.45);
  expect(halfway.rotation.angleTo(coarse.pose.rotation)).toBeGreaterThan(0);
  for (let i = 0; i < 30; i++) fine.tick(1 / 60);
  expect(coarse.pose.eye.distanceTo(fine.pose.eye)).toBeLessThan(1e-8);
  expect(coarse.pose.rotation.angleTo(fine.pose.rotation)).toBeLessThan(1e-6);
  expect(coarse.pose.fov).toBeCloseTo(fine.pose.fov, 7);
});

it("keeps Home exact and pulls back along the opening sightline, even after looking around", () => {
  for (const aspect of [1.6, 390 / 844]) {
    const n = new Navigation(system, aspect);
    n.setReduced(true);
    const start = n.pose;
    expect(n.pivot?.id).toBe("aster");
    n.rotate(0.2, 0.05);
    n.tick(0);
    const bearing = n.pose.rotation.clone();
    n.zoom(1.1);
    n.tick(0);
    expect(n.pose.eye.distanceTo(start.eye)).toBeGreaterThan(10);
    expect(n.pose.rotation.angleTo(bearing)).toBeLessThan(1e-6);
    expect(n.active).toBeNull();
    n.zoom(-1.1);
    n.tick(0);
    expect(n.pose.eye.distanceTo(start.eye)).toBeLessThan(1e-8);
    expect(n.pose.fov).toBeCloseTo(start.fov);
    n.setMode("orbit");
    n.rotate(0.25, 0);
    n.tick(0);
    expect(n.pose.eye.distanceTo(start.eye)).toBeGreaterThan(1);
    n.snap(null);
    expect(n.pose).toEqual(start);
  }
});

it("gives Home, look, low passes and inspection the full safe orbit zoom range", () => {
  for (const aspect of [1.6, 390 / 844]) {
    const n = new Navigation(system, aspect);
    n.setReduced(true);
    const check = () => {
      const body = n.pivot!,
        center = new Vector3(...body.center);
      const { near, far } = limits(system, body);
      n.zoom(20);
      n.tick(0);
      expect(n.pose.eye.distanceTo(center)).toBeCloseTo(far);
      n.zoom(-20);
      n.tick(0);
      expect(n.pose.eye.distanceTo(center)).toBeCloseTo(near);
    };
    check();
    for (const body of system.bodies) {
      n.snap(body.id);
      n.setMode("look");
      n.rotate(0.8, 0.22);
      n.tick(0);
      check();
      n.snap(body.id, true);
      check();
      n.inspect(body.id, new Vector3(1, 0, 0));
      check();
    }
  }
  const distant = new Navigation({ ...system, home: [2000, 0, 0] }, 1.6);
  expect(distant.pivot).toBeUndefined();
  distant.zoom(1);
  distant.tick(1);
  expect(distant.pose.eye.toArray()).toEqual([2000, 0, 0]);
});

it("descends continuously around the centered patch and exactly reverses across the low orbit boundary", () => {
  for (const aspect of [1.6, 390 / 844]) {
    const n = new Navigation(system, aspect);
    n.setReduced(true);
    n.snap("ember");
    const start = n.pose,
      b = n.body!,
      center = new Vector3(...b.center);
    const ground = start.eye
      .clone()
      .sub(center)
      .setLength(b.radius)
      .add(center);
    let changes = 0;
    for (const sign of [-1, 1])
      for (let i = 0; i < 320; i++) {
        const prev = n.pose,
          low = n.low;
        n.zoom(sign * 0.01);
        n.tick(0);
        if (low !== n.low) changes++;
        expect(n.trip).toBeNull();
        expect(n.pose.eye.distanceTo(center)).toBeGreaterThan(clearance(b));
        expect(prev.rotation.angleTo(n.pose.rotation)).toBeLessThan(0.04);
        expect(
          forward(n.pose.rotation).angleTo(ground.clone().sub(n.pose.eye)),
        ).toBeLessThan(1e-6);
        if (sign === -1 && i === 319) {
          expect(n.low).toBe(true);
          expect(start.rotation.angleTo(n.pose.rotation)).toBeGreaterThan(0.6);
        }
      }
    expect(changes).toBe(2);
    expect(n.low).toBe(false);
    expect(n.pose.eye.distanceTo(start.eye)).toBeLessThan(1e-8);
    expect(n.pose.rotation.angleTo(start.rotation)).toBeLessThan(1e-6);
    expect(n.pose.fov).toBeCloseTo(start.fov);
  }
});

it("releases inspection on pullback and keeps ring approaches outside the rings", () => {
  const n = new Navigation(system, 1.6);
  n.setReduced(true);
  n.inspect("ember", new Vector3(0, 1, 0), "atlas");
  n.zoom(2);
  n.tick(0);
  expect(n.inspecting).toBe(false);
  expect(n.landmark).toBeUndefined();
  expect(n.low).toBe(false);
  n.snap("halo");
  n.zoom(-5);
  n.tick(0);
  expect(n.low).toBe(true);
  expect(n.pose.eye.distanceTo(new Vector3(...n.body!.center))).toBeGreaterThan(
    clearance(n.body!),
  );
});

it("keeps a drag during orbit recentering continuous and outside the globe", () => {
  const n = new Navigation(system, 1.6);
  n.snap("ember", true);
  n.rotate(1.7, 0.2);
  n.tick(1);
  n.setMode("orbit");
  n.tick(0.03);
  const before = n.pose;
  n.rotate(0.24, 0.1);
  expect(n.pose).toEqual(before);
  const b = n.body!,
    center = new Vector3(...b.center);
  let turned = false;
  for (let i = 0; i < 80; i++) {
    const prior = n.pose;
    n.tick(1 / 120);
    expect(n.pose.eye.distanceTo(center)).toBeGreaterThan(clearance(b));
    const angle = n.pose.rotation.angleTo(prior.rotation);
    expect(angle).toBeLessThan(0.4);
    if (i > 25 && angle > 0.0001) turned = true;
  }
  expect(turned).toBe(true);
});

it("frames the portrait Home above a level limb without moving the desktop camera", () => {
  const n = new Navigation(system, 1.6);
  const desktop = n.pose;
  expect(desktop.eye.toArray()).toEqual(system.home);
  expect(desktop.fov).toBe(cameraSettings.homeFov);
  expect(
    forward(desktop.rotation).distanceTo(new Vector3(...system.facing)),
  ).toBeLessThan(1e-8);
  const center = new Vector3(...n.homeBody!.center);
  const altitude = desktop.eye.distanceTo(center);
  for (const aspect of [1.001, 1, 0.999, 0.75, 390 / 844]) {
    const previous = n.pose;
    n.resize(aspect);
    n.tick(cameraSettings.reframeSeconds / 2);
    expect(n.pose.eye.distanceTo(center)).toBeCloseTo(altitude);
    n.tick(cameraSettings.reframeSeconds);
    if (Math.abs(aspect - 1) < 0.002 && previous !== desktop)
      expect(Math.abs(n.pose.fov - previous.fov)).toBeLessThan(0.1);
  }
  const camera = new PerspectiveCamera(n.pose.fov, 390 / 844, 0.01, 4000);
  camera.position.copy(n.pose.eye);
  camera.quaternion.copy(n.pose.rotation);
  camera.updateMatrixWorld();
  const halo = new Vector3(
    ...system.bodies.find((b) => b.id === "halo")!.center,
  ).project(camera);
  expect(Math.abs(halo.x)).toBeLessThan(0.25);
  expect(halo.y).toBeGreaterThan(0.2);
  expect(halo.y).toBeLessThan(0.6);
  const down = center
    .clone()
    .sub(n.pose.eye)
    .normalize()
    .applyQuaternion(n.pose.rotation.clone().invert());
  expect(Math.abs(down.x)).toBeLessThan(0.15);
  expect(down.y).toBeLessThan(-0.85);
  n.resize(1.6);
  n.tick(cameraSettings.reframeSeconds);
  expect(n.pose).toEqual(desktop);
});
