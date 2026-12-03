import { Vector3 } from "three";
import { planFlight, type Pose } from "./flight.js";
import { clearance, type System, type Body } from "./system.js";
import {
  facing,
  lowPose,
  forward,
  homePose,
  limits,
  magnify,
  orbitPose,
  turn,
} from "./views.js";

export type Target = string | null;
export type Mode = "look" | "orbit";
type Trip = {
  low: boolean;
  target: Target;
  source: Pose;
  path: ReturnType<typeof planFlight>;
  elapsed: number;
};
// Pure camera owner. A host supplies time and intent. No browser, UI, route
// or app lifecycle dependencies. Only completed trips change the active body.
export class Navigation {
  pose: Pose;
  active: Target = null;
  mode: Mode = "look";
  trip: Trip | null = null;
  reduced = false;
  low = false;
  private passTime = 0;
  private driftWarmup = 0;
  private dx = 0;
  private dy = 0;
  private zoomDelta = 0;
  private drift = true;
  private readonly byId: Map<string, Body>;
  private readonly obstacles;
  constructor(
    readonly system: System,
    private aspect: number,
  ) {
    this.byId = new Map(system.bodies.map((b) => [b.id, b]));
    this.obstacles = system.bodies.map((b) => ({
      center: new Vector3(...b.center),
      radius: clearance(b),
    }));
    for (const b of system.bodies) limits(system, b);
    this.pose = homePose(system, aspect);
  }
  get body() {
    return this.active ? this.byId.get(this.active) : undefined;
  }
  get progress() {
    return this.trip ? this.trip.elapsed / this.trip.path.duration : 1;
  }
  private end(id: Target, low = false) {
    const b = id === null ? undefined : this.byId.get(id);
    if (id !== null && !b) throw Error("Unknown body " + id);
    if (b && low) return lowPose(this.system, b, this.aspect, this.passTime);
    return b
      ? orbitPose(this.system, b, this.aspect)
      : homePose(this.system, this.aspect);
  }
  private stopInput() {
    this.dx = this.dy = this.zoomDelta = 0;
  }
  resize(aspect: number) {
    this.aspect = aspect;
    if (!this.trip && this.drift) this.pose = this.end(this.active, this.low);
  }
  snap(id: Target, low = false) {
    this.low = low && id !== null;
    this.passTime = 0;
    this.driftWarmup = 0;
    this.pose = this.end(id, this.low);
    this.active = id;
    this.mode = id && !this.low ? "orbit" : "look";
    this.trip = null;
    this.drift = true;
    this.stopInput();
  }
  travel(target: Target, low = false) {
    if (this.trip) return false;
    if (this.reduced) {
      this.snap(target, low);
      return true;
    }
    const end =
      target && low
        ? lowPose(this.system, this.byId.get(target)!, this.aspect)
        : this.end(target);
    const focus = target
      ? new Vector3(...this.byId.get(target)!.center)
      : end.eye.clone().addScaledVector(forward(end.rotation), 1000);
    this.stopInput();
    this.trip = {
      low,
      target,
      source: this.pose,
      path: planFlight(
        this.pose,
        end,
        focus,
        this.obstacles,
        target !== null && target === this.active,
      ),
      elapsed: 0,
    };
    return true;
  }
  cancel() {
    if (this.trip) {
      this.pose = this.trip.source;
      this.trip = null;
    }
  }
  skip() {
    if (this.trip) this.snap(this.trip.target, this.trip.low);
  }
  setReduced(value: boolean) {
    this.reduced = value;
    if (value) {
      this.skip();
      this.stopInput();
    }
  }
  setMode(mode: Mode) {
    if (!this.body || this.trip || this.mode === mode) return;
    this.stopInput();
    this.drift = false;
    this.mode = mode;
    if (mode === "orbit") {
      const center = new Vector3(...this.body.center);
      this.pose = {
        ...this.pose,
        rotation: facing(center.sub(this.pose.eye)),
      };
    }
  }
  rotate(dx: number, dy: number) {
    if (!this.trip) {
      this.dx += dx;
      this.dy += dy;
      this.drift = false;
    }
  }
  zoom(logFactor: number) {
    if (!this.trip) {
      this.zoomDelta += logFactor;
      this.drift = false;
    }
  }
  tick(dt: number) {
    if (this.trip) {
      const t = this.trip;
      t.elapsed += dt;
      if (this.progress >= 1) this.skip();
      else this.pose = t.path.sample(this.progress);
      return true;
    }
    const b = this.mode === "orbit" ? this.body : undefined;
    const center = b ? new Vector3(...b.center) : undefined;
    const moving =
      Math.abs(this.dx) + Math.abs(this.dy) + Math.abs(this.zoomDelta) > 1e-6;
    if (!moving) {
      if (this.reduced || !this.drift || !this.body) return false;
      // A stopped approach should pick up orbital drift without a cut in
      // velocity. Integrate a short linear ramp independently of frame rate.
      const ramp = 0.65;
      const before = Math.max(0, ramp - this.driftWarmup);
      this.driftWarmup += dt;
      const after = Math.max(0, ramp - this.driftWarmup);
      const elapsed = dt - (before * before - after * after) / (2 * ramp);
      if (this.low) {
        this.passTime += elapsed;
        this.pose = lowPose(this.system, this.body, this.aspect, this.passTime);
      } else if (center) {
        this.pose = turn(this.pose, elapsed * 0.012, 0, center);
      } else return false;
      return true;
    }
    const alpha = this.reduced ? 1 : 1 - Math.exp(-18 * dt);
    if (this.dx || this.dy) {
      const sign = b ? -1 : 1;
      this.pose = turn(
        this.pose,
        this.dx * alpha * sign,
        this.dy * alpha * sign,
        center,
      );
    }
    if (this.zoomDelta)
      this.pose = magnify(
        this.system,
        this.pose,
        Math.exp(this.zoomDelta * alpha),
        b,
      );
    this.dx *= 1 - alpha;
    this.dy *= 1 - alpha;
    this.zoomDelta *= 1 - alpha;
    return true;
  }
}
