import { graphicsProfiles, type Profile } from "./quality.js";
import { renderSettings } from "./settings.js";
import { RepeatWrapping, Texture } from "three";
import type { Body, System } from "./system.js";

import { resolvePlanet } from "./features.js";
export function mapsFor(body: Body) {
  const { terrain, detail, clouds, rings, microRelief, relief } =
    resolvePlanet(body);
  return [
    ...new Set([
      terrain,
      detail,
      ...(microRelief && relief ? [microRelief] : []),
      ...(clouds ? [clouds.map] : []),
      ...(rings ? [rings.map] : []),
    ]),
  ];
}
export async function loadTextures(
  system: System,
  signal: AbortSignal,
  onProgress: (n: number, total: number) => void,
  profile: Profile = "high",
  assetBase = "/art/",
) {
  const paths = [...new Set([system.sky, ...system.bodies.flatMap(mapsFor)])];
  const tiles = new Set(system.bodies.map((b) => resolvePlanet(b).microRelief));
  const strips = new Set(system.bodies.map((b) => resolvePlanet(b).rings?.map));
  const textures = new Map<string, Texture>();
  const abort = new AbortController();
  const combined = AbortSignal.any([signal, abort.signal]);
  const timer = setTimeout(() => abort.abort(), renderSettings.mapTimeoutMs);
  try {
    await Promise.all(
      paths.map(async (path) => {
        const source =
          profile === "high" ? path : (system.compactMaps?.[path] ?? path);
        const location = source.startsWith("/art/")
          ? assetBase.replace(/\/?$/, "/") + source.slice(5)
          : source;
        const r = await fetch(location, { signal: combined });
        if (!r.ok) throw Error("Missing map " + location);
        const url = URL.createObjectURL(await r.blob());
        try {
          const img = new Image();
          img.src = url;
          await img.decode();
          combined.throwIfAborted();
          const map = new Texture(img);
          if (!strips.has(path)) map.wrapS = RepeatWrapping;
          if (tiles.has(path)) map.wrapT = RepeatWrapping;
          map.anisotropy = graphicsProfiles[profile].anisotropy;
          map.needsUpdate = true;
          textures.set(path, map);
          onProgress(textures.size, paths.length);
        } finally {
          URL.revokeObjectURL(url);
        }
      }),
    );
    return textures;
  } catch (e) {
    abort.abort();
    for (const map of textures.values()) map.dispose();
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
