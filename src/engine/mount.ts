import { SpaceEngine, type EngineOptions, type Frame } from "./engine.js";
import { system, type System } from "./system.js";
import { createController, type OrbitalEngine } from "./controller.js";
import { attachControls, attachToolbar } from "./controls.js";

export type MountOptions = EngineOptions & {
  container: HTMLElement;
  universe?: System;
  initialPlanet?: string;
  controls?: boolean;
  interface?: boolean;
  reducedMotion?: boolean;
  signal?: AbortSignal;
  onProgress?: (loaded: number, total: number) => void;
  onFrame?: (frame: Frame) => void;
};

/** Mount one independent view. The promise resolves after its first GPU frame.
 * Abort the signal during setup, or call dispose when removing the host. */
export async function createOrbitalEngine(
  options: MountOptions,
): Promise<OrbitalEngine> {
  const { container, universe = system } = options;
  options.signal?.throwIfAborted();
  const lifetime = new AbortController(),
    { signal } = lifetime;
  const root = document.createElement("div"),
    canvas = document.createElement("canvas");
  root.style.cssText =
    "position:relative;width:100%;height:100%;overflow:hidden;background:black";
  canvas.style.cssText =
    "display:block;width:100%;height:100%;visibility:hidden";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", universe.name);
  root.append(canvas);
  container.append(root);
  let engine: SpaceEngine | undefined,
    controller: ReturnType<typeof createController> | undefined;
  let resize: ResizeObserver | undefined,
    intersection: IntersectionObserver | undefined;
  function dispose() {
    if (signal.aborted) return;
    lifetime.abort();
    options.signal?.removeEventListener("abort", dispose);
    resize?.disconnect();
    intersection?.disconnect();
    controller?.close();
    engine?.dispose(true);
    root.remove();
  }
  options.signal?.addEventListener("abort", dispose, { once: true });
  try {
    engine = await SpaceEngine.open(
      canvas,
      universe,
      signal,
      {
        progress: options.onProgress,
        frame: options.onFrame,
        rendered: () => controller?.rendered(),
        arrived: () => controller?.arrived(),
        failed: (error) => {
          controller?.failed(error);
          dispose();
        },
      },
      options,
    );
    if (signal.aborted) {
      engine.dispose(true);
      signal.throwIfAborted();
    }
    const e = engine;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () =>
      e.setReduced(options.reducedMotion ?? motion.matches);
    const fit = () =>
      e.resize(canvas.clientWidth, canvas.clientHeight, devicePixelRatio);
    resize = new ResizeObserver(fit);
    resize.observe(root);
    fit();
    motion.addEventListener("change", syncMotion, { signal });
    syncMotion();
    e.snap(options.initialPlanet ?? null);
    await e.prepare(signal);
    signal.throwIfAborted();
    controller = createController(e, dispose);
    const { api } = controller;
    if (options.controls !== false) attachControls(api, signal);
    if (options.interface) attachToolbar(root, api, signal);
    canvas.style.visibility = "visible";
    let visible = true;
    const syncPlayback = () => {
      if (signal.aborted) return;
      if (document.hidden || !visible) e.pause();
      else e.play();
    };
    document.addEventListener("visibilitychange", syncPlayback, { signal });
    intersection = new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      syncPlayback();
    });
    intersection.observe(root);
    syncPlayback();
    return api;
  } catch (error) {
    dispose();
    throw error;
  }
}
