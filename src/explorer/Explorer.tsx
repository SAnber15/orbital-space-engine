import { hasRings } from "../engine/features";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SpaceEngine, Frame } from "../engine/engine";
import type { Target, Mode } from "../engine/navigation";
import { system as defaultSystem } from "../engine/system";
import { frost } from "../../examples/frost";
import { bindInput } from "../engine/input";
import { Opening, shouldOpen, opening as openingSettings } from "./Opening";
import { Icon } from "../Icon";

const paths = {
  expand: "M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5",
  labels: "M4 12a8 8 0 1 0 16 0 8 8 0 0 0-16 0M12 2v5m0 10v5M2 12h5m10 0h5",
  help: "M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20M9 9a3 3 0 1 1 4.6 2.5c-1.2.8-1.6 1.3-1.6 2.5M12 17h.01",
  close: "m6 6 12 12M18 6 6 18",
  up: "m6 15 6-6 6 6",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  compass: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M16.5 7.5l-3 6-6 3 3-6z",
  hide: "M3 3l18 18M10 5q7-2 12 7l-3 4M6 6q-3 2-4 6 6 10 15 6M10 10a3 3 0 0 0 4 4",
  minus: "M5 12h14",
  plus: "M5 12h14M12 5v14",
};
function Glyph({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
const system =
  import.meta.env.DEV &&
  new URLSearchParams(location.search).get("system") === "lab"
    ? { ...defaultSystem, bodies: [...defaultSystem.bodies, frost] }
    : defaultSystem;
const bodies = new Map(system.bodies.map((b) => [b.id, b]));
const thumbnail = (id: string) => {
  const b = bodies.get(id)!;
  return b.maps?.thumbnail ?? "/art/" + b.surface + "-thumb.webp";
};
const nameOf = (id: Target) => (id ? bodies.get(id)!.name : system.name);
const read = (): Target => {
  const id = location.hash.match(/^#\/world\/([a-z0-9-]+)$/)?.[1];
  return id && bodies.has(id) ? id : null;
};
const km = (n: number) => Math.round(n).toLocaleString("en-US") + " km";
const preference = () => matchMedia("(prefers-reduced-motion: reduce)");
const text = (el: HTMLElement | null | undefined, s: string) => {
  if (el && el.textContent !== s) el.textContent = s;
};
type Status = "loading" | "ready" | "simple" | "failed";
type Dialog = "destinations" | "controls" | null;
export function Explorer() {
  const [status, setStatus] = useState<Status>(() =>
    new URLSearchParams(location.search).get("view") === "simple"
      ? "simple"
      : "loading",
  );
  const [attempt, setAttempt] = useState(0);
  const [active, setActive] = useState<Target>(read);
  const [travel, setTravel] = useState<{ target: Target } | null>(null);
  const [mode, setMode] = useState<Mode>(active ? "orbit" : "look");
  const [low, setLow] = useState(false);
  const [labels, setLabels] = useState(true);
  const [hidden, setHidden] = useState(false);
  const [hint, setHint] = useState(true);
  const [reduced, setReduced] = useState(() => preference().matches);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [progress, setProgress] = useState(0);
  const [opening, setOpening] = useState(shouldOpen);
  const finishOpening = useCallback(() => setOpening(false), []);
  const canvas = useRef<HTMLCanvasElement>(null),
    engine = useRef<SpaceEngine | null>(null);
  const slowDraw = useRef(false);
  const expand = useCallback((progress: number) => {
    const e = engine.current;
    if (!e) return;
    const el = e.canvas;
    // Choose once per shot. On very slow graphics paths, expanding the
    // already drawn frame avoids blocking Skip with repeated GPU work.
    el.dataset.expansion ??= slowDraw.current ? "composite" : "scene";
    if (el.dataset.expansion === "scene")
      e.setExpansion(progress, openingSettings);
    else if (progress < 1) {
      const scale = 1 - (1 - progress) ** 3;
      const edge = Math.max(0, (progress - 0.68) / 0.32);
      el.style.transform = "scale(" + scale + ")";
      el.style.maskImage =
        "radial-gradient(ellipse closest-side, black " +
        (51 + 95 * edge) +
        "%, transparent " +
        (100 + 98 * edge) +
        "%)";
    } else {
      el.style.transform = "";
      el.style.maskImage = "";
    }
    if (progress === 1) delete el.dataset.expansion;
  }, []);
  const markers = useRef(new Map<string, HTMLButtonElement>()),
    distances = useRef(new Map<string, HTMLElement>());
  const modal = useRef<HTMLDialogElement>(null),
    altitude = useRef<HTMLSpanElement>(null),
    remaining = useRef<HTMLSpanElement>(null),
    bar = useRef<HTMLDivElement>(null);
  const simple = status === "simple",
    mount = status === "ready" || status === "loading",
    showingOpening = mount && opening && !reduced && attempt === 0,
    ready = status === "ready" && !showingOpening;
  const commit = useCallback((id: Target) => {
    const hash = id ? "#/world/" + id : "";
    if (location.hash !== hash)
      history.pushState(null, "", location.pathname + location.search + hash);
    setActive(id);
    if (!modal.current?.open) canvas.current?.focus({ preventScroll: true });
    setTravel(null);
    setLow(engine.current?.nav.low ?? false);
    setMode(engine.current?.nav.mode ?? (id ? "orbit" : "look"));
    setHint(false);
  }, []);
  const close = useCallback(() => setDialog(null), []);
  const go = useCallback(
    (id: Target) => {
      close();
      setHint(false);
      const e = engine.current;
      if (!e) {
        if (simple) commit(id);
        return;
      }
      if (e.nav.trip) return;
      if (e.nav.active === id) {
        e.snap(id);
        setLow(false);
        setMode(id ? "orbit" : "look");
        return;
      }
      if (e.travel(id)) setTravel({ target: id });
    },
    [close, commit, simple],
  );
  const cancel = useCallback(() => {
    engine.current?.cancel();
    canvas.current?.focus({ preventScroll: true });
    setTravel(null);
  }, []);
  const home = useCallback(() => {
    if (engine.current?.nav.trip) {
      engine.current.snap(null);
      commit(null);
      return;
    }
    go(null);
  }, [commit, go]);
  const toggleMode = useCallback(() => {
    const e = engine.current;
    if (!e || !e.nav.active || e.nav.trip || e.nav.low) return;
    e.nav.setMode(e.nav.mode === "orbit" ? "look" : "orbit");
    e.invalidate();
    setMode(e.nav.mode);
    setHint(false);
  }, []);
  function changeAltitude() {
    if (active && engine.current?.travel(active, !low))
      setTravel({ target: active });
  }
  function switchView(next: Status) {
    setLow(false);
    setMode(active ? "orbit" : "look");
    close();
    setTravel(null);
    setHidden(false);
    setStatus(next);
    const url = new URL(location.href);
    if (next === "simple") url.searchParams.set("view", "simple");
    else url.searchParams.delete("view");
    history.replaceState(null, "", url);
    if (next === "loading") {
      setAttempt((n) => n + 1);
      setProgress(0);
    }
  }
  useEffect(() => {
    const media = preference();
    const changed = () => {
      setReduced(media.matches);
      if (media.matches) setOpening(false);
    };
    media.addEventListener("change", changed);
    return () => media.removeEventListener("change", changed);
  }, []);

  useEffect(() => {
    function restore() {
      const id = read();
      engine.current?.snap(id);
      setLow(false);
      setTravel(null);
      setActive(id);
      setMode(id ? "orbit" : "look");
      close();
    }
    window.addEventListener("hashchange", restore);
    return () => window.removeEventListener("hashchange", restore);
  }, [close]);
  useEffect(() => {
    if (!mount) return;
    const el = canvas.current!,
      abort = new AbortController();
    let release: (() => void) | undefined;
    const fail = (error: unknown) => {
      if (abort.signal.aborted) return;
      console.warn("Space rendering unavailable", error);
      setTravel(null);
      setHidden(false);
      close();
      setStatus("failed");
    };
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
      if (bar.current)
        bar.current.style.transform = "scaleX(" + f.progress + ")";
    };
    async function start() {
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
          setHint(false);
        },
      );
      release = () => {
        resize.disconnect();
        unbind();
        e.dispose();
        engine.current = null;
      };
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
      setStatus("ready");
    }
    start().catch(fail);
    return () => {
      abort.abort();
      release?.();
    };
  }, [mount, attempt, commit, go, close]);
  // Hold the first frame under the opening. Keep resize and hash changes
  // visible without running the full planetary simulation behind a black sky.
  useEffect(() => {
    const e = engine.current;
    if (status !== "ready" || !e) return;
    const visibility = () => {
      if (document.hidden) e.pause();
      else {
        e.setReduced(reduced || showingOpening);
        e.invalidate();
        e.play();
      }
    };
    visibility();
    document.addEventListener("visibilitychange", visibility);
    return () => document.removeEventListener("visibilitychange", visibility);
  }, [status, reduced, showingOpening]);
  useEffect(() => {
    engine.current?.invalidate();
  }, [ready, active, travel, dialog, labels, hidden, mode]);
  useEffect(() => {
    const d = modal.current!;
    if (dialog && !d.open) d.showModal();
    else if (!dialog && d.open) d.close();
  }, [dialog]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((!ready && !simple) || e.ctrlKey || e.metaKey || e.altKey || dialog)
        return;
      const nav = engine.current?.nav;
      const k = e.key.toLowerCase();
      if (k === "escape") {
        if (hidden) setHidden(false);
        else if (travel) cancel();
        else home();
      } else if (k === "d" && !travel && (ready || simple))
        setDialog("destinations");
      else if (k === "?" && ready) setDialog("controls");
      else if (k === "h" && ready) setHidden((v) => !v);
      else if (k === "l" && ready) setLabels((v) => !v);
      else if (k === "home") home();
      else if (k === "s" && travel) engine.current?.skip();
      else if (k === "o" && ready) toggleMode();
      else if (nav && !travel) {
        const step = e.shiftKey ? 0.24 : 0.075;
        if (k === "arrowleft") nav.rotate(step, 0);
        else if (k === "arrowright") nav.rotate(-step, 0);
        else if (k === "arrowup") nav.rotate(0, step);
        else if (k === "arrowdown") nav.rotate(0, -step);
        else if (k === "+" || k === "=") nav.zoom(-0.22);
        else if (k === "-") nav.zoom(0.22);
        else return;
        engine.current?.invalidate();
        setHint(false);
      } else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [dialog, hidden, travel, ready, simple, home, cancel, toggleMode]);
  const zoom = (v: number) => {
    engine.current?.nav.zoom(v);
    engine.current?.invalidate();
    setHint(false);
  };
  const choices = system.bodies.map((b) => (
    <button
      key={b.id}
      className="choice"
      onClick={() => go(b.id)}
      aria-label={
        active === b.id && ready ? b.name + " Recenter" : "Visit " + b.name
      }
      aria-current={active === b.id ? "location" : undefined}
    >
      <img src={thumbnail(b.id)} alt="" />
      <span>
        {b.name}
        {ready && (
          <small
            ref={(el) => {
              if (el) distances.current.set(b.id, el);
              else distances.current.delete(b.id);
            }}
          />
        )}
      </span>
      {active === b.id && ready ? (
        <small>Recenter</small>
      ) : (
        <Glyph name="arrow" />
      )}
    </button>
  ));
  return (
    <main
      className={"explorer" + (hidden ? " quiet" : "")}
      data-state={showingOpening ? "opening" : status}
      data-view={low ? "low" : mode}
      data-location={active ?? "home"}
      data-flight={travel ? (travel.target ?? "home") : undefined}
    >
      {mount && (
        <canvas
          ref={canvas}
          key={attempt}
          inert={!ready}
          tabIndex={0}
          role="img"
          aria-label="Space view. Drag or use arrow keys to look around. Press D for destinations."
        />
      )}
      {ready &&
        labels &&
        !travel &&
        !hidden &&
        system.bodies
          .filter((b) => b.id !== active)
          .map((b) => (
            <button
              key={b.id}
              hidden
              className="target"
              aria-label={"Fly to " + b.name}
              ref={(el) => {
                if (el) markers.current.set(b.id, el);
                else markers.current.delete(b.id);
              }}
              onClick={() => go(b.id)}
            >
              <i />
              <span>{b.name}</span>
            </button>
          ))}
      {!hidden && (ready || simple) && (
        <header>
          <button
            className="brand"
            aria-label="Orbital system overview"
            onClick={home}
          >
            <Icon name="orbit" />
            Orbital
          </button>
          {ready && (
            <nav aria-label="View controls">
              <button
                title="System overview (Home)"
                aria-label="Home"
                onClick={home}
              >
                <Icon name="home" />
              </button>
              <button
                title="Object labels (L)"
                aria-label="Object labels"
                aria-pressed={labels}
                onClick={() => setLabels((v) => !v)}
              >
                <Glyph name="labels" />
              </button>
              {document.fullscreenEnabled && (
                <button
                  className="fullscreen"
                  title="Toggle fullscreen"
                  aria-label="Toggle fullscreen"
                  onClick={() =>
                    void (
                      document.fullscreenElement
                        ? document.exitFullscreen()
                        : document.documentElement.requestFullscreen()
                    ).catch(() => setDialog("controls"))
                  }
                >
                  <Glyph name="expand" />
                </button>
              )}
              <button
                title="Controls and settings (?)"
                aria-label="Controls and settings"
                onClick={() => setDialog("controls")}
              >
                <Glyph name="help" />
              </button>
            </nav>
          )}
        </header>
      )}
      {hidden && (
        <button
          className="restore"
          aria-label="Show controls"
          title="Show controls (H)"
          onClick={() => setHidden(false)}
        >
          <Glyph name="compass" />
        </button>
      )}
      {showingOpening && (
        <Opening
          ready={status === "ready"}
          progress={progress}
          expand={expand}
          finish={finishOpening}
          simple={() => switchView("simple")}
        />
      )}
      {!showingOpening && !ready && !simple && (
        <section className="loading">
          <div className="seed" />
          <h1 aria-live="polite">
            {status === "failed"
              ? "3D view unavailable"
              : progress === 1
                ? "Preparing the first view…"
                : "Opening the star system…"}
          </h1>
          {status === "failed" && (
            <button onClick={() => switchView("loading")}>Retry 3D</button>
          )}
          <button onClick={() => switchView("simple")}>Simple view</button>
        </section>
      )}
      {simple && (
        <section className="fallback">
          <small>Simple view</small>
          <h1>{nameOf(active)}</h1>
          {active && (
            <img
              className="still"
              alt={nameOf(active)}
              src={thumbnail(active)}
            />
          )}
          <div className="choices">{choices}</div>
          <button onClick={() => switchView("loading")}>Open 3D view</button>
        </section>
      )}
      {ready && !hidden && (
        <footer>
          {travel ? (
            <div className="transit">
              <div className="readout">
                <small>In transit</small>
                <h1 aria-live="polite">{nameOf(travel.target)}</h1>
                <span ref={remaining} />
              </div>
              <div className="track">
                <div ref={bar} />
              </div>
              <div className="actions">
                <button onClick={cancel}>Cancel</button>
                <button onClick={() => engine.current?.skip()}>
                  Skip <Glyph name="arrow" />
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="readout">
                <small>
                  {active
                    ? low
                      ? hasRings(bodies.get(active)!)
                        ? "Ring pass"
                        : "Low orbit"
                      : mode === "orbit"
                        ? "In orbit"
                        : "Free look"
                    : "System view"}
                </small>
                <h1 aria-live="polite">{nameOf(active)}</h1>
                {active && <span ref={altitude} />}
              </div>
              {hint && !active && (
                <div className="hint">
                  Drag to look around <b>·</b> <span>Scroll</span>
                  <em>Pinch</em> to zoom
                </div>
              )}
              <div className="tools">
                {active && (
                  <button onClick={changeAltitude}>
                    {low
                      ? "Wide orbit"
                      : hasRings(bodies.get(active)!)
                        ? "Ring pass"
                        : "Low orbit"}
                  </button>
                )}
                {active && !low && (
                  <button onClick={toggleMode}>
                    {mode === "orbit" ? "Look around" : "Orbit planet"}
                  </button>
                )}
                <button
                  className="destinations"
                  onClick={() => setDialog("destinations")}
                >
                  <Glyph name="compass" />
                  Destinations
                  <Glyph name="up" />
                </button>
              </div>
              <div className="zoom">
                <button aria-label="Zoom in" onClick={() => zoom(-0.24)}>
                  <Glyph name="plus" />
                </button>
                <button aria-label="Zoom out" onClick={() => zoom(0.24)}>
                  <Glyph name="minus" />
                </button>
              </div>
            </>
          )}
        </footer>
      )}
      <dialog
        ref={modal}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        onClick={(e) => {
          if (e.target === modal.current) close();
        }}
        aria-labelledby="dialog-title"
      >
        <section>
          <div className="heading">
            <h2 id="dialog-title">
              {dialog === "destinations" ? "Destinations" : "Controls"}
            </h2>
            <button aria-label="Close" onClick={close}>
              <Glyph name="close" />
            </button>
          </div>
          {dialog === "destinations" ? (
            <div className="choices">{choices}</div>
          ) : (
            dialog === "controls" && (
              <>
                <dl>
                  <dt>Look around or orbit</dt>
                  <dd>Drag / arrows</dd>
                  <dt>Zoom</dt>
                  <dd>Scroll / pinch / ±</dd>
                  <dt>Travel</dt>
                  <dd>Select a planet</dd>
                  <dt>Destinations</dt>
                  <dd>D</dd>
                  <dt>Orbit / free look</dt>
                  <dd>O</dd>
                  <dt>Object labels</dt>
                  <dd>L</dd>
                  <dt>Cancel / skip flight</dt>
                  <dd>Esc / S</dd>
                  <dt>System view</dt>
                  <dd>Home</dd>
                </dl>
                <button
                  className="setting"
                  aria-pressed={reduced}
                  onClick={() => setReduced((v) => !v)}
                >
                  Reduce motion <strong>{reduced ? "On" : "Off"}</strong>
                </button>
                <button
                  className="setting"
                  onClick={() => {
                    close();
                    setHidden(true);
                  }}
                >
                  <Glyph name="hide" />
                  Hide controls <strong>H</strong>
                </button>
                <button
                  className="setting"
                  onClick={() => switchView("simple")}
                >
                  Simple view
                </button>
              </>
            )
          )}
        </section>
      </dialog>
    </main>
  );
}
