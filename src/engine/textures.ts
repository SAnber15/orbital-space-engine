import { RepeatWrapping, Texture } from "three";
import type { Body, System } from "./system";

export const mapsFor = ({ surface, maps }: Body) =>
  maps
    ? [maps.terrain, maps.detail]
    : [
        `/art/${surface}.webp`,
        surface === "ringed"
          ? "/art/rings.webp"
          : `/art/${surface}-detail.webp`,
      ];
export async function loadTextures(
  system: System,
  signal: AbortSignal,
  onProgress: (n: number, total: number) => void,
) {
  const paths = [...new Set([system.sky, ...system.bodies.flatMap(mapsFor)])];
  const textures = new Map<string, Texture>();
  const abort = new AbortController();
  const combined = AbortSignal.any([signal, abort.signal]);
  const timer = setTimeout(() => abort.abort(), 18000);
  try {
    await Promise.all(
      paths.map(async (path) => {
        const r = await fetch(path, { signal: combined });
        if (!r.ok) throw Error("Missing map " + path);
        const url = URL.createObjectURL(await r.blob());
        try {
          const img = new Image();
          img.src = url;
          await img.decode();
          combined.throwIfAborted();
          const map = new Texture(img);
          if (
            !system.bodies.some(
              (b) => b.surface === "ringed" && mapsFor(b)[1] === path,
            )
          )
            map.wrapS = RepeatWrapping;
          map.anisotropy = 4;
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
