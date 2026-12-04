// Reserve room for the same dot and name on and off screen. At the edge,
// include the distance line so changing digits never shuffle the neighbors.
export type Box = Pick<DOMRect, "left" | "right" | "top" | "bottom">;
const edgeWidth = 128,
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

export function placeLabel(
  x: number,
  y: number,
  w: number,
  h: number,
  occupied: Box[],
) {
  // Flip the text before moving the point away from a small moon.
  const preferWest = x > w * 0.7;
  for (const dy of [0, -48, 48, -96, 96]) {
    const cy = clamp(y + dy, 28, h - 28);
    for (const west of [preferWest, !preferWest]) {
      const cx = clamp(x + (west ? -30 : 30), 62, w - 62);
      const dot = cx + (west ? 30 : -30);
      if (west !== preferWest && Math.abs(dot - x) > 32) continue;
      const bounds = box(cx, cy, 114, 46);
      if (occupied.some((b) => overlaps(bounds, b))) continue;
      occupied.push(bounds);
      return { x: dot, y: cy, west };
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
  // Coordinates refer to the dot, just as they do for an in-view label.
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
  // Without a separate arrow, the edge itself communicates direction.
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
