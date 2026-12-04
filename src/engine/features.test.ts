import { expect, it } from "vitest";
import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import { frost } from "../../examples/frost";
import { resolvePlanet, hasRings, type PlanetFeatures } from "./features";
import { system, validateSystem, clearance, type Body } from "./system";
import { mapsFor } from "./textures";
import { limits, lowPose } from "./views";
import { eclipseSources, skyExposure } from "./lighting";

it("combines ice, independent weather, atmosphere, spin and rings without extra map downloads", () => {
  const extended = { ...system, bodies: [...system.bodies, frost] };
  validateSystem(extended);
  const p = resolvePlanet(frost);
  expect(p.clouds?.map).toBe("/art/ocean-detail.webp");
  expect(p.rings?.debris).toBe(false);
  expect(p.tilt).toBe(-0.57);
  expect(hasRings(frost)).toBe(true);
  expect(new Set(extended.bodies.flatMap(mapsFor))).toEqual(
    new Set(system.bodies.flatMap(mapsFor)),
  );
  const pose = lowPose(extended, frost, 1);
  expect(pose.eye.distanceTo(new Vector3(...frost.center))).toBeCloseTo(
    limits(extended, frost).near,
  );
  expect(limits(extended, frost).near).toBeGreaterThan(clearance(frost));
});
it("can remove rings from a gas giant and disable atmosphere, weather and displacement independently", () => {
  const gas = { ...system.bodies[1], features: { rings: false } };
  expect(hasRings(gas)).toBe(false);
  expect(mapsFor(gas)).toEqual(["/art/ringed.webp"]);
  expect(clearance(gas)).toBeLessThan(clearance(system.bodies[1]));
  const moon = {
    ...system.bodies[0],
    features: { atmosphere: false, relief: 0 },
  };
  expect(resolvePlanet(moon)).toMatchObject({
    atmosphere: null,
    clouds: null,
    relief: 0,
  });
  expect(
    resolvePlanet({ ...moon, features: { clouds: false } }).atmosphere,
  ).toBeTruthy();
});
it("loads shared close terrain only for enabled solid surfaces", () => {
  const rock = "/art/rock-relief.webp";
  const ice = "/art/ice-relief.webp";
  const bodies = system.bodies.filter((b) => mapsFor(b).includes(rock));
  expect(bodies.map((b) => b.id).sort()).toEqual(["aster", "ember", "selene"]);
  const custom = { ...frost, features: { microRelief: ice } };
  validateSystem({ ...system, bodies: [...system.bodies, custom] });
  expect(mapsFor(custom)).toContain(ice);
  expect(
    mapsFor({ ...custom, features: { microRelief: ice, relief: 0 } }),
  ).not.toContain(ice);
  const gas = system.bodies.find((b) => b.surface === "ringed")!;
  expect(() =>
    validateSystem({
      ...system,
      bodies: [{ ...gas, features: { microRelief: rock } }],
    }),
  ).toThrow(/Invalid/);
});
it("rejects incompatible or mistyped layer settings before loading", () => {
  for (const features of [
    { clouds: true, atmosphere: false },
    { clouds: { height: 0.5 } },
    { rings: { debris: 42 } },
    { relief: -1 },
    { microRelief: "  " },
    { microRelief: 42 },
    { saturation: 2 },
    { tint: [1, 2, NaN] },
    { clounds: true },
  ]) {
    expect(() =>
      validateSystem({
        ...system,
        bodies: [{ ...frost, features: features as PlanetFeatures }],
      }),
    ).toThrow(/Invalid/);
  }
});
it("culls shadow casters behind or far off the sun and dims the sky toward bright subjects", () => {
  const sun = new Vector3(0, 0, -1);
  const body: Body = { ...frost, center: [0, 0, 0], radius: 1 };
  const blocker: Body = { ...body, center: [0, 0, -12] };
  const shadows = eclipseSources(
    body,
    [
      body,
      blocker,
      { ...body, center: [0, 0, 12] },
      { ...body, center: [20, 0, -12] },
    ],
    sun,
    new Quaternion(),
  );
  expect(shadows.map((v) => v.toArray())).toEqual([[0, 0, -12, 1]]);
  const lens = new PerspectiveCamera(55, 1);
  expect(skyExposure(lens, sun, 1, [])).toBeLessThan(
    skyExposure(lens, sun, 0, []),
  );
});
