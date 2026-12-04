// Flight durations are in seconds. Change these defaults for the whole engine,
// or pass either value to a Navigation instance for one host.
export const travelSettings = {
  transferSeconds: 3, // Home and changes of body, including moons
  localSeconds: 1.5, // Changing views around the current body
};
export type TravelSettings = typeof travelSettings;

export function resolveTravelSettings(
  overrides: Partial<TravelSettings>,
): TravelSettings {
  const transferSeconds =
    overrides.transferSeconds ?? travelSettings.transferSeconds;
  const localSeconds = overrides.localSeconds ?? travelSettings.localSeconds;
  for (const seconds of [transferSeconds, localSeconds])
    if (!Number.isFinite(seconds) || seconds <= 0)
      throw Error("Travel durations must be positive numbers of seconds");
  return { transferSeconds, localSeconds };
}

// Lens angles are in degrees. Both axes are limited because a moderate
// vertical field alone can still stretch a planet on an ultrawide display.
export const cameraSettings = {
  maxVerticalFov: 76,
  maxHorizontalFov: 90,
  minFov: 12,
  homeFov: 52,
  portraitBank: 67,
  portraitPitch: 3,
  portraitRingBank: 34,
  orbitFov: 48,
  orbitCoverage: 0.8, // Fraction of the shorter screen axis filled by the globe
  ringedCoverage: 0.54,
  ringWidth: 0.94,
  lowFov: 55,
  portraitLowFov: 66,
  inspectFov: 46,
  ringedInspectFov: 24, // Longer lens keeps the camera outside the rings
  // Distances are center-to-eye multiples of body radius. Navigation
  // rejects close views that would enter a globe or its ring envelope.
  lowOrbitRadii: 1.067,
  // Reference distance for the default belt. Wider or narrower belts
  // shift the track by the difference in their outer radii.
  ringPassRadii: 1.858,
  maxOrbitRadii: 10,
  // Continuous zoom. Distances are in body radii above the safe near limit.
  lowEnter: 0.27,
  lowExit: 0.32,
  tiltStart: 0.52,
  horizonFraction: 0.81, // Fraction of the angle from nadir to the horizon.
  zoomOriginRadii: 0.9, // Slow the dolly near the ground.

  inputResponse: 14, // Exponential damping rate per second
  reframeSeconds: 0.28,
  driftWarmupSeconds: 0.65,
  orbitRadiansPerSecond: 0.012,
  lowRadiansPerSecond: 0.006,
  ringRadiansPerSecond: 0.016,
};
