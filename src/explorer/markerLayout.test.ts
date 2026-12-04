import { expect, it } from "vitest";
import { placeEdge, placeLabel, type Box } from "./markerLayout";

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
