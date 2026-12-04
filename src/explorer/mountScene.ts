// Bridge between the browser and the reusable renderer. Update moving
// labels directly so React never needs to render on each animation frame.
import type { RefObject } from "react";
import type { SpaceEngine, Frame } from "../engine/engine";
import type { Target } from "../engine/navigation";
import { placeLabel, placeEdge, type Box } from "./markerLayout";
import { updateMarkerIcon } from "./markerIcon";
import { bindHighlight } from "./highlight";
import { bindInput } from "../engine/input";
import { system, read } from "./destinations";
import { opening as openingSettings } from "./Opening";

const directions = [
  "right",
  "up and right",
  "up",
  "up and left",
  "left",
  "down and left",
  "down",
  "down and right",
];
const direction = (bearing: number) =>
  directions[(8 - Math.round((bearing * 4) / Math.PI)) % 8];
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
    refreshHighlight();
    const width = el.clientWidth,
      height = el.clientHeight;
    const now = performance.now();
    const occupied: Box[] = [];
    if (markers.current.size) {
      for (const control of el.parentElement!.querySelectorAll(
        "header button,.tools,.readout,.hint,.zoom",
      )) {
        const rect = control.getBoundingClientRect();
        if (rect.width) occupied.push(rect);
      }
    }
    // Place in-view names first. Keep each button mounted across the
    // boundary so its icon, focus and click target travel together.
    for (const [id, m] of f.markers) text(distances.current.get(id), km(m.km));
    for (const edge of [false, true]) {
      for (const [id, m] of f.markers) {
        const label = markers.current.get(id);
        if (!label || (m.bearing !== undefined) !== edge) continue;
        const pos = edge
          ? placeEdge(m.x, m.y, width, height, occupied)
          : m.visible &&
            id !== engine.current?.nav.active &&
            placeLabel(m.x, m.y, width, height, occupied);
        if (!pos) {
          label.hidden = true;
          continue;
        }
        // Only ease the handoff. A permanent CSS position transition
        // would leave the marker trailing its planet throughout a drag.
        if (
          !label.hidden &&
          label.classList.contains("edge") !== edge &&
          !e.nav.reduced
        ) {
          const dx = parseFloat(label.style.left) - pos.x;
          const dy = parseFloat(label.style.top) - pos.y;
          label.animate(
            [{ translate: dx + "px " + dy + "px" }, { translate: "0 0" }],
            { duration: 160, easing: "ease-out" },
          );
        }
        updateMarkerIcon(label, m.bearing, now, e.nav.reduced);
        label.hidden = false;
        label.classList.toggle("edge", edge);
        label.classList.toggle("west", pos.west);
        label.style.left = pos.x + "px";
        label.style.top = pos.y + "px";
        if (m.bearing === undefined) {
          label.removeAttribute("aria-description");
          continue;
        }
        text(label.querySelector("small"), km(m.km));
        const description =
          "Distance to surface. Outside view, " + direction(m.bearing) + ".";
        if (label.getAttribute("aria-description") !== description)
          label.setAttribute("aria-description", description);
      }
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
