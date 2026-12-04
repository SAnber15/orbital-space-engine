import type { SpaceEngine } from "../engine/engine";

// Both the label and the rendered surface resolve to the same body id.
// Recheck a resting pointer when the camera moves, even in reduced motion.
export function bindHighlight(
  canvas: HTMLCanvasElement,
  engine: SpaceEngine,
  markers: ReadonlyMap<string, HTMLButtonElement>,
  signal: AbortSignal,
) {
  const root = canvas.parentElement!;
  let pointer: { x: number; y: number; target: Element } | undefined;
  let lit: HTMLElement | undefined;

  function refresh() {
    const enabled =
      root.dataset.state === "ready" &&
      !engine.nav.trip &&
      !root.hasAttribute("data-flight") &&
      !root.classList.contains("quiet") &&
      !root.querySelector("dialog[open]");
    let id: string | null = null;
    let label: HTMLElement | undefined;
    if (enabled) {
      const focus = document.activeElement;
      const target =
        pointer?.target ??
        (focus?.matches(":focus-visible") && root.contains(focus)
          ? focus
          : null);
      if (pointer && target === canvas) {
        id = engine.pick(pointer.x, pointer.y);
        // Labels can still be hidden until the first frame is laid out.
        // Resolve by id so a resting pointer lights them on first paint.
        if (id)
          label =
            id === engine.nav.active
              ? (root.querySelector<HTMLElement>(".readout h1[data-body]") ??
                undefined)
              : markers.get(id);
      } else if (target?.isConnected) {
        label = target.closest<HTMLElement>("[data-body]") ?? undefined;
        id = label?.dataset.body ?? null;
      }
    }
    if (lit !== label) {
      lit?.classList.remove("lit");
      label?.classList.add("lit");
      lit = label;
    }
    canvas.classList.toggle("over-body", !!id && pointer?.target === canvas);
    engine.highlight(id);
  }

  function forget() {
    pointer = undefined;
    refresh();
  }
  function track(event: PointerEvent) {
    pointer =
      event.pointerType !== "touch" &&
      !event.buttons &&
      event.target instanceof Element
        ? { x: event.clientX, y: event.clientY, target: event.target }
        : undefined;
    refresh();
  }
  for (const type of ["pointerover", "pointermove", "pointerup"] as const)
    root.addEventListener(type, track, { signal });
  for (const type of [
    "pointerleave",
    "pointerdown",
    "pointercancel",
    "focusin",
  ] as const)
    root.addEventListener(type, forget, { signal });
  root.addEventListener("focusout", refresh, { signal });
  window.addEventListener("blur", forget, { signal });
  return refresh;
}
