import {
  completedFrame,
  interruptible,
  nextPaint,
  withVisibleTimeout,
} from "./readiness.js";
import {
  browserProfile,
  softwareRenderer,
  SoftwareRendererError,
  graphicsProfiles,
  type Profile,
  type Quality,
} from "./quality.js";
import { SpherePool } from "./geometry.js";
import { nearestSurface } from "./picking.js";
import {
  qualitySettings,
  renderSettings,
  type TravelSettings,
} from "./settings.js";
import {
  projectMarkers,
  projectLandmarks,
  type Obstruction,
  type ScreenBox,
} from "./markers.js";
import {
  NoToneMapping,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Group,
  type Mesh,
  type Texture,
} from "three";
import { drawExpansion, type ExpansionOptions } from "./expansion.js";
import { Navigation, type Target } from "./navigation.js";
import { createSky } from "./sky.js";
import { createPlanet, noiseTexture } from "./planets.js";
import { validateSystem, type System } from "./system.js";
import { skyExposure } from "./lighting.js";
import { loadTextures } from "./textures.js";
import { sunlightAt } from "./views.js";
import { RenderScale } from "./resolution.js";
import { solarRadius } from "./skyShaders.js";

export type Marker = {
  /** Preferred label position in CSS pixels, including the edge when outside. */
  x: number;
  y: number;
  visible: boolean;
  km: number;
  /** Arrow angle clockwise from screen right, in radians. */
  bearing?: number;
  /** A nearer globe covers the center or label anchor. Point inward from its limb. */
  obstruction?: Obstruction;
  /** Test a custom label footprint against nearer globes in this frame. */
  obstructionAt?: (box: ScreenBox) => Obstruction | undefined;
};
export type Frame = {
  markers: Map<string, Marker>;
  landmarks: Map<string, Marker>;
  progress: number;
  remainingKm: number;
  altitudeKm: number;
};
export type EngineOptions = {
  travel?: Partial<TravelSettings>;
  quality?: Quality;
  /** Reject before fetching maps so a host can offer an alternative. */
  softwareRendering?: "allow" | "reject";
  /** Directory containing the supplied art, including compact/. */
  assetBase?: string;
};
const contextOptions = (profile: Profile): WebGLContextAttributes => ({
  antialias: profile !== "low",
  alpha: false,
  powerPreference: profile === "high" ? "high-performance" : "default",
});
type Events = {
  progress?: (loaded: number, total: number) => void;
  frame?: (state: Frame) => void;
  rendered?: () => void;
  arrived?: (target: Target) => void;
  failed?: (reason: unknown) => void;
};

