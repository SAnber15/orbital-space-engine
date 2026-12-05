// A framework-free host. In a consuming project change the import to
// "orbital-space-engine" and serve the packaged maps under /art/.
import {
  SpaceEngine,
  bindInput,
  system,
  type System,
} from "../src/engine/index";

export async function mount(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  onError: (error: unknown) => void,
  worlds: System = system,
) {
  const engine = await SpaceEngine.open(
    canvas,
    worlds,
    signal,
    { failed: onError },
    { travel: { transferSeconds: 3, localSeconds: 1.5 } },
  );

  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const syncMotion = () => engine.setReduced(motion.matches);
  const syncVisibility = () =>
    document.hidden ? engine.pause() : engine.play();
  const resize = () =>
    engine.resize(canvas.clientWidth, canvas.clientHeight, devicePixelRatio);
  const observer = new ResizeObserver(resize);
  const unbind = bindInput(
    canvas,
    engine.nav,
    (x, y) => {
      const id = engine.pick(x, y);
      if (id) engine.travel(id);
    },
    () => engine.invalidate(),
    (x, y) => {
      const hit = engine.surfaceAt(x, y);
      if (hit) engine.inspect(hit.id, hit.direction);
    },
  );

  // The same signal cancels a pending load and tears down a mounted view.
  const dispose = () => {
    observer.disconnect();
    unbind();
    motion.removeEventListener("change", syncMotion);
    document.removeEventListener("visibilitychange", syncVisibility);
    engine.dispose();
  };
  if (signal.aborted) {
    dispose();
    signal.throwIfAborted();
  }
  signal.addEventListener("abort", dispose, { once: true });
  motion.addEventListener("change", syncMotion);
  observer.observe(canvas);
  resize();
  syncMotion();
  try {
    await engine.prepare(signal);
    document.addEventListener("visibilitychange", syncVisibility);
    syncVisibility();
    return engine;
  } catch (error) {
    signal.removeEventListener("abort", dispose);
    dispose();
    throw error;
  }
}
