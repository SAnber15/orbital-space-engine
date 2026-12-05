import type { SpaceEngine } from "./engine.js";
import type { Mode, Target } from "./navigation.js";
import type { Body, Landmark } from "./system.js";

export type Destination = { planet: Target; landmark?: string };
export type OrbitState = {
  planet: Target;
  landmark?: string;
  view: "home" | "wide" | "low" | "inspect";
  mode: Mode;
  traveling: boolean;
  destination: Destination | null;
  reducedMotion: boolean;
};
export type OrbitalEvents = {
  travelStarted: Destination;
  travelCancelled: Destination;
  planetArrived: Body;
  landmarkSelected: Landmark & { planet: string };
  home: undefined;
  change: OrbitState;
  error: unknown;
  disposed: undefined;
};

// Selection is an intent. Arrival is delivered only after a rendered frame,
// including Skip and instant motion. Cancelling never opens destination content.
export function createController(engine: SpaceEngine, dispose: () => void) {
  const nav = engine.nav;
  const listeners: {
    [K in keyof OrbitalEvents]: Set<(value: OrbitalEvents[K]) => void>;
  } = {
    travelStarted: new Set(),
    travelCancelled: new Set(),
    planetArrived: new Set(),
    landmarkSelected: new Set(),
    home: new Set(),
    change: new Set(),
    error: new Set(),
    disposed: new Set(),
  };
  let destination: Destination | null = null;
  let closed = false;
  function on<K extends keyof OrbitalEvents>(
    event: K,
    fn: (value: OrbitalEvents[K]) => void,
  ) {
    if (closed) throw Error("Engine disposed");
    const set = listeners[event];
    set.add(fn);
    return () => {
      set.delete(fn);
    };
  }
  function emit<K extends keyof OrbitalEvents>(
    event: K,
    value: OrbitalEvents[K],
  ) {
    for (const fn of [...listeners[event]]) {
      try {
        fn(value);
      } catch (error) {
        reportError(error);
      }
    }
  }
  const state = (): OrbitState => ({
    planet: nav.active,
    landmark: nav.landmark,
    mode: nav.mode,
    view: nav.inspecting
      ? "inspect"
      : nav.low
        ? "low"
        : nav.active
          ? "wide"
          : "home",
    traveling: !!destination,
    destination: destination && { ...destination },
    reducedMotion: nav.reduced,
  });
  let last = state();
  function changed(force = false) {
    if (closed) return;
    if (
      !force &&
      last.planet === nav.active &&
      last.landmark === nav.landmark &&
      last.mode === nav.mode &&
      last.reducedMotion === nav.reduced &&
      (last.view === "inspect") === nav.inspecting &&
      (last.view === "low" || last.view === "inspect") === nav.low
    )
      return;
    last = state();
    emit("change", state());
  }
  function start(target: Destination, run: () => boolean) {
    if (closed || destination || !run()) return false;
    destination = target;
    emit("travelStarted", { ...target });
    changed(true);
    return true;
  }
  function travelTo(id: string, view: "wide" | "low" = "wide") {
    if (!engine.system.bodies.some((b) => b.id === id)) return false;
    return start({ planet: id }, () => engine.travel(id, view === "low"));
  }
  function inspectAt(x: number, y: number) {
    if (closed || destination) return false;
    const hit = engine.surfaceAt(x, y);
    return hit
      ? start({ planet: hit.id }, () => engine.inspect(hit.id, hit.direction))
      : false;
  }
  const api = {
    engine,
    on,
    dispose,
    get state() {
      return state();
    },
    travelTo,
    inspectAt,
    visitLandmark(planet: string, landmark: string) {
      return start({ planet, landmark }, () =>
        engine.visitLandmark(planet, landmark),
      );
    },
    goHome() {
      return start({ planet: null }, () => engine.travel(null));
    },
    setMode(mode: Mode) {
      if (closed || destination || !nav.pivot) return false;
      nav.setMode(mode);
      engine.invalidate();
      changed();
      return true;
    },
    zoom(amount: number) {
      if (closed || destination || !Number.isFinite(amount)) return false;
      nav.zoom(amount);
      engine.invalidate();
      return true;
    },
    rotate(dx: number, dy: number) {
      if (closed || destination || !Number.isFinite(dx) || !Number.isFinite(dy))
        return false;
      nav.rotate(dx, dy);
      engine.invalidate();
      return true;
    },
    skip() {
      if (closed || !nav.trip) return false;
      engine.skip();
      return true;
    },
    cancel() {
      if (closed || !nav.trip || !destination) return false;
      const cancelled = destination;
      destination = null;
      engine.cancel();
      emit("travelCancelled", cancelled);
      changed(true);
      return true;
    },
  };
  return {
    api,
    rendered() {
      if (!destination) changed();
    },
    arrived() {
      const body = nav.body,
        site = body?.landmarks?.find((s) => s.id === nav.landmark);
      destination = null;
      if (body) {
        emit("planetArrived", body);
        if (site) emit("landmarkSelected", { ...site, planet: body.id });
      } else emit("home", undefined);
      changed(true);
    },
    failed(error: unknown) {
      emit("error", error);
    },
    close() {
      if (closed) return;
      closed = true;
      destination = null;
      emit("disposed", undefined);
      for (const set of Object.values(listeners)) set.clear();
    },
  };
}
export type OrbitalEngine = ReturnType<typeof createController>["api"];