// Owns one WebGL context. A host can use play() for a browser loop or
// advance(dt) from its own simulation. Input and all presentation are optional.
export class SpaceEngine {
  readonly nav: Navigation;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(52, 1, 0.012, 4000);
  private ray = new Raycaster();
  private renderer: WebGLRenderer;
  private sky: ReturnType<typeof createSky>;
  private planets = new Map<Group, ReturnType<typeof createPlanet>>();
  private byId = new Map<string, ReturnType<typeof createPlanet>>();
  private highlighted: Target = null;
  private detailScale = 1;
  private belts = new Map<Group, Mesh>();
  private spheres = new SpherePool();
  private grain = noiseTexture();
  private sun: Vector3;
  private frame: Frame = {
    markers: new Map(),
    landmarks: new Map(),
    progress: 1,
    remainingKm: 0,
    altitudeKm: 0,
  };
  private readonly scale = new RenderScale();
  private density = 1;
  private width = 0;
  private height = 0;
  private time = 0;
  private playing = false;
  private raf = 0;
  private previous = 0;
  private expansion: { progress: number; options: ExpansionOptions } | null =
    null;
  private dirty = true;
  private disposed = false;
  private lifetime = new AbortController();
  private lastTrip: Navigation["trip"] = null;
  private change: Target | undefined;
  private constructor(
    readonly canvas: HTMLCanvasElement,
    readonly system: System,
    private maps: Map<string, Texture>,
    private events: Events,
    travel: Partial<TravelSettings>,
    readonly profile: Profile,
  ) {
    this.nav = new Navigation(
      system,
      canvas.clientWidth / Math.max(1, canvas.clientHeight),
      travel,
    );
    this.sun = new Vector3(...system.sunlight).normalize();
    this.renderer = new WebGLRenderer({
      canvas,
      ...contextOptions(profile),
    });
    this.renderer.toneMapping = NoToneMapping;
    const extent = Math.max(
      1,
      ...system.bodies.map(
        (b) =>
          new Vector3(...b.center).distanceTo(new Vector3(...system.home)) +
          12 * b.radius,
      ),
    );
    this.camera.far = extent * 4;
    this.camera.near = Math.min(
      0.012,
      ...system.bodies.map((b) => b.radius * 0.005),
    );
    this.renderer.debug.onShaderError = (gl, program, vs, fs) => {
      throw Error(
        [
          gl.getProgramInfoLog(program),
          gl.getShaderInfoLog(vs),
          gl.getShaderInfoLog(fs),
        ]
          .filter(Boolean)
          .join("\n") || "Shader compilation failed",
      );
    };
    this.sky = createSky(
      maps.get(system.sky)!,
      this.sun,
      graphicsProfiles[profile].stars,
    );
    this.scene.add(this.sky.root);
    try {
      for (const b of system.bodies) {
        const planet = createPlanet(
          b,
          maps,
          this.sun,
          system.bodies,
          this.spheres,
          this.grain,
          profile,
        );
        const root = planet.root;
        root.name = b.id;
        root.position.set(...b.center);
        root.scale.setScalar(b.radius);
        this.planets.set(root, planet);
        this.byId.set(b.id, planet);
        if (planet.belt) this.belts.set(root, planet.belt);
        this.scene.add(root);
        this.frame.markers.set(b.id, { x: 0, y: 0, visible: false, km: 0 });
      }
      this.resize(
        canvas.clientWidth,
        canvas.clientHeight,
        window.devicePixelRatio,
      );
      canvas.addEventListener("webglcontextlost", this.lost);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }
  static async open(
    canvas: HTMLCanvasElement,
    system: System,
    signal: AbortSignal,
    events: Events = {},
    options: EngineOptions = {},
  ) {
    validateSystem(system);
    signal.throwIfAborted();
    let profile = browserProfile(options.quality);
    const gl = canvas.getContext("webgl2", contextOptions(profile));
    if (!gl) throw Error("WebGL 2 unavailable");
    if (softwareRenderer(gl)) {
      if (options.softwareRendering === "reject")
        throw new SoftwareRendererError();
      if (!options.quality || options.quality === "auto") profile = "low";
    }
    const maps = await loadTextures(
      system,
      signal,
      (n, total) => events.progress?.(n, total),
      profile,
      options.assetBase,
    );
    try {
      signal.throwIfAborted();
      return new SpaceEngine(
        canvas,
        system,
        maps,
        events,
        options.travel ?? {},
        profile,
      );
    } catch (error) {
      for (const map of maps.values()) map.dispose();
      throw error;
    }
  }
  private lost = (e: Event) => {
    e.preventDefault();
    this.pause();
    const error = Error("Graphics context lost");
    this.lifetime.abort(error);
    this.events.failed?.(error);
  };
  /** Call after snap/resize and before play. Keep the canvas covered when
   * warming the expansion, which draws otherwise off-camera worlds once. */
  async prepare(
    signal: AbortSignal,
    warmExpansion = false,
    samplePerformance = false,
  ) {
    const active = AbortSignal.any([signal, this.lifetime.signal]);
    return withVisibleTimeout(
      active,
      renderSettings.prepareTimeoutMs,
      (pending) =>
        this.prepareFrames(pending, warmExpansion, samplePerformance),
    );
  }
  private async prepareFrames(
    pending: AbortSignal,
    warmExpansion: boolean,
    samplePerformance: boolean,
  ) {
    pending.throwIfAborted();
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    this.syncCamera();
    // Some drivers do substantial synchronous work even with compileAsync.
    // Give the browser a chance to paint and handle input between worlds.
    for (const object of this.scene.children) {
      await nextPaint(pending);
      await interruptible(
        this.renderer.compileAsync(object, this.camera, this.scene),
        pending,
      );
    }
    // Yield between large mip chains so the seed and Skip stay responsive.
    for (const texture of [...this.maps.values(), this.grain]) {
      await nextPaint(pending);
      this.renderer.initTexture(texture);
    }
    if (warmExpansion) {
      this.setExpansion(0.14);
      try {
        this.advance(0);
        await completedFrame(gl, pending);
      } finally {
        this.setExpansion(1);
      }
    }
    const draw = async () => {
      const start = performance.now();
      this.invalidate();
      this.renderFrame(0);
      await completedFrame(gl, pending);
      return (performance.now() - start) / 1000;
    };
    // Exclude the first draw, which may still pay one-time driver costs.
    const start = performance.now();
    await draw();
    let median: number | undefined;
    if (samplePerformance) {
      median = this.scale.startFromFrames([
        await draw(),
        await draw(),
        await draw(),
      ]);
      this.detailScale = this.scale.value;
      const ratio = this.density * this.scale.value;
      if (ratio !== this.renderer.getPixelRatio()) {
        this.renderer.setPixelRatio(ratio);
        // Changing the buffer clears it. Confirm the replacement before release.
        await draw();
      }
    }
    // A resize or deep link can arrive while any previous draw is pending.
    await nextPaint(pending);
    while (this.dirty) {
      await draw();
      await nextPaint(pending);
    }
    return median === undefined ? performance.now() - start : median * 1000;
  }
  resize(width: number, height: number, dpr = 1) {
    if (!width || !height) return;
    const density = Math.min(
      dpr,
      graphicsProfiles[this.profile].dpr,
      Math.sqrt(graphicsProfiles[this.profile].pixels / (width * height)),
    );
    // ResizeObserver also fires on attachment. Reallocating an unchanged
    // buffer clears the prepared frame and wastes a second draw.
    if (
      width === this.width &&
      height === this.height &&
      density === this.density
    )
      return;
    this.width = width;
    this.height = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.nav.resize(this.camera.aspect);
    this.density = density;
    this.renderer.setPixelRatio(this.density * this.scale.value);
    this.renderer.setSize(width, height, false);
    this.invalidate();
  }
  invalidate() {
    this.dirty = true;
    if (this.playing && !this.raf && !this.disposed)
      this.raf = requestAnimationFrame(this.loop);
  }
  travel(target: Target, low = false) {
    if (!this.nav.travel(target, low)) return false;
    return this.started(target);
  }
  inspect(id: string, direction: Vector3) {
    if (!this.nav.inspect(id, direction)) return false;
    return this.started(id);
  }
  visitLandmark(id: string, site: string) {
    const planet = this.byId.get(id);
    const hit = planet?.landmark(site);
    if (!hit || !this.nav.inspect(id, hit.normal, site)) return false;
    return this.started(id);
  }
  private started(target: Target) {
    this.lastTrip = this.nav.trip;
    if (!this.lastTrip) this.change = target;
    this.invalidate();
    return true;
  }
  snap(target: Target) {
    this.nav.snap(target);
    this.lastTrip = null;
    this.change = undefined;
    this.invalidate();
  }
  cancel() {
    this.nav.cancel();
    this.lastTrip = null;
    this.change = undefined;
    this.invalidate();
  }
  skip() {
    this.nav.skip();
    this.invalidate();
  }
  setReduced(value: boolean, preserveScale = false) {
    if (this.nav.reduced !== value) this.previous = 0;
    this.nav.setReduced(value);
    if (value && !preserveScale) this.fullResolution();
    this.invalidate();
  }
  private syncCamera() {
    const camera = this.camera,
      p = this.nav.pose;
    camera.position.copy(p.eye);
    camera.quaternion.copy(p.rotation);
    if (camera.fov !== p.fov) {
      camera.fov = p.fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }
  surfaceAt(clientX: number, clientY: number) {
    // A link, Skip or reduced-motion snap can update navigation before
    // the next paint. Never cast a new gesture from the preceding orbit.
    this.syncCamera();
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(
      new Vector2(
        (2 * (clientX - r.left)) / r.width - 1,
        1 - (2 * (clientY - r.top)) / r.height,
      ),
      this.camera,
    );
    return nearestSurface(this.ray.ray, this.planets.keys());
  }
  pick(clientX: number, clientY: number): Target {
    const surface = this.surfaceAt(clientX, clientY);
    let distance = surface?.distance ?? Infinity,
      id = surface?.id ?? null;
    // A ring is a travel target, but never a patch of ground to inspect.
    for (const [root, belt] of this.belts) {
      const hit = this.ray.intersectObject(belt, false)[0];
      if (hit && hit.distance < distance) {
        distance = hit.distance;
        id = root.name;
      }
    }
    return id;
  }
  /** Emphasize a single body and its rings. Pass null to restore the scene. */
  highlight(id: Target) {
    if (id === this.highlighted) return;
    this.highlighted = id;
    for (const [root, planet] of this.planets)
      planet.highlight(root.name === id);
    this.invalidate();
  }
  get renderStats() {
    return {
      profile: this.profile,
      scale: this.scale.value,
      triangles: this.renderer.info.render.triangles,
      calls: this.renderer.info.render.calls,
    };
  }
  private project() {
    const eye = this.camera.position;
    projectMarkers(
      this.camera,
      [...this.planets.keys()],
      this.frame.markers,
      this.width,
      this.height,
    );
    this.frame.landmarks.clear();
    const body = this.nav.body;
    if (!this.nav.trip && body?.landmarks?.length) {
      const planet = this.byId.get(body.id)!;
      const root = planet.root;
      const sites = new Map(
        body.landmarks.map((s) => [s.id, planet.landmark(s.id)!]),
      );
      projectLandmarks(
        this.camera,
        root,
        sites,
        this.frame.landmarks,
        this.width,
        this.height,
      );
    }
    const target = this.nav.trip?.target;
    this.frame.progress = this.nav.progress;
    this.frame.remainingKm = target
      ? this.frame.markers.get(target)!.km
      : this.nav.trip
        ? eye.distanceTo(new Vector3(...this.system.home)) * 1000
        : 0;
    this.frame.altitudeKm = this.nav.active
      ? this.frame.markers.get(this.nav.active)!.km
      : 0;
  }
  // Render-time presentation only. A value of 1 restores ordinary rendering.
  setExpansion(progress: number, options: ExpansionOptions = {}) {
    this.expansion =
      Number.isFinite(progress) && progress < 1
        ? { progress: Math.max(0, progress), options }
        : null;
    this.invalidate();
  }
  advance(dt: number) {
    if (this.disposed) return;
    if (!this.playing && this.scale.value < 1) this.fullResolution();
    this.renderFrame(dt);
  }
  private renderFrame(dt: number) {
    // Ease geometry, shadow and weather budgets through buffer changes.
    // Reallocating the drawing buffer every frame would stall mobile GPUs.
    this.detailScale +=
      (this.scale.value - this.detailScale) *
      (1 - Math.exp(-qualitySettings.detailResponse * dt));
    // Reach the exact endpoint so zero-weight shadow passes and higher
    // grids can actually be released on a sustained low budget.
    if (Math.abs(this.scale.value - this.detailScale) < 0.0005)
      this.detailScale = this.scale.value;
    const changed = this.nav.tick(dt);
    if (this.nav.reduced && !changed && !this.dirty) return;
    if (!this.nav.reduced) this.time += dt;
    this.dirty = false;
    this.syncCamera();
    const camera = this.camera,
      p = this.nav.pose;
    const visible = sunlightAt(
      p.eye,
      this.sun,
      this.system.bodies,
      solarRadius,
    );
    const exposure = skyExposure(camera, this.sun, visible, this.system.bodies);
    const render = (sky = 1, stars = 1, light = 1) => {
      this.sky.update(
        camera,
        exposure,
        visible,
        sky,
        stars,
        light,
        this.expansion?.options.starTrails,
      );
      const focalPixels =
        (this.height *
          this.density *
          this.detailScale *
          camera.projectionMatrix.elements[5]) /
        2;
      camera.updateMatrixWorld();
      for (const planet of this.planets.values()) {
        const distance =
          camera.position.distanceTo(planet.root.position) /
          planet.root.scale.x;
        // Hold the picked longitude through arrival and cancellation. Wind
        // keeps moving. Rotation resumes from this phase without a jump.
        const held =
          (this.nav.inspecting && this.nav.active === planet.root.name) ||
          (this.nav.trip?.inspecting &&
            this.nav.trip.target === planet.root.name);
        planet.update(
          this.time,
          this.nav.reduced || held ? 0 : dt,
          distance,
          focalPixels / distance,
          Math.min(this.detailScale, graphicsProfiles[this.profile].detail),
          this.renderer,
          camera,
          focalPixels,
        );
      }
      this.renderer.render(this.scene, camera);
    };
    if (this.expansion) {
      drawExpansion(
        camera,
        this.planets.keys(),
        this.expansion.progress,
        this.expansion.options,
        render,
      );
      return;
    }
    render();
    if (this.events.frame) {
      this.project();
      this.events.frame(this.frame);
    }
    this.events.rendered?.();
    if (this.lastTrip && !this.nav.trip) {
      this.lastTrip = null;
      this.change = this.nav.active;
    }
    if (this.change !== undefined) {
      const target = this.change;
      this.change = undefined;
      this.events.arrived?.(target);
    }
  }
  private fullResolution() {
    this.scale.reset();
    this.detailScale = 1;
    if (this.renderer.getPixelRatio() !== this.density) {
      this.renderer.setPixelRatio(this.density);
      this.dirty = true;
    }
  }
  private loop = (now: number) => {
    this.raf = 0;
    if (this.disposed) return;
    try {
      const dt = this.previous ? Math.max(0, (now - this.previous) / 1000) : 0;
      this.previous = this.nav.reduced && !this.expansion ? 0 : now;
      if (!this.nav.reduced || this.expansion) {
        const ratio = this.density * this.scale.sample(dt, !!this.expansion);
        if (ratio !== this.renderer.getPixelRatio())
          this.renderer.setPixelRatio(ratio);
      }
      this.advance(dt);
      if (!this.nav.reduced && this.playing && !this.raf)
        this.raf = requestAnimationFrame(this.loop);
    } catch (error) {
      this.events.failed?.(error);
    }
  };
  play() {
    this.playing = true;
    this.invalidate();
  }
  pause() {
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.previous = 0;
  }
  dispose(releaseContext = false) {
    if (this.disposed) return;
    this.disposed = true;
    this.lifetime.abort();
    this.pause();
    this.canvas.removeEventListener("webglcontextlost", this.lost);
    for (const planet of this.planets.values()) planet.dispose();
    this.byId.clear();
    this.spheres.dispose();
    this.grain.dispose();
    this.sky.dispose();
    for (const map of this.maps.values()) map.dispose();
    this.scene.clear();
    this.planets.clear();
    this.maps.clear();
    this.belts.clear();
    this.events = {};
    this.renderer.dispose();
    if (releaseContext) this.renderer.forceContextLoss();
  }
}
