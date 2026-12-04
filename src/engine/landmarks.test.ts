import { expect, it } from "vitest";
import { Euler, Group, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { landmarkNormal } from "./landmarks";
import { projectLandmarks } from "./markers";
import type { Marker } from "./engine";
import { system, validateSystem } from "./system";
import { Navigation } from "./navigation";
const site = { id: "test", name: "Test crater", latitude: 0, longitude: 0 };

it("validates coordinates and unique IDs per world, allowing the same site ID on another world", () => {
  const bodies = system.bodies.map((b) => ({ ...b, landmarks: [site] }));
  validateSystem({ ...system, bodies });
  for (const landmarks of [
    [site, site],
    [{ ...site, latitude: 91 }],
    [{ ...site, longitude: NaN }],
    [{ ...site, name: " " }],
  ])
    expect(() =>
      validateSystem({ ...system, bodies: [{ ...bodies[0], landmarks }] }),
    ).toThrow(/Invalid landmark/);
});

it("inverts shader spin before applying axial tilt and wraps the longitude seam", () => {
  const q = new Quaternion().setFromEuler(new Euler(0.3, 0, -0.4, "ZXY"));
  expect(
    landmarkNormal(site, q, Math.PI / 2).distanceTo(
      new Vector3(0, 0, -1).applyQuaternion(q),
    ),
  ).toBeLessThan(1e-10);
  const seam = (longitude: number) =>
    landmarkNormal({ ...site, longitude }, q, 0.7);
  expect(seam(-180).distanceTo(seam(180))).toBeLessThan(1e-10);
});

it("keeps an individual arrow for each site past the geometric horizon, including a full frame of ground", () => {
  const world = new Group();
  world.name = "moon";
  const camera = new PerspectiveCamera(55, 1, 0.01, 30);
  const markers = new Map<string, Marker>();
  const sites = new Map([
    ["near", { normal: new Vector3(0, 0, 1), radius: 1 }],
    ["east", { normal: new Vector3(1, 0, 0), radius: 1 }],
    ["west", { normal: new Vector3(-1, 0, 0), radius: 1 }],
  ]);
  for (const distance of [3, 1.067]) {
    camera.position.z = distance;
    camera.updateMatrixWorld();
    projectLandmarks(camera, world, sites, markers, 600, 600);
    expect(markers.get("near")).toMatchObject({
      visible: true,
      x: 300,
      y: 300,
    });
    for (const id of ["east", "west"])
      expect(markers.get(id)?.obstruction?.id).toBe("moon");
    expect(markers.get("east")!.x).toBeGreaterThan(300);
    expect(markers.get("west")!.x).toBeLessThan(300);
  }
  expect(markers.get("east")?.bearing).toBeCloseTo(0);
});

it("commits a landmark only upon arrival and preserves the previous selection on cancellation", () => {
  const n = new Navigation(system, 1.6);
  n.inspect("ember", new Vector3(-1, 0, 0), "atlas");
  expect(n.landmark).toBeUndefined();
  n.skip();
  expect(n.landmark).toBe("atlas");
  n.inspect("ember", new Vector3(1, 0, 0), "umbra");
  n.tick(0.4);
  n.cancel();
  expect(n.landmark).toBe("atlas");
  n.travel("lyra");
  n.skip();
  expect(n.landmark).toBeUndefined();
});
