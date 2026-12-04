import { ringDefaults, validRings, type RingSettings } from "./ringSettings.js";
import type { Body, Surface, Triple } from "./system.js";

type Layer<T> = boolean | Partial<T>;
type Atmosphere = { depth: Triple; aerosol: number; height: number };
type Clouds = {
  map: string;
  coverage: number;
  density: number;
  height: number;
};

// All lengths here are fractions of the body's radius. Angles are radians,
// angular speeds radians per second. Optional layers inherit their preset.
export type PlanetFeatures = {
  atmosphere?: Layer<Atmosphere>;
  clouds?: Layer<Clouds>;
  rings?: Layer<RingSettings>;
  relief?: number;
  // Optional repeating slope/height field for close approaches.
  microRelief?: string;
  tint?: Triple;
  saturation?: number;
  tilt?: number;
  inclination?: number;
  spin?: number;
  longitude?: number;
};

const profiles: Record<
  Surface,
  { air: Atmosphere; tilt: number; spin: number }
> = {
  ocean: {
    air: { depth: [0.042, 0.095, 0.22], aerosol: 0.011, height: 0.0026 },
    tilt: -0.21,
    spin: 0.0018,
  },
  ringed: {
    air: { depth: [0.023, 0.014, 0.008], aerosol: 0.006, height: 0.0027 },
    tilt: 0.41,
    spin: 0.0026,
  },
  ember: {
    air: { depth: [0.028, 0.011, 0.008], aerosol: 0.003, height: 0.0022 },
    tilt: -0.16,
    spin: 0.0015,
  },
  ice: {
    air: { depth: [0.004, 0.014, 0.018], aerosol: 0.002, height: 0.0021 },
    tilt: 0.24,
    spin: 0.0008,
  },
};

export function hasRings(b: Body) {
  return b.features?.rings === undefined
    ? b.surface === "ringed"
    : b.features.rings !== false;
}
function layer<T extends object>(
  choice: Layer<T> | undefined,
  on: boolean,
  defaults: T,
): T | null {
  if (choice === undefined ? !on : choice === false) return null;
  return { ...defaults, ...(typeof choice === "object" ? choice : {}) };
}
export function resolvePlanet(b: Body) {
  const p = profiles[b.surface],
    f = b.features ?? {},
    gas = b.surface === "ringed",
    ocean = b.surface === "ocean";
  const terrain = b.maps?.terrain ?? "/art/" + b.surface + ".webp";
  const detail = gas
    ? terrain
    : (b.maps?.detail ?? "/art/" + b.surface + "-detail.webp");
  const atmosphere = layer<Atmosphere>(f.atmosphere, true, p.air);
  const clouds = layer<Clouds>(f.clouds, ocean && !!atmosphere, {
    map: ocean ? detail : "/art/ocean-detail.webp",
    coverage: 0.55,
    density: 1,
    height: 0.004,
  });
  const rings = layer<RingSettings>(f.rings, gas, {
    ...ringDefaults,
    map: gas && b.maps ? b.maps.detail : ringDefaults.map,
  });
  return {
    terrain,
    detail,
    atmosphere,
    clouds,
    rings,
    microRelief: f.microRelief,
    relief: f.relief ?? (gas ? 0 : 1),
    saturation: f.saturation ?? 1,
    tint: f.tint ?? ([1, 1, 1] as Triple),
    tilt: f.tilt ?? p.tilt,
    inclination: f.inclination ?? (gas ? 0.46 : 0.2),
    spin: f.spin ?? p.spin,
    longitude: f.longitude ?? (ocean ? 4.17 : 0),
  };
}

export function validateFeatures(b: Body) {
  const f = b.features ?? {};
  const fail = (name: string): never => {
    throw Error("Invalid " + name + " for " + b.id);
  };
  const check = (value: object, keys: string[], name: string) => {
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      Object.keys(value).some((k) => !keys.includes(k))
    )
      fail(name);
  };
  check(
    f,
    [
      "atmosphere",
      "clouds",
      "rings",
      "relief",
      "microRelief",
      "tint",
      "saturation",
      "tilt",
      "inclination",
      "spin",
      "longitude",
    ],
    "planet features",
  );
  for (const [key, keys] of [
    ["atmosphere", ["depth", "aerosol", "height"]],
    ["clouds", ["map", "coverage", "density", "height"]],
    ["rings", Object.keys(ringDefaults)],
  ] as const) {
    const v = f[key];
    if (v !== undefined && typeof v !== "boolean") check(v, [...keys], key);
  }
  const x = resolvePlanet(b),
    a = x.atmosphere,
    c = x.clouds,
    r = x.rings;
  const range = (v: number, lo: number, hi: number) =>
    Number.isFinite(v) && v >= lo && v <= hi;
  const rgb = (v: Triple) =>
    Array.isArray(v) && v.length === 3 && v.every((n) => range(n, 0, 4));
  const url = (v: string) => typeof v === "string" && !!v.trim();
  if (
    (x.microRelief !== undefined &&
      (!url(x.microRelief) || b.surface === "ringed")) ||
    !rgb(x.tint) ||
    !range(x.saturation, 0, 1) ||
    !range(x.relief, 0, 2) ||
    ![x.tilt, x.inclination, x.spin, x.longitude].every(Number.isFinite)
  )
    fail("material or rotation");
  if (b.surface === "ringed" && x.relief !== 0)
    fail("solid relief on a gas surface");
  if (
    a &&
    (!rgb(a.depth) ||
      !range(a.aerosol, 0, 1) ||
      !range(a.height, 0.0003, 0.008))
  )
    fail("atmosphere");
  if (
    c &&
    (!a ||
      !url(c.map) ||
      !range(c.coverage, 0, 1) ||
      !range(c.density, 0.1, 3) ||
      !range(c.height, 0.001, 0.015))
  )
    fail("clouds (require atmosphere)");
  if (r && !validRings(r)) fail("rings");
}
