// Public entry for local hosts. No UI framework, routing or global state.
export {
  SpaceEngine,
  type Frame,
  type Marker,
  type EngineOptions,
} from "./engine.js";
export type { Obstruction, LimbPoint } from "./markers.js";
export { bindInput } from "./input.js";
export { Navigation, type Mode, type Target } from "./navigation.js";
export { planFlight, type Pose, type Obstacle } from "./flight.js";
export {
  system,
  validateSystem,
  clearance,
  type Body,
  type Landmark,
  type Surface,
  type System,
  type Triple,
} from "./system.js";
export { hasRings, resolvePlanet, type PlanetFeatures } from "./features.js";
export { mapsFor } from "./textures.js";
export type { ExpansionOptions } from "./expansion.js";
export {
  renderSettings,
  openingDefaults,
  qualitySettings,
  inputSettings,
  cameraSettings,
  travelSettings,
  type TravelSettings,
} from "./settings.js";
export { ringDefaults, type RingSettings } from "./ringSettings.js";
export {
  SoftwareRendererError,
  graphicsProfiles,
  type Profile,
  type Quality,
} from "./quality.js";
export { createOrbitalEngine, type MountOptions } from "./mount.js";
export type {
  OrbitalEngine,
  OrbitalEvents,
  OrbitState,
  Destination,
} from "./controller.js";
