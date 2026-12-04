import { inputSettings as input } from "./settings.js";
import type { Navigation } from "./navigation.js";

export function wheelStep(e: WheelEvent, height: number) {
  const amount =
    e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1);
  return Math.max(
    -0.45,
    Math.min(0.45, amount * (e.ctrlKey ? 0.012 : 0.00125)),
  );
}

// Native pointer capture makes the same drag work on mouse, pen and touch.
// A release is a pick only when the entire gesture stayed within tap slop.
export function bindInput(
  canvas: HTMLCanvasElement,
  nav: Navigation,
  pick: (x: number, y: number) => void,
  interact: () => void,
  inspect?: (x: number, y: number) => void,
) {
  const events = new AbortController(),
    { signal } = events;
  const points = new Map<number, { x: number; y: number }>();
  // Only delay a single surface pick when the host opts into inspection.
  // Pointer events cover pen, mouse and touch without a second synthetic click.
  let pending: { x: number; y: number; timer: number } | undefined;
  const clear = () => {
    if (pending) window.clearTimeout(pending.timer);
    pending = undefined;
  };
  const select = (x: number, y: number) => {
    if (!inspect) return pick(x, y);
    const twice =
      pending &&
      Math.hypot(pending.x - x, pending.y - y) <= input.doubleTapPixels;
    clear();
    if (twice) return inspect(x, y);
    pending = {
      x,
      y,
      timer: window.setTimeout(() => {
        pending = undefined;
        if (!nav.trip) pick(x, y);
      }, input.doubleTapMs),
    };
  };
  // A toolbar action, keyboard navigation or history change supersedes a tap.
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (e.target !== canvas) clear();
    },
    { signal, capture: true },
  );
  for (const name of ["keydown", "hashchange", "blur"] as const)
    window.addEventListener(name, clear, { signal });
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
      if (!tap) clear();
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
      if (
        Math.hypot(e.clientX - startX, e.clientY - startY) >
        input.dragThresholdPixels
      )
        tap = false;
      if (tap) return;
      clear();
      if (points.size === 1) {
        const scale =
          ((nav.pose.fov * Math.PI) / 180 / canvas.clientHeight) *
          (nav.mode === "orbit"
            ? input.orbitSensitivity
            : input.lookSensitivity);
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
    if (tap && e.type === "pointerup" && !nav.trip)
      select(e.clientX, e.clientY);
    else clear();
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
      clear();
      if (nav.trip) return;
      nav.zoom(wheelStep(e, canvas.clientHeight));
      interact();
    },
    { passive: false, signal },
  );
  return () => {
    clear();
    events.abort();
  };
}
