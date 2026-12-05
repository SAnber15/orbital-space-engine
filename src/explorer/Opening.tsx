import { useLayoutEffect, useRef, useState } from "react";
import { browserProfile, qualityFrom } from "../engine/quality";
import { openingDefaults, playBigBang } from "../engine/intro";

// Host policy lives here. Other apps can use the effect without this UI.
export const explorerQuality = qualityFrom(
  new URLSearchParams(location.search).get("quality"),
);
export const opening = {
  ...openingDefaults,
  // If even the initial draw takes this long to present, reuse that frame.
  // Set to Infinity to always run the full 3D expansion.
  slowDrawMs: 240,
};
const seen = "orbital.big-bang.seen";

export function shouldOpen() {
  if (
    !opening.enabled ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return false;
  try {
    return opening.playOnEveryVisit || !localStorage.getItem(seen);
  } catch {
    return true;
  }
}

export function Opening({
  ready,
  progress,
  expand,
  finish,
  simple,
}: {
  ready: boolean;
  progress: number;
  expand: (progress: number) => void;
  finish: () => void;
  simple: () => void;
}) {
  const surface = useRef<HTMLCanvasElement>(null);
  const effect = useRef<ReturnType<typeof playBigBang> | null>(null);
  const [waiting, setWaiting] = useState(false);
  useLayoutEffect(() => {
    if (!opening.playOnEveryVisit) {
      try {
        localStorage.setItem(seen, "1");
      } catch {
        /* Storage is optional. */
      }
    }
    const animation = playBigBang(surface.current!, {
      ...opening,
      compact: browserProfile(explorerQuality) === "low",
      onExpansion: expand,
      onFinish: finish,
      onPhase: (phase) => setWaiting(phase === "hold"),
    });
    effect.current = animation;
    function key(event: KeyboardEvent) {
      if (
        opening.allowSkip &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        (event.key === "Escape" || event.key.toLowerCase() === "s")
      ) {
        event.preventDefault();
        finish();
      }
    }
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      animation.dispose();
      effect.current = null;
    };
  }, [finish, expand]);
  useLayoutEffect(() => {
    effect.current?.update(progress, ready);
  }, [progress, ready]);
  return (
    <section className="opening" aria-label="Opening the star system">
      <canvas ref={surface} aria-hidden="true" />
      <div className="heartbeat" aria-hidden="true" />
      <span className="opening-status" role="status">
        {ready ? "Entering the star system" : "Preparing the star system"}
      </span>
      <div className="opening-actions">
        {opening.allowSkip && (
          <button
            onClick={finish}
            aria-keyshortcuts="Escape S"
            title="Skip opening (Esc or S)"
          >
            Skip
          </button>
        )}
        <button
          className={waiting ? "" : "opening-alternative"}
          onClick={simple}
        >
          Simple view
        </button>
      </div>
    </section>
  );
}
