// Distances use the host planet's radius. Thickness is the full depth of
// the dense layer. A much fainter dust skirt extends above and below it.
export interface RingSettings {
  map: string;
  debris: boolean;
  innerRadius: number;
  outerRadius: number;
  thickness: number;
  density: number;
  composition: "ice" | "rock" | "mixed";
  particleScale: number;
  bandVariation: number;
  dustDensity: number;
  /** Radians per simulation second at the outer edge. */
  rotationSpeed: number;
}

export const ringDefaults: RingSettings = {
  map: "/art/rings.webp",
  debris: true,
  innerRadius: 1.17,
  outerRadius: 1.79,
  thickness: 0.0036,
  density: 1,
  composition: "ice",
  particleScale: 1,
  bandVariation: 1,
  dustDensity: 0.22,
  rotationSpeed: 0.002,
};

export function validRings(r: RingSettings) {
  const within = (x: number, a: number, b: number) =>
    Number.isFinite(x) && x >= a && x <= b;
  return (
    typeof r.map === "string" &&
    !!r.map.trim() &&
    typeof r.debris === "boolean" &&
    within(r.innerRadius, 1.07, 3.95) &&
    within(r.outerRadius, r.innerRadius + 0.05, 4) &&
    within(r.thickness, 0.0001, 0.05) &&
    within(r.density, 0.01, 4) &&
    ["ice", "rock", "mixed"].includes(r.composition) &&
    within(r.particleScale, 0.1, 2) &&
    within(r.bandVariation, 0, 2) &&
    within(r.dustDensity, 0, 2) &&
    within(r.rotationSpeed, -0.1, 0.1)
  );
}

// The flight planner protects the dense layer. A diffuse outer stream
// straddles the viewing track. Individual motes have no collision bodies.
export const ringClearance = (r: RingSettings) =>
  Math.hypot(r.outerRadius, r.thickness * 1.5) + 0.023;
export const iceFraction = (r: RingSettings) =>
  r.composition === "ice" ? 0.92 : r.composition === "mixed" ? 0.48 : 0.05;
