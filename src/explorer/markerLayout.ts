// All dimensions are CSS pixels. The clickable edge buttons have a fixed
// footprint so distance changes cannot shuffle neighboring destinations.
export type Box = Pick<DOMRect, "left" | "right" | "top" | "bottom">;
export const edgeWidth = 112,
  edgeHeight = 46;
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
  angle: number,
  w: number,
  h: number,
  occupied: Box[],
) {
  const dx = Math.cos(angle),
    dy = Math.sin(angle);
  const left = edgeWidth / 2 + 10,
    right = w - left,
    top = edgeHeight / 2 + 10,
    bottom = h - top;
  const t = Math.min(
    (w / 2 - left) / Math.abs(dx),
    (h / 2 - top) / Math.abs(dy),
  );
  const targetX = w / 2 + dx * t,
    targetY = h / 2 + dy * t;
  // Keep the arrow on the nearest free stretch of the perimeter. Include
  // exact neighboring edges so clustered targets stack without jitter.
  const xs = [left, right, clamp(targetX, left, right)],
    ys = [top, bottom, clamp(targetY, top, bottom)];
  for (const b of occupied) {
    xs.push(b.left - edgeWidth / 2 - 5, b.right + edgeWidth / 2 + 5);
    ys.push(b.top - edgeHeight / 2 - 5, b.bottom + edgeHeight / 2 + 5);
  }
  let best: { x: number; y: number; bounds: Box } | null = null,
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
    const cost = (x - targetX) ** 2 + (y - targetY) ** 2;
    if (cost >= score) continue;
    const bounds = box(x, y, edgeWidth, edgeHeight);
    if (occupied.some((b) => overlaps(bounds, b))) continue;
    best = { x, y, bounds };
    score = cost;
  }
  if (best) occupied.push(best.bounds);
  return best;
}
