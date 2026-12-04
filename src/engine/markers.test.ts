import { expect, it } from "vitest";
import { Group, PerspectiveCamera } from "three";
import { projectMarkers } from "./markers";
import type { Marker } from "./engine";

function globe(name: string, x: number, y: number, z: number, r = 1) {
  const group = new Group();
  group.name = name;
  group.position.set(x, y, z);
  group.scale.setScalar(r);
  return group;
}
function project(roots: Group[], width = 500, height = 500) {
  const camera = new PerspectiveCamera(90, width / height, 0.01, 1000);
  camera.updateMatrixWorld();
  const markers = new Map<string, Marker>(
    roots.map((b) => [b.name, { visible: false, x: 0, y: 0, km: 0 }]),
  );
  projectMarkers(camera, roots, markers, width, height);
  return markers;
}

it("keeps one upper tangent anchor and a constant gap through the old height threshold", () => {
  const positions = Array.from({ length: 100 }, (_, i) => {
    const y = 2 + i / 25;
    const m = project([globe("a", 0, y, -10)]).get("a")!;
    const top = Math.atan2(y, 10) + Math.asin(1 / Math.hypot(y, 10));
    expect(m.visible).toBe(true);
    expect(m.x).toBeCloseTo(250);
    expect(m.y).toBeCloseTo(250 - 250 * Math.tan(top) - 22);
    return m.y;
  });
  for (let i = 1; i < positions.length; i++)
    expect(Math.abs(positions[i] - positions[i - 1])).toBeLessThan(2);
});

it("switches at the anchor even while the globe is on screen, including close orbit", () => {
  const m = project([globe("a", 0, 8.2, -10)]).get("a")!;
  expect(m.visible).toBe(false);
  expect(m.y).toBeCloseTo(0);
  expect(m.bearing).toBeCloseTo(-Math.PI / 2);
  expect(project([globe("a", 0, 7, -10)]).get("a")!.visible).toBe(true);
  const close = project([globe("a", 0, 0, -1.07)]).get("a")!;
  expect(close.bearing).toBeCloseTo(-Math.PI / 2);
  expect(close.km).toBeCloseTo(70);
  // The rightmost visible sliver cannot pull the anchor back into view.
  const side = project([globe("a", 10.4, 0, -10)]).get("a")!;
  expect(side.visible).toBe(false);
  expect(side.x).toBeCloseTo(500);
});

it("keeps rear bearings unmirrored and every projection finite", () => {
  for (const [x, y, z] of [
    [-4, 0, 3],
    [4, 0, 3],
    [0, 0, 10],
    [4, 0, 0],
    [0, 4, 0],
    [0, -4, 0],
  ]) {
    const m = project([globe("a", x, y, z)], 390, 844).get("a")!;
    expect([m.x, m.y, m.bearing].every(Number.isFinite)).toBe(true);
    if (x) expect(Math.sign(Math.cos(m.bearing!))).toBe(Math.sign(x));
    if (!x && !y) expect(m.bearing).toBe(0);
  }
});

it("finds the nearest covering globe, points inward, and releases a clear anchor", () => {
  const front = globe("front", 0, 0, -5, 2),
    middle = globe("middle", 0, 0, -9, 2);
  const m = project([globe("far", 1, 1, -15), middle, front]).get("far")!;
  expect(m.obstruction?.id).toBe("front");
  expect(m.x).toBeGreaterThan(250);
  expect(m.y).toBeLessThan(250);
  const radius = (250 * 2) / Math.sqrt(25 - 4);
  expect(Math.hypot(m.x - 250, m.y - 250)).toBeCloseTo(radius + 22);
  expect(Math.cos(m.bearing!)).toBeLessThan(0);
  expect(Math.sin(m.bearing!)).toBeGreaterThan(0);
  const partial = project([front, globe("far", 7.4, 0, -15)]).get("far")!;
  expect(partial.obstruction).toBeUndefined();
  expect(partial.visible).toBe(true);
});

it("retains the blocked target and inward direction with no visible limb", () => {
  const m = project([globe("near", 0, 0, -1.07), globe("far", 0, 0, -15)]).get(
    "far",
  )!;
  expect(m.obstruction).toMatchObject({
    id: "near",
    rim: [],
    target: { x: 250, y: 250 },
  });
  expect(m.y).toBe(0);
  expect(m.bearing).toBeCloseTo(Math.PI / 2);
});

it("moves a marker to the rim before the last crescent disappears", () => {
  const near = globe("near", 0, 0, -5, 2);
  const m = project([near, globe("far", 5.9, 0, -15)]).get("far")!;
  expect(m.obstruction?.id).toBe("near");
});

it("detects an anchor on the foreground even with the target center clear", () => {
  const near = globe("near", 0, 0, -5, 2);
  const m = project([near, globe("far", 0, -7, -15)]).get("far")!;
  expect(m.obstruction?.id).toBe("near");
  expect(
    m.obstructionAt?.({ left: 355, right: 390, top: 245, bottom: 255 })?.id,
  ).toBe("near");
  expect(
    m.obstructionAt?.({ left: 365, right: 400, top: 245, bottom: 255 }),
  ).toBeUndefined();
});
