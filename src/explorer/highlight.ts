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
  let readout: HTMLElement | null = null;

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
      } else if (target?.isConnected) {
        id = target.closest<HTMLElement>("[data-body]")?.dataset.body ?? null;
      }
      if (id) label = markers.get(id);
    }
    const heading =
      id && id === engine.nav.active
        ? root.querySelector<HTMLElement>(".readout h1[data-body]")
        : null;
    if (heading !== readout) {
      readout?.classList.remove("lit");
      heading?.classList.add("lit");
      readout = heading;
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
