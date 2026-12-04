// Bridge between the browser and the reusable renderer. Update moving
// labels directly so React never needs to render on each animation frame.
import type { RefObject } from "react";
import type { SpaceEngine, Frame } from "../engine/engine";
import type { Target } from "../engine/navigation";
import { bindInput } from "../engine/input";
import { system, read } from "./destinations";
import { opening as openingSettings } from "./Opening";

const km = (n: number) => Math.round(n).toLocaleString("en-US") + " km";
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
  onInteract: () => void;
}) {
  const draw = (f: Frame) => {
    for (const [id, m] of f.markers) {
      const label = markers.current.get(id);
      if (label) {
        label.hidden = !m.visible;
        if (m.visible) {
          label.style.left = m.x + "px";
          label.style.top = m.y + "px";
          label.classList.toggle("west", m.x > el.clientWidth * 0.7);
        }
      }
      text(distances.current.get(id), km(m.km));
    }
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
