import { expect, it } from "vitest";
import {
  placeEdge,
  placeLabel,
  placeObstructed,
  type Box,
} from "./markerLayout";

it("stacks crowded bearings inside the screen and leaves the zoom control reachable", () => {
  for (const [w, h] of [
    [390, 844],
    [1280, 800],
    [740, 360],
  ]) {
    const occupied: Box[] = [
      { left: w - 70, right: w - 10, top: h / 2 - 50, bottom: h / 2 + 50 },
    ];
    for (let i = 0; i < 6; i++) {
      const pos = placeEdge(w, h / 2, w, h, occupied)!;
      expect(pos).not.toBeNull();
      const a = pos.bounds;
      expect(a.left >= 0 && a.right <= w && a.top >= 0 && a.bottom <= h).toBe(
        true,
      );
      for (const b of occupied.slice(0, -1)) {
        expect(
          a.left >= b.right ||
            a.right <= b.left ||
            a.top >= b.bottom ||
            a.bottom <= b.top,
        ).toBe(true);
      }
    }
  }
});

it("flips the name to keep the point near its body beside a control", () => {
  const controls = [{ left: 245, right: 310, top: 220, bottom: 300 }];
  expect(placeLabel(200, 260, 320, 568, controls)).toEqual({
    x: 200,
    y: 260,
    west: true,
  });
});

it("pins the same dot at the exit height with text facing inward", () => {
  expect(placeEdge(0, 154, 900, 600, [])).toMatchObject({
    x: 32,
    y: 154,
    west: false,
  });
  expect(placeEdge(900, 154, 900, 600, [])).toMatchObject({
    x: 868,
    y: 154,
    west: true,
  });
  expect(placeEdge(400, 0, 900, 600, [])).toMatchObject({ x: 400, y: 33 });
  expect(placeEdge(400, 600, 900, 600, [])).toMatchObject({ x: 400, y: 563 });
});

it("moves only enough to clear a toolbar and otherwise follows the exact anchor", () => {
  const bar = { left: 50, right: 260, top: 0, bottom: 50 };
  expect(placeLabel(150, 75, 500, 500, [bar])?.y).toBe(78);
  expect(placeLabel(150, 79, 500, 500, [bar])?.y).toBe(79);
  expect(placeLabel(351, 200, 500, 500, [], false)).toEqual({
    x: 351,
    y: 200,
    west: false,
  });
});

it("keeps the full obstructed label outside the disk and separates shared bearings", () => {
  const rim = Array.from({ length: 120 }, (_, i) => {
    const nx = Math.cos((i * Math.PI) / 60),
      ny = Math.sin((i * Math.PI) / 60);
    return { x: 300 + 120 * nx, y: 250 + 120 * ny, nx, ny };
  });
  const occupied: Box[] = [];
  for (let i = 0; i < 4; i++) {
    const result = placeObstructed(
      { id: "front", target: { x: 350, y: 210 }, rim },
      600,
      500,
      occupied,
    )!;
    const b = result.bounds;
    const dx = Math.max(b.left - 300, 300 - b.right, 0),
      dy = Math.max(b.top - 250, 250 - b.bottom, 0);
    expect(Math.hypot(dx, dy)).toBeGreaterThan(120);
    for (const other of occupied.slice(0, -1))
      expect(
        b.right < other.left ||
          b.left > other.right ||
          b.bottom < other.top ||
          b.top > other.bottom,
      ).toBe(true);
  }
  expect(
    placeObstructed(
      { id: "front", target: { x: 300, y: 250 }, rim: [] },
      600,
      500,
      [],
    ),
  ).toBeNull();
});

it("flips a name clear of foreground ground or hands it to the rim without a distant jump", () => {
  const controls = [{ left: 200, right: 400, top: 0, bottom: 50 }];
  expect(
    placeLabel(300, 300, 800, 600, [...controls], false, (p) => p.west)?.west,
  ).toBe(true);
  expect(
    placeLabel(300, 300, 800, 600, controls, false, (p) => p.y < 100),
  ).toBeNull();
});
