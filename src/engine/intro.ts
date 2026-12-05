// Optional browser presentation. No WebGL context, network requests or engine clock.
import { createLightField } from "./lightField.js";

import { openingDefaults } from "./settings.js";
export { openingDefaults };

export type OpeningPhase =
  "seed" | "charge" | "hold" | "collapse" | "burst" | "done";

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const collapseSeconds = 0.19;

// Time and readiness are independent. Slow loads can extend the charge,
// but can never start the irreversible part of the shot early.
export class OpeningClock {
  private elapsed = 0;
  private released: number | null = null;
  private extra = 0;
  constructor(
    private minimum = openingDefaults.minimumDuration,
    private duration = openingDefaults.expansionDuration,
  ) {
    if (!Number.isFinite(duration) || duration <= 0)
      throw Error("Invalid expansion duration");
    if (!Number.isFinite(minimum) || minimum < 0)
      throw Error("Invalid opening duration");
  }
  step(seconds: number, ready: boolean, progress: number) {
    const dt = Math.max(0, seconds);
    this.elapsed += dt;
    if (this.released !== null) {
      // Preserve the brief contraction, then follow elapsed time even on
      // slow GPUs. A single stall can cross at most a quarter of the shot.
      const limit = this.released < collapseSeconds ? 0.08 : this.duration / 4;
      this.released += Math.min(dt, limit);
    } else if (ready && this.elapsed >= this.minimum) this.released = 0;
    const t = this.released ?? 0;
    const charge = this.minimum ? clamp(this.elapsed / this.minimum) : 1;
    // Only a prolonged wait responds to actual map progress. Smooth the last
    // few arrivals so a batch of decoded images cannot produce a flash.
    if (charge === 1 && this.released === null)
      this.extra +=
        (0.4 + 0.6 * clamp(progress) - this.extra) * (1 - Math.exp(-dt * 0.42));
    const phase: OpeningPhase =
      this.released === null
        ? charge < 0.24
          ? "seed"
          : charge < 1
            ? "charge"
            : "hold"
        : t < collapseSeconds
          ? "collapse"
          : t < collapseSeconds + this.duration
            ? "burst"
            : "done";
    return {
      phase,
      seconds: this.elapsed,
      held: Math.max(0, this.elapsed - this.minimum),
      charge,
      extra: this.extra,
      collapse: clamp(t / collapseSeconds),
      burst: clamp((t - collapseSeconds) / this.duration),
    };
  }
}

export type OpeningFrame = ReturnType<OpeningClock["step"]>;

export function playBigBang(
  canvas: HTMLCanvasElement,
  options: {
    minimumDuration?: number;
    expansionDuration?: number;
    explosionIntensity?: number;
    compact?: boolean;
    // Drive an optional live renderer. Always restore it on exit, including Skip.
    onExpansion?: (progress: number) => void;
    onFinish: () => void;
    onPhase?: (phase: OpeningPhase) => void;
  },
) {
  const clock = new OpeningClock(
    options.minimumDuration,
    options.expansionDuration,
  );
  let ready = false,
    progress = 0,
    disposed = false,
    raf = 0;
  let last: number | undefined, phase: OpeningPhase | undefined;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const context = canvas.getContext("2d");
  let draw: ReturnType<typeof createLightField> | undefined;
  if (context && !motion.matches) {
    try {
      draw = createLightField(
        context,
        Math.max(
          0,
          options.explosionIntensity ?? openingDefaults.explosionIntensity,
        ),
        options.compact,
      );
    } catch (error) {
      console.warn("Opening unavailable", error);
    }
  }

  let expanding = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    document.removeEventListener("visibilitychange", visibility);
    motion.removeEventListener("change", finish);
    if (expanding) options.onExpansion?.(1);
  }
  function finish() {
    if (disposed) return;
    dispose();
    options.onFinish();
  }
  function tick(now: number) {
    if (disposed || document.hidden) return;
    if (!draw || motion.matches) return finish();
    const f = clock.step((now - (last ?? now)) / 1000, ready, progress);
    last = now;
    if (phase !== f.phase) {
      phase = f.phase;
      canvas.dataset.phase = phase;
      options.onPhase?.(phase);
    }
    if (phase === "done") return finish();
    try {
      if (phase === "burst") {
        expanding = true;
        options.onExpansion?.(f.burst);
      }
      draw(f);
    } catch (error) {
      console.warn("Opening unavailable", error);
      return finish();
    }
    raf = requestAnimationFrame(tick);
  }
  function visibility() {
    cancelAnimationFrame(raf);
    last = undefined;
    if (!document.hidden) raf = requestAnimationFrame(tick);
  }
  document.addEventListener("visibilitychange", visibility);
  motion.addEventListener("change", finish);
  visibility();
  return {
    update(fraction: number, firstFrameDrawn: boolean) {
      progress = fraction;
      ready = firstFrameDrawn;
    },
    dispose,
  };
}
