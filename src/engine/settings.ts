// Shared defaults. Edit the example universe in catalog.ts and the
// per-surface presets in features.ts. This module must stay UI-free.
export const renderSettings = {
  maxPixelRatio: 1.8,
  maxPixels: 3_600_000,
  mapTimeoutMs: 30_000,
  prepareTimeoutMs: 30_000,
};

// Timing is in seconds. Speed multipliers change how early each layer
// settles within the same shot. All layers arrive at their exact final pose.
export const openingDefaults = {
  enabled: true,
  minimumDuration: 5,
  expansionDuration: 3,
  explosionIntensity: 1,
  starExpansionSpeed: 1.5,
  starTrails: true,
  planetExpansionSpeed: 1,
  cameraMovement: true,
  allowSkip: true,
  playOnEveryVisit: true,
};

// Public settings entry. Camera math and its tuning live together.
export {
  cameraSettings,
  travelSettings,
  type TravelSettings,
} from "./cameraSettings.js";

export const inputSettings = {
  doubleTapMs: 300,
  doubleTapPixels: 24,
  dragThresholdPixels: 5,
  orbitSensitivity: 2.8,
  lookSensitivity: 1.22,
};

// Screen radii are in drawing-buffer pixels. Detail fades with both
// projected size and measured frame time, independently of CSS controls.
export const qualitySettings = {
  smallRadius: 64,
  largeRadius: 210,
  // Each sphere doubles the previous grid. New vertices begin on the
  // coarser triangle before moving to their displaced surface positions.
  smallSegments: 40,
  mediumSegments: 160,
  largeSegments: 320,
  reliefSegments: 640,
  closeBudgetSegments: 160,
  detailResponse: 8,
  slowFrameSeconds: 0.046,
  fastFrameSeconds: 0.023,
  sampleFrames: 12,
  recoveryWindows: 15,
  minimumScale: 0.5,
  scaleStep: 0.25,
};
