import { expect, it, vi } from "vitest";
import { Group, Ray, Vector3 } from "three";
import { system, validateSystem } from "./system";
import { nearestSurface } from "./picking";
import { sphereLevel, sphereSegments, SpherePool } from "./geometry";
import { mapsFor } from "./textures";

it("adds moons in any order without new full maps and removes them as data", () => {
  const planets = system.bodies.filter((b) => !b.parentId);
  validateSystem({ ...system, bodies: planets });
  validateSystem({ ...system, bodies: [...system.bodies].reverse() });
  expect(new Set(system.bodies.flatMap(mapsFor))).toEqual(
    new Set(planets.flatMap(mapsFor)),
  );
  const [a, b] = planets;
  for (const parentId of [a.id, "missing", b.id]) {
    expect(() =>
      validateSystem({
        ...system,
        bodies: [
          { ...a, parentId },
          { ...b, parentId: a.id },
        ],
      }),
    ).toThrow(/Invalid parent/);
  }
});

it("picks the nearer surface and its outward direction, ignoring sky and hidden far sides", () => {
  const near = new Group(),
    far = new Group();
  near.name = "moon";
  near.position.set(0.6, 0, -3);
  far.name = "planet";
  far.position.z = -10;
  far.scale.setScalar(3);
  const ray = new Ray(new Vector3(), new Vector3(0, 0, -1));
  const hit = nearestSurface(ray, [far, near])!;
  expect(hit.id).toBe("moon");
  expect(hit.distance).toBeCloseTo(2.2);
  expect(hit.direction.distanceTo(new Vector3(-0.6, 0, 0.8))).toBeLessThan(
    1e-7,
  );
  ray.direction.negate();
  expect(nearestSurface(ray, [near, far])).toBeNull();
});

it("shares each sphere until teardown and spends fewer vertices on small or constrained views", () => {
  const pool = new SpherePool();
  const high = pool.get(sphereSegments(500, true, 1));
  const low = pool.get(sphereSegments(500, true, 0.5));
  const tiny = pool.get(sphereSegments(20, true, 1));
  expect(high.index!.count).toBeGreaterThan(low.index!.count);
  expect(low.index!.count).toBeGreaterThan(tiny.index!.count);
  expect(pool.get(sphereSegments(12, false, 1))).toBe(tiny);
  expect(pool.get(sphereSegments(12, false, 1), 1.05)).not.toBe(tiny);
  const dispose = vi.spyOn(tiny, "dispose");
  pool.dispose();
  pool.dispose();
  expect(dispose).toHaveBeenCalledTimes(1);
});

it("starts the finer grid on the same displaced triangle edges", () => {
  const pool = new SpherePool(),
    mesh = pool.get(80),
    coarse = pool.get(40);
  const pos = coarse.getAttribute("position");
  for (const [x, y] of [
    [0, 0],
    [13, 8],
    [14, 9],
    [13, 9],
    [79, 39],
    [80, 40],
  ]) {
    const index = y * 81 + x;
    for (const [name, round] of [
      ["parentA", Math.floor],
      ["parentB", Math.ceil],
    ] as const) {
      const parent = round(y / 2) * 41 + round(x / 2);
      expect(
        new Vector3()
          .fromBufferAttribute(mesh.getAttribute(name), index)
          .distanceTo(new Vector3().fromBufferAttribute(pos, parent)),
      ).toBeLessThan(1e-6);
    }
  }
  expect(sphereLevel(64, true, 1)).toEqual({ segments: 80, blend: 1 });
  expect(sphereLevel(64.00001, true, 1).blend).toBeLessThan(1e-8);
  pool.dispose();
});
