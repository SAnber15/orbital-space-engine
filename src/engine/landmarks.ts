import { MathUtils, Vector3, type Quaternion, type Texture } from "three";
import type { Body, Landmark } from "./system.js";
import { resolvePlanet } from "./features.js";

const pole = new Vector3(0, 1, 0);
// Inverse of longitudeLatitude and rotatePole in materials/sampling.ts.
// Use the exact phase held by the renderer during inspection and travel.
export function landmarkNormal(site: Landmark, axis: Quaternion, spin: number) {
  const lat = MathUtils.degToRad(site.latitude),
    lon = MathUtils.degToRad(site.longitude);
  return new Vector3(
    -Math.cos(lat) * Math.cos(lon),
    Math.sin(lat),
    Math.cos(lat) * Math.sin(lon),
  )
    .applyAxisAngle(pole, -spin)
    .applyQuaternion(axis);
}

// Match the displacement map used in the vertex shader. Sampling once at
// load keeps a pin on the ground in angled views without GPU readbacks.
export function landmarkRadii(body: Body, detail: Texture) {
  const result = new Map<string, number>();
  if (!body.landmarks?.length) return result;
  const { relief } = resolvePlanet(body);
  const image = detail.image as HTMLImageElement;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, image.width >> 1);
  canvas.height = Math.max(1, image.height >> 1);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (ctx && relief) ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  for (const site of body.landmarks) {
    const u = (site.longitude / 360 + 1) % 1,
      v = 0.5 - site.latitude / 180;
    const pixel =
      relief && ctx
        ? ctx.getImageData(
            Math.floor(u * canvas.width),
            Math.min(canvas.height - 1, Math.floor(v * canvas.height)),
            1,
            1,
          ).data
        : null;
    const h = pixel ? pixel[2] / 255 - 0.48 : 0;
    const offset =
      body.surface === "ocean"
        ? (0.003 * Math.max(0, h) * (pixel?.[0] ?? 0)) / 255
        : (body.surface === "ice" ? 0.005 : 0.016) * h;
    result.set(site.id, body.radius * (1 + relief * offset));
  }
  return result;
}
