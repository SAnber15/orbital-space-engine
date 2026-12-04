import { expect, it, vi } from "vitest";
import { Group, Ray, Vector3 } from "three";
import { system, validateSystem } from "./system";
import { nearestSurface } from "./picking";
import { sphereSegments, SpherePool } from "./geometry";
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
