import type { Navigation } from "./navigation.js";

// Native pointer capture makes the same drag work on mouse, pen and touch.
// A release is a pick only when the entire gesture stayed within tap slop.
export function bindInput(
  canvas: HTMLCanvasElement,
  nav: Navigation,
  pick: (x: number, y: number) => void,
  interact: () => void,
) {
  const events = new AbortController(),
    { signal } = events;
  const points = new Map<number, { x: number; y: number }>();
  let tap = false,
    startX = 0,
    startY = 0;
  const distance = () => {
    const [a, b] = [...points.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0 || nav.trip) return;
      canvas.setPointerCapture(e.pointerId);
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      tap = points.size === 1;
      startX = e.clientX;
      startY = e.clientY;
      canvas.classList.add("dragging");
    },
    { signal },
  );
  canvas.addEventListener(
    "pointermove",
    (e) => {
      const last = points.get(e.pointerId);
      if (!last) return;
      const old = points.size === 2 ? distance() : 0;
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (Math.hypot(e.clientX - startX, e.clientY - startY) > 5) tap = false;
      if (tap) return;
      if (points.size === 1) {
        const scale =
          ((nav.pose.fov * Math.PI) / 180 / canvas.clientHeight) *
          (nav.mode === "orbit" ? 2.8 : 1.22);
        nav.rotate((e.clientX - last.x) * scale, (e.clientY - last.y) * scale);
      } else if (points.size === 2 && old > 1 && distance() > 1)
        nav.zoom(Math.log(old / distance()));
      interact();
    },
    { signal },
  );
  const release = (e: PointerEvent) => {
    if (!points.delete(e.pointerId)) return;
    if (!points.size) canvas.classList.remove("dragging");
    if (tap && e.type === "pointerup") pick(e.clientX, e.clientY);
    tap = false;
  };
  for (const name of [
    "pointerup",
    "pointercancel",
    "lostpointercapture",
  ] as const)
    canvas.addEventListener(name, release, { signal });
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (nav.trip) return;
      const amount =
        e.deltaY *
        (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1);
      nav.zoom(
        Math.max(-0.45, Math.min(0.45, amount * (e.ctrlKey ? 0.012 : 0.00125))),
      );
      interact();
    },
    { passive: false, signal },
  );
  return () => events.abort();
}
