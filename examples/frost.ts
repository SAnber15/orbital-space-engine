import type { Body } from "../src/engine/system";

// An optional world assembled entirely from shipped layers. Append this object
// to any system with room at the specified coordinates.
export const frost: Body = {
  id: "frost",
  name: "Frost",
  center: [90, 50, 130],
  radius: 8.2,
  approach: [-0.92, 0.35, -0.15],
  surface: "ice",
  features: {
    tint: [0.92, 0.72, 1.22],
    relief: 1.45,
    tilt: -0.57,
    inclination: 0.27,
    spin: 0.0011,
    atmosphere: { depth: [0.034, 0.015, 0.086], height: 0.003 },
    clouds: { coverage: 0.36, density: 0.77, height: 0.005 },
    rings: { debris: false },
  },
};
