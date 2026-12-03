import {
  NoToneMapping,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Group,
  type Texture,
} from "three";
import { drawExpansion, type ExpansionOptions } from "./expansion.js";
import { Navigation, type Target } from "./navigation.js";
import { createSky } from "./sky.js";
import { createPlanet } from "./planets.js";
import { validateSystem, type System } from "./system.js";
import { skyExposure } from "./lighting.js";
import { loadTextures } from "./textures.js";
import { sunlightAt } from "./views.js";
import { RenderScale } from "./resolution.js";
import { solarRadius } from "./skyShaders.js";

export type Marker = { x: number; y: number; visible: boolean; km: number };
export type Frame = {
  markers: Map<string, Marker>;
  progress: number;
  remainingKm: number;
  altitudeKm: number;
};
type Events = {
  progress?: (loaded: number, total: number) => void;
  frame?: (state: Frame) => void;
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
  private sun: Vector3;
  private frame: Frame = {
    markers: new Map(),
    progress: 1,
    remainingKm: 0,
    altitudeKm: 0,
  };
  private readonly scale = new RenderScale();
  private density = 1;
  private width = 1;
  private height = 1;
  private time = 0;
  private playing = false;
  private raf = 0;
  private previous = 0;
  private expansion: { progress: number; options: ExpansionOptions } | null =
    null;
  private dirty = true;
  private disposed = false;
  private lastTrip: Navigation["trip"] = null;
  private change: Target | undefined;
  private constructor(
    readonly canvas: HTMLCanvasElement,
    readonly system: System,
    private maps: Map<string, Texture>,
    private events: Events,
  ) {
    this.nav = new Navigation(
      system,
      canvas.clientWidth / Math.max(1, canvas.clientHeight),
    );
    this.sun = new Vector3(...system.sunlight).normalize();
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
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
    this.sky = createSky(maps.get(system.sky)!, this.sun);
    this.scene.add(this.sky.root);
    try {
      for (const b of system.bodies) {
        const planet = createPlanet(b, maps, this.sun, system.bodies);
        const root = planet.root;
        root.name = b.id;
        root.position.set(...b.center);
        root.scale.setScalar(b.radius);
        this.planets.set(root, planet);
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
  ) {
    validateSystem(system);
    if (
      !canvas.getContext("webgl2", {
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      })
    )
      throw Error("WebGL 2 unavailable");
    const maps = await loadTextures(system, signal, (n, total) =>
      events.progress?.(n, total),
    );
    try {
      signal.throwIfAborted();
      return new SpaceEngine(canvas, system, maps, events);
    } catch (error) {
      for (const map of maps.values()) map.dispose();
      throw error;
    }
  }
  private lost = (e: Event) => {
    e.preventDefault();
    this.pause();
    this.events.failed?.(Error("Graphics context lost"));
  };
  resize(width: number, height: number, dpr = 1) {
    if (!width || !height) return;
    this.width = width;
    this.height = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.nav.resize(this.camera.aspect);
    this.density = Math.min(dpr, 1.8, Math.sqrt(3600000 / (width * height)));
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
  setReduced(value: boolean) {
    this.nav.setReduced(value);
    if (value) this.fullResolution();
    this.invalidate();
  }
  pick(clientX: number, clientY: number): Target {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(
      new Vector2(
        (2 * (clientX - r.left)) / r.width - 1,
        1 - (2 * (clientY - r.top)) / r.height,
      ),
      this.camera,
    );
    const hit = this.ray.intersectObjects([...this.planets.keys()], true)[0];
    if (!hit) return null;
    let node = hit.object;
    while (node.parent && node.parent !== this.scene) node = node.parent;
    return node.name;
  }
  private project() {
    const camera = this.camera,
      eye = camera.position;
    const temp = new Vector3(),
      local = new Vector3();
    for (const [root] of this.planets) {
      const marker = this.frame.markers.get(root.name)!;
      const radius = root.scale.x;
      marker.km = Math.max(0, eye.distanceTo(root.position) - radius) * 1000;
      marker.visible = false;
      local.copy(root.position).applyMatrix4(camera.matrixWorldInverse);
      if (local.z >= radius) continue;
      temp.copy(root.position).project(camera);
      let x = (temp.x + 1) * 0.5 * this.width,
        y = (1 - temp.y) * 0.5 * this.height;
      // For a nearby partial disk, put its label on the visible surface.
      const near = eye.distanceTo(root.position) < radius * 2.5;
      if (
        near ||
        x < 45 ||
        x > this.width - 45 ||
        y < 90 ||
        y > this.height - 126
      ) {
        x = Math.max(65, Math.min(this.width - 75, x));
        y = Math.max(105, Math.min(this.height * 0.72, y));
      }
      this.ray.setFromCamera(
        new Vector2((x / this.width) * 2 - 1, 1 - (y / this.height) * 2),
        camera,
      );
      let closest = Infinity,
        visible = "";
      for (const [other] of this.planets) {
        const offset = temp.copy(other.position).sub(eye);
        const z = offset.dot(this.ray.ray.direction);
        const d = other.scale.x ** 2 - (offset.lengthSq() - z * z);
        if (z > 0 && d >= 0 && z - Math.sqrt(d) < closest) {
          closest = z - Math.sqrt(d);
          visible = other.name;
        }
      }
      if (visible !== root.name) continue;
      // Place a label just above the limb whenever there is room.
      // The surface itself remains selectable independently of labels.
      const apparent =
        (radius * this.height * camera.projectionMatrix.elements[5]) /
        (2 * Math.max(0.001, -local.z));
      const above = y - apparent - 22;
      marker.x = x;
      marker.y = !near && above > 96 ? above : y;
      marker.visible = true;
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
    const wasExpanding = this.expansion !== null;
    this.expansion =
      Number.isFinite(progress) && progress < 1
        ? { progress: Math.max(0, progress), options }
        : null;
    if (wasExpanding && !this.expansion) this.fullResolution();
    this.invalidate();
  }
  advance(dt: number) {
    if (this.disposed) return;
    if (!this.playing && this.scale.value < 1) this.fullResolution();
    const changed = this.nav.tick(dt);
    if (this.nav.reduced && !changed && !this.dirty) return;
    if (!this.nav.reduced) this.time += dt;
    this.dirty = false;
    const camera = this.camera,
      p = this.nav.pose;
    camera.position.copy(p.eye);
    camera.quaternion.copy(p.rotation);
    if (camera.fov !== p.fov) {
      camera.fov = p.fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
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
      for (const planet of this.planets.values())
        planet.update(
          this.time,
          camera.position.distanceTo(planet.root.position) /
            planet.root.scale.x,
        );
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
    this.project();
    this.events.frame?.(this.frame);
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
    if (this.renderer.getPixelRatio() !== this.density) {
      this.renderer.setPixelRatio(this.density);
      this.dirty = true;
    }
  }
  private loop = (now: number) => {
    this.raf = 0;
    if (this.disposed) return;
    try {
      const dt = this.previous
        ? Math.min(0.15, Math.max(0, (now - this.previous) / 1000))
        : 0;
      this.previous = now;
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
    if (!this.playing) this.fullResolution();
    this.playing = true;
    this.invalidate();
  }
  pause() {
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.previous = 0;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.pause();
    this.canvas.removeEventListener("webglcontextlost", this.lost);
    for (const planet of this.planets.values()) planet.dispose();
    this.sky.dispose();
    for (const map of this.maps.values()) map.dispose();
    this.scene.clear();
    this.renderer.dispose();
  }
}
