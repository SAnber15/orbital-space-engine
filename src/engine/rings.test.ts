import { expect, it } from "vitest";
import { Quaternion, Ray, Vector3 } from "three";
import { hitBand } from "./ringVolume";
import { particleGeometry } from "./ringField";
import { resolvePlanet } from "./features";
import { ringDefaults } from "./ringSettings";
import { clearance, system, validateSystem } from "./system";
import { limits, lowPose } from "./views";
import { parentLight } from "./lighting";

it("picks the edge and both faces without filling the central hole", () => {
  const hit = (p: Vector3, d: Vector3) =>
    hitBand(new Ray(p, d), 1.2, 1.8, 0.004);
  expect(hit(new Vector3(3, 0, 0), new Vector3(-1, 0, 0))).toBeCloseTo(1.2);
  expect(hit(new Vector3(0, 0, 0), new Vector3(1, 0, 0))).toBeCloseTo(1.2);
  for (const side of [-1, 1]) {
    const d = new Vector3(0, -side, 0);
    expect(hit(new Vector3(1.4, side, 0), d)).toBeCloseTo(0.996);
    expect(hit(new Vector3(1.1, side, 0), d)).toBe(Infinity);
  }
  expect(hit(new Vector3(3, 0.005, 0), new Vector3(-1, 0, 0))).toBe(Infinity);
});
it("fits the camera and clearance to custom belts on solid planets", () => {
  const b = {
    ...system.bodies[2],
    features: {
      rings: {
        innerRadius: 1.4,
        outerRadius: 2.3,
        thickness: 0.025,
        composition: "rock" as const,
        rotationSpeed: -0.01,
      },
    },
  };
  const s = { ...system, bodies: [b] };
  validateSystem(s);
  expect(resolvePlanet(b).rings?.map).toBe(ringDefaults.map);
  expect(clearance(b)).toBeGreaterThan(2.3 * b.radius);
  const { near } = limits(s, b);
  expect(near).toBeGreaterThan(clearance(b));
  for (const time of [0, 4, 137])
    expect(
      lowPose(s, b, 1, time).eye.distanceTo(new Vector3(...b.center)),
    ).toBeCloseTo(near);
  for (const rings of [
    { innerRadius: 1 },
    { outerRadius: 1.1 },
    { thickness: 0 },
    { density: NaN },
    { composition: "glass" },
    { dustDensity: -1 },
    { particleScale: 0 },
    { rotationSpeed: Infinity },
    { bandVariation: 5 },
  ]) {
    expect(() =>
      validateSystem({
        ...s,
        bodies: [
          { ...b, features: { rings: rings as Partial<typeof ringDefaults> } },
        ],
      }),
    ).toThrow(/Invalid/);
  }
});
it("recreates the same debris orbits and distributes material across the belt and outer stream", () => {
  const a = particleGeometry(ringDefaults, 0),
    b = particleGeometry(ringDefaults, 0);
  const orbits = a.getAttribute("orbit");
  expect(orbits.array).toEqual(b.getAttribute("orbit").array);
  const radii = Array.from({ length: orbits.count }, (_, i) => orbits.getY(i));
  expect(Math.min(...radii)).toBeLessThan(1.2);
  expect(Math.max(...radii)).toBeGreaterThan(1.858);
  a.dispose();
  b.dispose();
});
it("reflects more parent light on a full phase and falls off with distance", () => {
  const parent = {
    ...system.bodies[0],
    center: [0, 0, 0] as [number, number, number],
  };
  const brightness = (z: number) =>
    parentLight(
      { ...system.bodies[4], center: [0, 0, z] },
      [parent],
      new Vector3(0, 0, 1),
      new Quaternion(),
    ).color.length();
  expect(brightness(20)).toBeGreaterThan(0);
  expect(brightness(40)).toBeCloseTo(brightness(20) / 4);
  expect(brightness(-20)).toBeCloseTo(0);
});
