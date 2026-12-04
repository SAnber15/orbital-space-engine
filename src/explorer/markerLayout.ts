import type { Obstruction } from "../engine/markers";

// Reserve room for the same icon and name on and off screen. At the edge,
// include the distance line so changing digits never shuffle the neighbors.
export type Box = Pick<DOMRect, "left" | "right" | "top" | "bottom">;
const edgeWidth = 118,
  edgeHeight = 50;
const box = (x: number, y: number, w: number, h: number): Box => ({
  left: x - w / 2,
  right: x + w / 2,
  top: y - h / 2,
  bottom: y + h / 2,
});
const overlaps = (a: Box, b: Box) =>
  a.left < b.right + 4 &&
  a.right > b.left - 4 &&
  a.top < b.bottom + 4 &&
  a.bottom > b.top - 4;
const clamp = (x: number, min: number, max: number) =>
  Math.max(min, Math.min(max, x));

export type Placement = {
  x: number;
  y: number;
  west: boolean;
  stack?: "above" | "below";
};

// Keep the last text side while there is room. When an obstacle actually
// intersects the label, move by the minimum clearance instead of a fixed step.
export function placeLabel(
  x: number,
  y: number,
  w: number,
  h: number,
  occupied: Box[],
  previousWest = x > w * 0.7,
  clear: (p: Placement) => boolean = () => true,
) {
  let best: (Placement & { bounds: Box }) | null = null,
    score = Infinity;
  for (const west of [previousWest, !previousWest]) {
    const offset = west ? -22 : 22;
    const cx = clamp(x + offset, 54, w - 54);
    const ys = [clamp(y, 28, h - 28)];
    for (const b of occupied) {
      if (cx + 51 < b.left || cx - 51 > b.right) continue;
      ys.push(b.top - 28, b.bottom + 28);
    }
    for (const cy of ys) {
      if (cy < 28 || cy > h - 28) continue;
      const dot = cx - offset;
      const cost =
        (dot - x) ** 2 + (cy - y) ** 2 + (west === previousWest ? 0 : 16 ** 2);
      if (cost >= score) continue;
      const bounds = box(cx, cy, 94, 46);
      if (
        occupied.some((b) => overlaps(bounds, b)) ||
        !clear({ x: dot, y: cy, west })
      )
        continue;
      best = { x: dot, y: cy, west, bounds };
      score = cost;
    }
  }
  if (!best) return null;
  occupied.push(best.bounds);
  return { x: best.x, y: best.y, west: best.west };
}

// Use a supporting line of the projected globe. Even the innermost corner
// of the name and distance must clear that line. Try nearby arcs if another
// marker or a control occupies the closest one.
export function placeObstructed(
  obstruction: Obstruction,
  w: number,
  h: number,
  occupied: Box[],
  previous?: Placement,
) {
  const { target, rim } = obstruction;
  // Prefer the normal label beside the pointer. In a narrow strip of sky,
  // stack the name and range on the outer side of the pointer instead.
  const horizontal = [
    {
      width: edgeWidth,
      height: edgeHeight,
      dx: edgeWidth / 2 - 23,
      dy: 2,
      stack: undefined,
    },
    {
      width: edgeWidth,
      height: edgeHeight,
      dx: 23 - edgeWidth / 2,
      dy: 2,
      stack: undefined,
    },
  ];
  const vertical = [
    { width: 72, height: 70, dx: 0, dy: -14, stack: "above" as const },
    { width: 72, height: 70, dx: 0, dy: 14, stack: "below" as const },
  ];
  for (const layouts of [horizontal, vertical]) {
    let best: (Placement & { bounds: Box }) | null = null,
      score = Infinity;
    for (const p of rim) {
      for (const { width, height, dx, dy, stack } of layouts) {
        const west = dx < 0;
        // Only the ink needs to clear the globe. Reserve the larger touch
        // footprint separately when checking neighboring labels and controls.
        const support = stack
          ? Math.max(
              15,
              Math.abs(p.nx) * 36 +
                Math.abs(p.ny) * 17 -
                Math.sign(dy) * 31 * p.ny,
            )
          : (Math.abs(p.nx) * width + Math.abs(p.ny) * height) / 2 -
            dx * p.nx -
            dy * p.ny;
        const clearance = support + 6;
        const cx = clamp(
          p.x + p.nx * clearance + dx,
          width / 2 + 5,
          w - width / 2 - 5,
        );
        const cy = clamp(
          p.y + p.ny * clearance + dy,
          height / 2 + 5,
          h - height / 2 - 5,
        );
        const x = cx - dx,
          y = cy - dy;
        if ((x - p.x) * p.nx + (y - p.y) * p.ny < support + 2) continue;
        const cost =
          Math.hypot(x - target.x, y - target.y) +
          Math.hypot(x - p.x, y - p.y) +
          (previous
            ? 0.14 * Math.hypot(x - previous.x, y - previous.y) +
              (west === previous.west ? 0 : 10)
            : 0);
        if (cost + 1e-5 >= score) continue;
        const bounds = box(cx, cy, width, height);
        if (occupied.some((b) => overlaps(bounds, b))) continue;
        best = { x, y, west, stack, bounds };
        score = cost;
      }
    }
    if (best) {
      occupied.push(best.bounds);
      return best;
    }
  }
  return null;
}

