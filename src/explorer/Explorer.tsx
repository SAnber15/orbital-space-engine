import { SoftwareRendererError } from "../engine/quality";
import { bindZoomGestures } from "./zoomGestures";
import { LandmarkList, coordinates } from "./Landmarks";
import type { Landmark } from "../engine/system";
import { hasRings } from "../engine/features";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SpaceEngine } from "../engine/engine";
import { Glyph } from "./Glyph";
import {
  system,
  bodies,
  nameOf,
  thumbnail,
  read,
  remember,
  rememberView,
} from "./destinations";
import { preference, mountScene } from "./mountScene";
import { Controls } from "./Controls";
import type { Target, Mode } from "../engine/navigation";
import { brandName, Opening, openingStatus, shouldOpen } from "./Opening";
import { DestinationList } from "./DestinationList";
import { drawOpeningScene } from "./openingScene";
import { Icon } from "../Icon";

type Status = "loading" | "ready" | "simple" | "failed";
type Dialog = "landmarks" | "destinations" | "controls" | null;
export function Explorer() {
  const [status, setStatus] = useState<Status>(() =>
    new URLSearchParams(location.search).get("view") === "simple"
      ? "simple"
      : "loading",
  );
  const [software, setSoftware] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [active, setActive] = useState<Target>(read);
  const [travel, setTravel] = useState<{
    target: Target;
    site?: Landmark;
  } | null>(null);
  const [mode, setMode] = useState<Mode>(active ? "orbit" : "look");
  const [view, setView] = useState<"wide" | "low" | "inspect">("wide");
  const [selected, setSelected] = useState<string>();
  const body = active ? bodies.get(active) : undefined;
  const site = body?.landmarks?.find((s) => s.id === selected);
  const low = view !== "wide";
  const [notice, setNotice] = useState("");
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
    drawOpeningScene(engine.current, slowDraw.current, progress);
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
    remember(id);
    setSelected(engine.current?.nav.landmark);
    setActive(id);
    if (!modal.current?.open) canvas.current?.focus({ preventScroll: true });
    setTravel(null);
    setView(
      engine.current?.nav.inspecting
        ? "inspect"
        : engine.current?.nav.low
          ? "low"
          : "wide",
    );
    setMode(engine.current?.nav.mode ?? (id ? "orbit" : "look"));
    setHint(false);
  }, []);
  const inspect = useCallback((x: number, y: number) => {
    const e = engine.current;
    if (!e || e.nav.trip) return;
    const hit = e.surfaceAt(x, y);
    if (!hit) {
      setNotice("Aim at a planet or moon to inspect its surface.");
      return;
    }
    if (e.inspect(hit.id, hit.direction)) {
      setNotice("");
      setHint(false);
      setTravel({ target: hit.id });
    }
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 2400);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const close = useCallback(() => setDialog(null), []);
  function visit(id: string, site: Landmark) {
    if (engine.current?.visitLandmark(id, site.id)) {
      close();
      setHint(false);
      setTravel({ target: id, site });
    }
  }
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
        setView("wide");
        setSelected(undefined);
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
    if (!e || !e.nav.pivot || e.nav.trip || e.nav.low) return;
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
    setView("wide");
    setSelected(undefined);
    setMode(active ? "orbit" : "look");
    close();
    setTravel(null);
    setHidden(false);
    setStatus(next);
    rememberView(next === "simple");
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
      setView("wide");
      setSelected(undefined);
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
      if (error instanceof SoftwareRendererError) {
        setSoftware(true);
        setOpening(false);
        setStatus("simple");
        return;
      }
      console.warn("Space rendering unavailable", error);
      setTravel(null);
      setHidden(false);
      close();
      setStatus("failed");
    };
    mountScene({
      el,
      abort,
      engine,
      markers,
      distances,
      altitude,
      remaining,
      bar,
      allowSoftware: attempt > 0,
      preferLow: software,
      slowDraw,
      setProgress,
      commit,
      go,
      inspect,
      fail,
      onView: (view, selected, mode) => {
        setView(view);
        setSelected(selected);
        setMode(mode);
      },
      onReady: () => setStatus("ready"),
      onInteract: () => setHint(false),
    })
      .then((cleanup) => {
        if (abort.signal.aborted) cleanup?.();
        else release = cleanup;
      })
      .catch(fail);

    return () => {
      abort.abort();
      release?.();
    };
  }, [mount, attempt, software, commit, go, inspect, close]);
  // Hold the first frame under the opening. Keep resize and hash changes
  // visible without running the full planetary simulation behind a black sky.
  useEffect(() => {
    const e = engine.current;
    if (status !== "ready" || !e) return;
    const visibility = () => {
      if (document.hidden) e.pause();
      else {
        // Freezing the scene for the opening must retain its measured budget.
        e.setReduced(reduced || showingOpening, showingOpening && !reduced);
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
  }, [ready, active, travel, dialog, labels, hidden, mode, view, selected]);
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
      else if (k === "i" && ready && !travel) {
        const box = canvas.current!.getBoundingClientRect();
        inspect(box.left + box.width / 2, box.top + box.height / 2);
      } else if (nav && !travel) {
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
  }, [
    dialog,
    hidden,
    travel,
    ready,
    simple,
    home,
    cancel,
    toggleMode,
    inspect,
  ]);
  const root = useRef<HTMLElement>(null);
  const zoom = useCallback((v: number) => {
    engine.current?.nav.zoom(v);
    engine.current?.invalidate();
    setHint(false);
  }, []);
  useEffect(() => bindZoomGestures(root.current!, zoom), [zoom]);
  const choices = (
    <DestinationList
      active={active}
      ready={ready}
      go={go}
      distances={distances}
      visit={ready ? visit : undefined}
      selected={selected}
    />
  );
  const parentId = active ? bodies.get(active)?.parentId : undefined;
  return (
    <main
      ref={root}
      className={"explorer" + (hidden ? " quiet" : "")}
      data-reduced={reduced || undefined}
      data-state={showingOpening ? "opening" : status}
      data-view={low ? view : mode}
      data-location={active ?? "home"}
      data-flight={travel ? (travel.target ?? "home") : undefined}
    >
      {mount && (
        <canvas
          ref={canvas}
          key={attempt}
          style={{ visibility: status === "ready" ? "visible" : "hidden" }}
          inert={!ready}
          tabIndex={0}
          role="img"
          aria-label="Space view. Drag or use arrow keys to look around. Press D for destinations. Double-click or double-tap a surface to inspect it, or press I to inspect the center."
        />
      )}
      {ready &&
        labels &&
        !travel &&
        !hidden &&
        [
          ...system.bodies.map((b) => ({
            key: b.id,
            name: b.name,
            moon: !!b.parentId,
            site: undefined as Landmark | undefined,
          })),
          ...(body?.landmarks ?? []).map((site) => ({
            key: "@" + site.id,
            name: site.name,
            moon: false,
            site,
          })),
        ].map((item) => (
          <button
            key={item.key}
            hidden
            className={
              item.site
                ? "target landmark"
                : item.moon
                  ? "target moon"
                  : "target"
            }
            data-body={item.site ? undefined : item.key}
            data-landmark={item.site?.id}
            aria-current={
              item.site && selected === item.site.id ? "location" : undefined
            }
            ref={(el) => {
              if (el) markers.current.set(item.key, el);
              else markers.current.delete(item.key);
            }}
            onClick={() =>
              item.site && active ? visit(active, item.site) : go(item.key)
            }
          >
            <svg
              className="marker-icon"
              viewBox="-8 -8 16 16"
              aria-hidden="true"
            >
              <path pathLength="42" />
              <circle fill="currentColor" stroke="none" />
            </svg>
            {item.site && <i className="leader" aria-hidden="true" />}
            <span>
              <b className="marker-action">
                {active === item.key ? "Recenter " : "Fly to "}
              </b>
              {item.site ? (
                <strong className="site-name">{item.name}</strong>
              ) : (
                item.name
              )}
              <small />
            </span>
          </button>
        ))}
      {!hidden && (
        <header className={showingOpening ? "opening-header" : undefined}>
          <button
            className="brand"
            disabled={!ready && !simple}
            aria-label={brandName + " system overview"}
            onClick={home}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
            >
              <use href="#orbital-mark" />
            </svg>
            {brandName}
          </button>
          {showingOpening && (
            <span
              className={
                openingStatus.visible
                  ? "opening-status"
                  : "opening-status sr-only"
              }
              role="status"
            >
              {status === "ready"
                ? openingStatus.entering
                : openingStatus.loading}
            </span>
          )}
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
              : progress >= 0.8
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
          {software && (
            <>
              <p className="software-note">
                Hardware acceleration is unavailable. Explore here or try 3D at
                lower detail.
              </p>
              <button onClick={() => switchView("loading")}>
                Open 3D view
              </button>
            </>
          )}
          <h1>{nameOf(active)}</h1>
          {active && (
            <img
              className="still"
              alt={nameOf(active)}
              src={thumbnail(active)}
            />
          )}
          <div className="choices">{choices}</div>
          {!software && (
            <button onClick={() => switchView("loading")}>Open 3D view</button>
          )}
        </section>
      )}
      {ready && !hidden && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}
      {ready && !hidden && (
        <footer>
          {travel ? (
            <div className="transit">
              <div className="readout">
                <small>In transit</small>
                <h1 aria-live="polite">
                  {travel.site?.name ?? nameOf(travel.target)}
                </h1>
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
                  {site
                    ? nameOf(active) + " · Landmark"
                    : view === "inspect"
                      ? "Surface inspection"
                      : active
                        ? low
                          ? hasRings(bodies.get(active)!)
                            ? "Ring pass"
                            : "Low orbit"
                          : mode === "orbit"
                            ? "In orbit"
                            : "Free look"
                        : "System view"}
                </small>
                <h1
                  data-body={site ? undefined : (active ?? undefined)}
                  aria-live="polite"
                >
                  {site?.name ?? nameOf(active)}
                </h1>
                {parentId && <span>Moon of {nameOf(parentId)}</span>}
                {site && <span>{coordinates(site)}</span>}
                {active && <span ref={altitude} />}
                {!!body?.landmarks?.length && (
                  <button
                    className="local-sites"
                    onClick={() => setDialog("landmarks")}
                  >
                    Landmarks <Glyph name="up" />
                  </button>
                )}
              </div>
              {hint && !active && (
                <div className="hint">
                  Drag to look around <b>·</b> <span>Scroll</span>
                  <em>Pinch</em> to zoom
                  <br />
                  <span>Double-click</span>
                  <em>Double-tap</em> a surface to inspect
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
              {dialog === "landmarks"
                ? nameOf(active) + " landmarks"
                : dialog === "destinations"
                  ? "Destinations"
                  : "Controls"}
            </h2>
            <button aria-label="Close" onClick={close}>
              <Glyph name="close" />
            </button>
          </div>
          {dialog === "landmarks" && body ? (
            <LandmarkList body={body} visit={visit} selected={selected} />
          ) : dialog === "destinations" ? (
            <div className="choices">{choices}</div>
          ) : (
            dialog === "controls" && (
              <Controls
                reduced={reduced}
                toggleReduced={() => setReduced((v) => !v)}
                hide={() => {
                  close();
                  setHidden(true);
                }}
                simple={() => switchView("simple")}
              />
            )
          )}
        </section>
      </dialog>
    </main>
  );
}
