// Edit the example universe here. One unit is 1,000 km.
// For a new body, copy a definition or see examples/frost.ts.
import type { System } from "./system.js";

export const system: System = {
  name: "Solar Reach",
  sunlight: [-0.58, 0.043, -1],
  home: [0, 0, 0],
  facing: [0, 0, -1],
  sky: "/art/nebula.webp",
  bodies: [
    {
      id: "aster",
      name: "Aster",
      features: { clouds: { coverage: 0.55, density: 1, height: 0.004 } },
      surface: "ocean",
      center: [-2.79, -6.32, -2.53],
      radius: 6.371,
      approach: [-0.94, 0.32, 0.08],
    },
    {
      id: "halo",
      name: "Halo",
      features: { rings: { debris: true } },
      surface: "ringed",
      center: [114, 33, -310],
      radius: 51,
      approach: [-0.96, 0.26, 0.16],
    },
    {
      id: "ember",
      name: "Ember",
      features: { relief: 1.25 },
      surface: "ember",
      center: [-8.6, 10.7, -65],
      radius: 3.39,
      approach: [-0.94, 0.29, 0.06],
    },
    {
      id: "lyra",
      name: "Lyra",
      surface: "ice",
      center: [-183, 42, 92],
      radius: 11.6,
      approach: [-0.89, -0.36, 0.11],
    },
  ],
};
