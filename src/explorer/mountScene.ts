// Bridge between the browser and the reusable renderer. Update moving
// labels directly so React never needs to render on each animation frame.
import type { RefObject } from "react";
import type { SpaceEngine, Frame, Marker } from "../engine/engine";
import type { Target } from "../engine/navigation";
import { drawLabels, km } from "./markerLabels";
import { bindHighlight } from "./highlight";
import { bindInput } from "../engine/input";
import { system, read } from "./destinations";
import { explorerQuality, opening as openingSettings } from "./Opening";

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
  allowSoftware,
  preferLow,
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
  allowSoftware: boolean;
  preferLow: boolean;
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
  const e = await SpaceEngine.open(
    el,
    system,
    abort.signal,
    {
      progress: (n, total) => setProgress((0.8 * n) / total),
      frame: draw,
      arrived: commit,
      failed: fail,
    },
    {
      quality: preferLow ? "low" : explorerQuality,
      softwareRendering:
        allowSoftware || explorerQuality !== "auto" ? "allow" : "reject",
    },
  );
  if (abort.signal.aborted) {
    e.dispose();
    return;
  }
  engine.current = e;
  el.dataset.quality = e.profile;
  const refreshHighlight = bindHighlight(el, e, markers.current, abort.signal);
  const resize = new ResizeObserver(() =>
    e.resize(el.clientWidth, el.clientHeight, devicePixelRatio),
  );
  resize.observe(el);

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
    const warm = !!el.parentElement?.querySelector(".opening");
    const drawMs = await e.prepare(
      abort.signal,
      warm && e.profile !== "low",
      warm,
    );
    abort.signal.throwIfAborted();
    slowDraw.current =
      e.profile === "low" || drawMs > openingSettings.slowDrawMs;
    setProgress(1);
    onReady();
  } catch (error) {
    release();
    throw error;
  }
  return release;
}
