import { MathUtils, Quaternion, Vector3 } from "three";
import {
  cameraSettings,
  resolveTravelSettings,
  type TravelSettings,
} from "./cameraSettings.js";
import { planFlight, type Pose } from "./flight.js";
import { clearance, type System, type Body } from "./system.js";
import {
  aimFrom,
  approachSurface,
  driftOrbit,
  lowPose,
  forward,
  homePose,
  homeAnchor,
  inspectPose,
  limits,
  magnify,
  maxFov,
  orbitPose,
  turn,
} from "./views.js";

export type Target = string | null;
export type Mode = "look" | "orbit";
type Trip = {
  low: boolean;
  inspecting: boolean;
  landmark?: string;
  target: Target;
  source: Pose;
  aspect: number;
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
  inspecting = false;
  landmark?: string;
  readonly homeBody: Body | undefined;
  private zoomTrack?: Pose;
  // User-controlled orbit before the reversible low-altitude camera pitch.
  private centered?: Pose;
  private passTime = 0;
  private driftWarmup = 0;
  private dx = 0;
  private dy = 0;
  private zoomDelta = 0;
  private drift = true;
  private frame = new Quaternion();
  private framing: { from: Pose; to: Pose; elapsed: number } | null = null;
  private readonly timing: TravelSettings;
  private readonly byId: Map<string, Body>;
  private readonly obstacles;
  constructor(
    readonly system: System,
    private aspect: number,
    timing: Partial<TravelSettings> = {},
  ) {
    this.timing = resolveTravelSettings(timing);
    this.byId = new Map(system.bodies.map((b) => [b.id, b]));
    this.obstacles = system.bodies.map((b) => ({
      center: new Vector3(...b.center),
      radius: clearance(b),
    }));
    for (const b of system.bodies) limits(system, b);
    this.homeBody = homeAnchor(system);
    this.pose = homePose(system, aspect);
  }
  get body() {
    return this.active ? this.byId.get(this.active) : undefined;
  }
  get pivot() {
    return this.body ?? this.homeBody;
  }
  get progress() {
    return this.trip ? this.trip.elapsed / this.trip.path.duration : 1;
  }
  private end(id: Target, low = false) {
    if (id === null) return homePose(this.system, this.aspect);
    const b = this.byId.get(id);
    if (!b) throw Error("Unknown body " + id);
    return low
      ? lowPose(this.system, b, this.aspect)
      : orbitPose(this.system, b, this.aspect);
  }
  private stopInput() {
    this.dx = this.dy = this.zoomDelta = 0;
  }
  private align(to: Pose) {
    this.framing = null;
    if (
      this.reduced ||
      cameraSettings.reframeSeconds <= 0 ||
      (this.pose.eye.equals(to.eye) &&
        this.pose.rotation.equals(to.rotation) &&
        this.pose.fov === to.fov)
    )
      this.pose = to;
    else this.framing = { from: this.pose, to, elapsed: 0 };
  }
  // Only untouched views are recomposed. Preserve the viewer's bearing,
  // the elapsed low pass and any deliberately selected surface point.
  private refit() {
    if (!this.drift) {
      const pose = this.framing?.to ?? this.pose;
      this.align({ ...pose, fov: Math.min(pose.fov, maxFov(this.aspect)) });
    } else if (!this.body) this.align(homePose(this.system, this.aspect));
    else if (this.low)
      this.align(lowPose(this.system, this.body, this.aspect, this.passTime));
    else
      this.align(
        driftOrbit(
          orbitPose(this.system, this.body, this.aspect),
          this.body,
          this.passTime,
        ),
      );
  }
  resize(aspect: number) {
    if (aspect === this.aspect || !(aspect > 0) || !Number.isFinite(aspect))
      return;
    this.aspect = aspect;
    // Keep an active shot continuous. Refit its final pose on arrival.
    if (!this.trip) this.refit();
  }
  private settle(
    id: Target,
    low: boolean,
    inspecting: boolean,
    pose: Pose,
    landmark?: string,
  ) {
    this.zoomTrack = undefined;
    this.centered = undefined;
    this.low = low && id !== null;
    this.inspecting = inspecting;
    this.landmark = landmark;
    this.passTime = 0;
    this.driftWarmup = 0;
    this.pose = pose;
    this.active = id;
    this.mode = id && !this.low ? "orbit" : "look";
    this.trip = null;
    this.framing = null;
    this.frame.copy(pose.rotation);
    this.drift = !inspecting;
    this.stopInput();
  }
  snap(id: Target, low = false) {
    this.settle(id, low, false, this.end(id, low));
  }
  private depart(
    target: Target,
    low: boolean,
    inspecting: boolean,
    end: Pose,
    focus: Vector3,
    landmark?: string,
  ) {
    if (this.reduced) {
      this.settle(target, low, inspecting, end, landmark);
      return true;
    }
    this.stopInput();
    this.trip = {
      low,
      inspecting,
      landmark,
      target,
      source: this.pose,
      aspect: this.aspect,
      path: planFlight(
        this.pose,
        end,
        focus,
        this.obstacles,
        target !== null && target === this.active,
        this.timing,
      ),
      elapsed: 0,
    };
    return true;
  }
  travel(target: Target, low = false) {
    if (this.trip) return false;
    const end = this.end(target, low);
    const focus = target
      ? new Vector3(...this.byId.get(target)!.center)
      : end.eye.clone().addScaledVector(forward(end.rotation), 1000);
    return this.depart(target, low, false, end, focus);
  }
  /** Inspect the outward world-space direction from a body center to a hit. */
  inspect(id: string, direction: Vector3, landmark?: string) {
    const body = this.byId.get(id);
    const length = direction.length();
    if (this.trip || !body || !Number.isFinite(length) || length === 0)
      return false;
    const normal = direction.clone().divideScalar(length);
    const end = inspectPose(
      this.system,
      body,
      this.aspect,
      normal,
      this.pose.rotation,
    );
    const focus = new Vector3(...body.center).addScaledVector(
      normal,
      body.radius,
    );
    return this.depart(id, true, true, end, focus, landmark);
  }
  cancel() {
    const trip = this.trip;
    if (!trip) return;
    this.pose = trip.source;
    this.trip = null;
    if (trip.aspect !== this.aspect) this.refit();
  }
  skip() {
    const trip = this.trip;
    if (!trip) return;
    this.settle(
      trip.target,
      trip.low,
      trip.inspecting,
      trip.path.sample(1),
      trip.landmark,
    );
    if (trip.aspect !== this.aspect) this.refit();
  }
  setReduced(value: boolean) {
    this.reduced = value;
    if (value) {
      this.skip();
      if (this.framing) this.pose = this.framing.to;
      this.framing = null;
      this.stopInput();
    }
  }
  setMode(mode: Mode) {
    const pivot = this.pivot;
    if (!pivot || this.trip || this.mode === mode) return;
    this.zoomTrack = undefined;
    this.centered = undefined;
    this.stopInput();
    this.framing = null;
    this.drift = false;
    this.mode = mode;
    this.frame.copy(this.pose.rotation);
    if (mode === "orbit") {
      const center = new Vector3(...pivot.center);
      const rotation = aimFrom(this.pose.rotation, center.sub(this.pose.eye));
      this.frame.copy(rotation);
      const centered = { ...this.pose, rotation };
      this.centered = this.body ? centered : undefined;
      this.align(this.body ? approachSurface(centered, this.body) : centered);
    }
  }
  private takeControl() {
    if (this.framing && this.mode === "orbit") {
      // Keep input queued while settling onto the pivot. Snapping to the
      // centered pose here used to cut across the last part of a recenter.
      this.frame.copy(this.centered?.rotation ?? this.framing.to.rotation);
      this.drift = false;
      return;
    }
    if (this.framing) {
      this.framing = null;
      this.frame.copy(this.pose.rotation);
    }
    if (this.drift) this.frame.copy(this.pose.rotation);
    if (
      this.mode === "look" &&
      (!this.active || (this.low && (this.drift || this.inspecting)))
    )
      this.zoomTrack ??= this.pose;
    this.drift = false;
  }
  rotate(dx: number, dy: number) {
    if (!this.trip) {
      this.takeControl();
      // At low altitude a small orbit arc crosses a large part of the view.
      const body = this.mode === "orbit" ? this.body : undefined;
      const distance = body
        ? this.pose.eye.distanceTo(new Vector3(...body.center))
        : 1;
      const scale = body
        ? Math.min(1, (2 * (distance - body.radius)) / distance)
        : 1;
      this.dx += dx * scale;
      this.dy += dy * scale;
    }
  }
  zoom(logFactor: number) {
    if (!this.trip) {
      this.takeControl();
      this.zoomDelta = MathUtils.clamp(this.zoomDelta + logFactor, -20, 20);
    }
  }
  tick(dt: number) {
    if (this.trip) {
      const t = this.trip;
      t.elapsed += dt;
      if (t.elapsed >= t.path.duration * (1 - 1e-12)) this.skip();
      else this.pose = t.path.sample(this.progress);
      return true;
    }
    if (this.framing) {
      const shot = this.framing;
      const steering = this.dx || this.dy || this.zoomDelta;
      shot.elapsed += dt * (steering ? 2 : 1);
      const t = MathUtils.smoothstep(
        shot.elapsed,
        0,
        cameraSettings.reframeSeconds,
      );
      const eye = shot.from.eye.clone().lerp(shot.to.eye, t);
      if (this.pivot && t > 0 && t < 1) {
        // Follow the orbital arc. A straight chord between two low camera
        // positions can dip through the surface even when both ends are safe.
        const center = new Vector3(...this.pivot.center);
        const a = shot.from.eye.clone().sub(center);
        const b = shot.to.eye.clone().sub(center);
        const radius = MathUtils.lerp(a.length(), b.length(), t);
        const turn = new Quaternion().setFromUnitVectors(
          a.normalize(),
          b.normalize(),
        );
        eye
          .copy(a)
          .applyQuaternion(new Quaternion().slerp(turn, t))
          .multiplyScalar(radius)
          .add(center);
      }
      this.pose = {
        eye,
        rotation: shot.from.rotation.clone().slerp(shot.to.rotation, t),
        fov: MathUtils.lerp(shot.from.fov, shot.to.fov, t),
      };
      if (t === 1) this.framing = null;
      return true;
    }
    const b = this.mode === "orbit" ? this.pivot : undefined;
    const moving =
      Math.abs(this.dx) + Math.abs(this.dy) + Math.abs(this.zoomDelta) > 1e-6;
    if (!moving) {
      if (this.reduced || !this.drift || !this.body) return false;
      // A stopped approach should pick up orbital drift without a cut in
      // velocity. Integrate a short linear ramp independently of frame rate.
      const ramp = cameraSettings.driftWarmupSeconds;
      const before = Math.max(0, ramp - this.driftWarmup);
      this.driftWarmup += dt;
      const after = Math.max(0, ramp - this.driftWarmup);
      const elapsed =
        ramp > 0 ? dt - (before * before - after * after) / (2 * ramp) : dt;
      this.passTime += elapsed;
      this.pose = this.low
        ? lowPose(this.system, this.body, this.aspect, this.passTime)
        : driftOrbit(this.pose, this.body, elapsed);
      return true;
    }
    const alpha = this.reduced
      ? 1
      : 1 - Math.exp(-cameraSettings.inputResponse * dt);
    const orbit = b && this.body;
    let pose =
      orbit && this.centered
        ? { ...this.centered, fov: this.pose.fov }
        : this.pose;
    if (this.dx || this.dy) {
      const sign = b ? -1 : 1;
      pose = turn(
        pose,
        this.dx * alpha * sign,
        this.dy * alpha * sign,
        b ? new Vector3(...b.center) : undefined,
        this.frame,
      );
    }
    if (this.zoomDelta)
      pose = magnify(
        this.system,
        pose,
        Math.exp(this.zoomDelta * alpha),
        this.pivot,
        this.aspect,
        this.zoomTrack,
        !!this.body,
      );
    this.centered = orbit ? pose : undefined;
    this.pose = orbit ? approachSurface(pose, orbit) : pose;
    if (this.body && this.zoomDelta) {
      const { near } = limits(this.system, this.body);
      const distance = this.pose.eye.distanceTo(
        new Vector3(...this.body.center),
      );
      // A small gap between entry and exit avoids flicker on a trackpad.
      this.low =
        (distance - near) / this.body.radius <
        (this.low ? cameraSettings.lowExit : cameraSettings.lowEnter);
      if (!this.low) {
        this.inspecting = false;
        this.landmark = undefined;
      }
    }
    this.dx *= 1 - alpha;
    this.dy *= 1 - alpha;
    this.zoomDelta *= 1 - alpha;
    return true;
  }
}