export function placeEdge(
  targetX: number,
  targetY: number,
  w: number,
  h: number,
  occupied: Box[],
) {
  // Coordinates refer to the icon, just as they do for an in-view label.
  // The text extends inward and the distance sits below the name.
  const left = 32,
    right = w - left,
    top = 33,
    bottom = h - 37;
  const offset = edgeWidth / 2 - 23;
  const xs = [left, right, clamp(targetX, left, right)];
  const ys = [top, bottom, clamp(targetY, top, bottom)];
  for (const b of occupied) {
    for (const side of [-1, 1]) {
      xs.push(
        b.left - edgeWidth / 2 - 5 + side * offset,
        b.right + edgeWidth / 2 + 5 + side * offset,
      );
    }
    ys.push(b.top - 32, b.bottom + 28);
  }
  // Favor stacking on that side when several worlds share a bearing.
  const sides = [targetX, w - targetX, targetY, h - targetY];
  const preferred = sides.indexOf(Math.min(...sides));
  let best: { x: number; y: number; west: boolean; bounds: Box } | null = null,
    score = Infinity;
  for (const [x, y] of [
    ...xs.flatMap((x) => [
      [x, top],
      [x, bottom],
    ]),
    ...ys.flatMap((y) => [
      [left, y],
      [right, y],
    ]),
  ]) {
    if (x < left || x > right || y < top || y > bottom) continue;
    const onSide = [x === left, x === right, y === top, y === bottom][
      preferred
    ];
    const cost =
      (x - targetX) ** 2 + (y - targetY) ** 2 + (onSide ? 0 : edgeWidth ** 2);
    if (cost >= score) continue;
    const west = x > w * 0.7 || x + edgeWidth - 23 > w - 8;
    const bounds = box(
      x + (west ? -offset : offset),
      y + 2,
      edgeWidth,
      edgeHeight,
    );
    if (
      bounds.left < 0 ||
      bounds.right > w ||
      occupied.some((b) => overlaps(bounds, b))
    )
      continue;
    best = { x, y, west, bounds };
    score = cost;
  }
  if (best) occupied.push(best.bounds);
  return best;
}

// Last resort on small screens. Keep the full touch target and accessible
// name even if there is only room for the arrow until hover or focus.
export function placeCompact(
  tx: number,
  ty: number,
  w: number,
  h: number,
  occupied: Box[],
) {
  let best: Placement | undefined,
    score = Infinity;
  const consider = (x: number, y: number) => {
    const cost = Math.hypot(x - tx, y - ty);
    if (cost >= score || occupied.some((b) => overlaps(b, box(x, y, 46, 46))))
      return;
    score = cost;
    best = { x, y, west: x > w / 2 };
  };
  for (let x = 28; x <= w - 28; x += 4) {
    consider(x, 30);
    consider(x, h - 30);
  }
  for (let y = 30; y <= h - 30; y += 4) {
    consider(28, y);
    consider(w - 28, y);
  }
  if (best) occupied.push(box(best.x, best.y, 46, 46));
  return best;
}
