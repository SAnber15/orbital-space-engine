import { wheelStep } from "../engine/input";

// Canvas wheel and pointer gestures already belong to bindInput. Keep the
// same camera controls over the surrounding interface, including Safari's
// native trackpad gestures. Ordinary scrolling still belongs to open lists.
export function bindZoomGestures(
  root: HTMLElement,
  zoom: (step: number) => void,
) {
  const controller = new AbortController();
  const options = { capture: true, passive: false, signal: controller.signal };
  const apply = (step: number) => {
    if (
      root.dataset.state === "ready" &&
      !root.dataset.flight &&
      Number.isFinite(step)
    )
      zoom(step);
  };
  root.addEventListener(
    "wheel",
    (e) => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      if (
        target.matches("canvas") &&
        root.dataset.state === "ready" &&
        !root.querySelector("dialog[open]")
      )
        return;
      if (
        !e.ctrlKey &&
        (target.closest("dialog,.fallback") || root.dataset.state !== "ready")
      )
        return;
      e.preventDefault();
      apply(wheelStep(e, root.clientHeight));
    },
    options,
  );

  let touch = false,
    span = 0,
    scale = 1;
  const distance = (t: TouchList) =>
    Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const start = (e: TouchEvent) => {
    touch = e.touches.length > 0;
    span = e.touches.length === 2 ? distance(e.touches) : 0;
  };
  root.addEventListener("touchstart", start, options);
  root.addEventListener("touchend", start, options);
  root.addEventListener("touchcancel", start, options);
  root.addEventListener(
    "touchmove",
    (e) => {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      if (
        e.touches[0].target instanceof HTMLCanvasElement &&
        e.touches[1].target instanceof HTMLCanvasElement
      )
        return;
      const next = distance(e.touches);
      if (span && next) apply(Math.log(span / next));
      span = next;
    },
    options,
  );

  for (const name of ["gesturestart", "gesturechange", "gestureend"]) {
    root.addEventListener(
      name,
      (e) => {
        e.preventDefault();
        const next = (e as Event & { scale: number }).scale;
        if (name === "gesturestart") scale = next || 1;
        if (name === "gesturechange" && next > 0) {
          if (!touch) apply(Math.log(scale / next));
          scale = next;
        }
      },
      options,
    );
  }
  return () => controller.abort();
}
