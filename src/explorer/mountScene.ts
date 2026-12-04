// Bridge between the browser and the reusable renderer. Update moving
// labels directly so React never needs to render on each animation frame.
import type { RefObject } from "react";
import type { SpaceEngine, Frame, Marker } from "../engine/engine";
import type { Target } from "../engine/navigation";
import { drawLabels, km } from "./markerLabels";
import { bindHighlight } from "./highlight";
import { bindInput, wheelStep } from "../engine/input";
import { system, read } from "./destinations";
import { opening as openingSettings } from "./Opening";

export const preference = () => matchMedia("(prefers-reduced-motion: reduce)");
const text = (el: HTMLElement | null | undefined, s: string) => {
  if (el && el.textContent !== s) el.textContent = s;
};

export async function mountScene({
  el,
  abort,
  engine,
  markers,
  distances,
  altitude,
  remaining,
  bar,
  slowDraw,
  setProgress,
  commit,
  go,
  inspect,
  fail,
  onReady,
  onView,
  onInteract,
}: {
  el: HTMLCanvasElement;
  abort: AbortController;
  engine: RefObject<SpaceEngine | null>;
  markers: RefObject<Map<string, HTMLButtonElement>>;
  distances: RefObject<Map<string, HTMLElement>>;
  altitude: RefObject<HTMLSpanElement | null>;
  remaining: RefObject<HTMLSpanElement | null>;
  bar: RefObject<HTMLDivElement | null>;
  slowDraw: RefObject<boolean>;
  setProgress: (fraction: number) => void;
  commit: (id: Target) => void;
  go: (id: Target) => void;
  inspect: (x: number, y: number) => void;
  fail: (error: unknown) => void;
  onReady: () => void;
  onView: (
    view: "wide" | "low" | "inspect",
    selected: string | undefined,
    mode: "look" | "orbit",
  ) => void;
  onInteract: () => void;
}) {
  const visible = new Map<string, Marker>();
  let lastView = "";
  const draw = (f: Frame) => {
    refreshHighlight();
    const width = el.clientWidth,
      height = el.clientHeight;
    for (const [id, m] of f.markers) text(distances.current.get(id), km(m.km));
    const nav = e.nav,
      view = nav.inspecting ? "inspect" : nav.low ? "low" : "wide";
    const key = [view, nav.landmark, nav.mode].join("/");
    if (key !== lastView) {
      lastView = key;
      onView(view, nav.landmark, nav.mode);
    }
    visible.clear();
    for (const [id, m] of f.landmarks) visible.set("@" + id, m);
    for (const [id, m] of f.markers) visible.set(id, m);
    drawLabels(
      el.parentElement!,
      markers.current,
      visible,
      width,
      height,
      e.nav.reduced,
    );
    text(altitude.current, km(f.altitudeKm) + " altitude");
    text(
      remaining.current,
      km(f.remainingKm) +
        (engine.current?.nav.trip?.target ? " to surface" : " to overview"),
    );
    if (bar.current) bar.current.style.transform = "scaleX(" + f.progress + ")";
  };

  const { SpaceEngine } = await import("../engine/engine");
  if (abort.signal.aborted) return;
  const e = await SpaceEngine.open(el, system, abort.signal, {
    progress: (n, total) => setProgress(n / total),
    frame: draw,
    arrived: commit,
    failed: fail,
  });
  if (abort.signal.aborted) {
    e.dispose();
    return;
  }
  engine.current = e;
  const refreshHighlight = bindHighlight(el, e, markers.current, abort.signal);
  const resize = new ResizeObserver(() =>
    e.resize(el.clientWidth, el.clientHeight, devicePixelRatio),
  );
  resize.observe(el);

  // A pin often sits directly under the pointer during descent. Continue
  // the same wheel gesture over labels while leaving scrolling menus alone.
  el.parentElement!.addEventListener(
    "wheel",
    (event) => {
      if (
        !(event.target instanceof Element) ||
        !event.target.closest(".target")
      )
        return;
      event.preventDefault();
      e.nav.zoom(wheelStep(event, el.clientHeight));
      e.invalidate();
      onInteract();
    },
    { passive: false, signal: abort.signal },
  );
  const unbind = bindInput(
    el,
    e.nav,
    (x, y) => {
      const id = e.pick(x, y);
      if (id && id !== e.nav.active) go(id);
    },
    () => {
      e.invalidate();
      onInteract();
    },
    inspect,
  );
  const release = () => {
    resize.disconnect();
    unbind();
    e.dispose();
    if (engine.current === e) engine.current = null;
  };
  try {
    e.setReduced(preference().matches);
    e.snap(read());
    // Include the browser paint opportunity after submission. Map fetch
    // time says nothing about how fast the device can animate the scene.
    const started = performance.now();
    e.advance(0);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (!abort.signal.aborted && !document.hidden)
          slowDraw.current =
            performance.now() - started > openingSettings.slowDrawMs;
      }),
    );
    if (!abort.signal.aborted) onReady();
  } catch (error) {
    release();
    throw error;
  }
  return release;
}
