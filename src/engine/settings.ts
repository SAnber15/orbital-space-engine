// Shared defaults. Edit the example universe in catalog.ts and the
// per-surface presets in features.ts. This module must stay UI-free.
export const renderSettings = {
  maxPixelRatio: 1.8,
  maxPixels: 3_600_000,
  mapTimeoutMs: 18_000,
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
