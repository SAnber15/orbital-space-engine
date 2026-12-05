import { renderSettings } from "./settings.js";

// Static budgets are chosen before requesting a context or any maps. Dynamic
// resolution can still step down inside each budget without replacing assets.
export const graphicsProfiles = {
  high: {
    pixels: renderSettings.maxPixels,
    dpr: renderSettings.maxPixelRatio,
    detail: 1,
    anisotropy: 4,
    fragments: 1,
    rockDetail: 3,
    stars: 72000,
  },
  medium: {
    pixels: 1_600_000,
    dpr: 1.5,
    detail: 0.69,
    anisotropy: 2,
    fragments: 0.6,
    rockDetail: 2,
    stars: 54000,
  },
  low: {
    pixels: 850_000,
    dpr: 1,
    detail: 0.5,
    anisotropy: 1,
    fragments: 0.32,
    rockDetail: 1,
    stars: 36000,
  },
};
export type Profile = keyof typeof graphicsProfiles;
export type Quality = "auto" | Profile;
export const qualityFrom = (value: unknown): Quality =>
  value === "low" || value === "medium" || value === "high" ? value : "auto";

export function chooseProfile(
  request: Quality,
  hints: {
    cores?: number;
    memory?: number;
    coarse?: boolean;
    saveData?: boolean;
  },
): Profile {
  if (request !== "auto") return request;
  if (
    hints.saveData ||
    (hints.memory ?? Infinity) <= 4 ||
    (hints.cores ?? Infinity) <= 4
  )
    return "low";
  return hints.coarse || (hints.cores ?? Infinity) <= 6 ? "medium" : "high";
}

export function browserProfile(request: Quality = "auto") {
  const device = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  return chooseProfile(qualityFrom(request), {
    cores: device.hardwareConcurrency,
    memory: device.deviceMemory,
    coarse: matchMedia("(pointer: coarse)").matches,
    saveData: device.connection?.saveData,
  });
}

// Some browsers expose a CPU rasterizer as WebGL 2 and still accept
// failIfMajorPerformanceCaveat. Match only known software paths. The renderer
// string is never stored or sent anywhere. Missing hints leave normal auto on.
export function softwareRenderer(gl: WebGL2RenderingContext) {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  return (
    !!info &&
    /swiftshader|llvmpipe|softpipe|lavapipe|software rasterizer|microsoft basic render driver/i.test(
      gl.getParameter(info.UNMASKED_RENDERER_WEBGL),
    )
  );
}

export class SoftwareRendererError extends Error {
  constructor() {
    super(
      "Software rendering detected. Offer a lightweight view or opt into 3D.",
    );
    this.name = "SoftwareRendererError";
  }
}
