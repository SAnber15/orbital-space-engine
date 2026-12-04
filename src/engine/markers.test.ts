import { expect, it } from "vitest";
import {
  Group,
  PerspectiveCamera,
  Raycaster,
  RingGeometry,
  Mesh,
  MeshBasicMaterial,
} from "three";
import { projectMarkers } from "./markers";
import type { Marker } from "./engine";
function globe(name: string, x: number, y: number, z: number, r = 1) {
  const group = new Group();
  group.name = name;
  group.position.set(x, y, z);
  group.scale.setScalar(r);
  return group;
}
function project(roots: Group[], belts?: Map<Group, Mesh>) {
  const camera = new PerspectiveCamera(90, 1, 0.01, 1000);
  camera.updateMatrixWorld();
  const markers = new Map<string, Marker>(
    roots.map((b) => [b.name, { visible: false, x: 0, y: 0, km: 0 }]),
  );
  projectMarkers(camera, roots, markers, 500, 500, new Raycaster(), belts);
  return markers;
}
it("points in screen space across the rear hemisphere and reports distance to the surface", () => {
  const m = project([
    globe("left", -4, 0, 3),
    globe("right", 4, 0, 3),
    globe("up", 0, 12, -3),
    globe("back", 0, 0, 10),
  ]);
  expect(Math.abs(m.get("left")!.bearing!)).toBeCloseTo(Math.PI);
  expect(m.get("left")!.km).toBe(4000);
  expect(m.get("right")!.bearing).toBeCloseTo(0);
  expect(m.get("up")!.bearing).toBeCloseTo(-Math.PI / 2);
  expect(m.get("back")!.bearing).toBe(0);
});
it("changes to a regular marker as soon as a limb crosses a side or corner", () => {
  for (const body of [
    globe("a", 10.9, 0, -10),
    globe("a", 10.4, 10.4, -10),
    globe("a", 4, 0, 0.1, 3.4),
  ]) {
    const m = project([body]).get("a")!;
    expect(m.visible).toBe(true);
    expect(m.bearing).toBeUndefined();
  }
  expect(project([globe("a", 12, 12, -10)]).get("a")!.bearing).toBeDefined();
});
it("does not point through an occluding planet or ignore a visible ring", () => {
  const near = globe("near", 0, 0, -5, 2),
    far = globe("far", 0, 0, -15);
  expect(project([near, far]).get("far")).toMatchObject({
    visible: false,
    bearing: undefined,
  });
  const body = globe("ring", 12, 0, -10);
  const belt = new Mesh(new RingGeometry(1.17, 1.79), new MeshBasicMaterial());
  body.add(belt);
  body.updateMatrixWorld();
  expect(project([body]).get("ring")!.visible).toBe(false);
  expect(project([body], new Map([[body, belt]])).get("ring")!.visible).toBe(
    true,
  );
  belt.geometry.dispose();
  belt.material.dispose();
});

it("keeps a side label level as the last sliver leaves and tracks the bearing behind the eye", () => {
  // At a 90 degree field of view the right plane is x = -z.
  const tangent = 10 + Math.SQRT2;
  const inside = project([globe("a", tangent - 0.001, 1, -10)]).get("a")!;
  const outside = project([globe("a", tangent + 0.001, 1, -10)]).get("a")!;
  expect(inside.visible).toBe(true);
  expect(outside.bearing).toBeDefined();
  expect(outside.x).toBeCloseTo(500);
  expect(Math.abs(outside.y - inside.y)).toBeLessThan(1);
  const behind = project([globe("a", -1, 0, 10)]).get("a")!;
  expect(behind.x).toBeCloseTo(0);
  expect(behind.y).toBeCloseTo(250);
});
