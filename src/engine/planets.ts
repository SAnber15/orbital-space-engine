import { landmarkNormal, landmarkRadii } from "./landmarks.js";
import {
  BackSide,
  DataTexture,
  Vector2,
  Group,
  LinearFilter,
  type PerspectiveCamera,
  type WebGLRenderer,
  Mesh,
  RepeatWrapping,
  RGFormat,
  ShaderMaterial,
  MathUtils,
  type Texture,
  Vector3,
} from "three";
import { sphereLevel, type SpherePool } from "./geometry.js";
import { qualitySettings as quality } from "./settings.js";
import type { Profile } from "./quality.js";
import { ringField, shadowUniforms } from "./ringField.js";
import { vertex } from "./materials/air.js";
import { ringVolume } from "./ringVolume.js";
import { iceFraction } from "./ringSettings.js";
import { globe, limb } from "./materials/surface.js";
import type { Body } from "./system.js";
import { resolvePlanet } from "./features.js";
import { eclipseSources, reflectedTint, parentLight } from "./lighting.js";
import { solarRadius } from "./skyShaders.js";

// Adjacent Z slices are stored side by side in R and G. The offset must
// match noiseAt in the surface shader. This costs 128 KiB per engine.
export function noiseTexture() {
  let seed = 731;
  const data = new Uint8Array(256 * 256 * 2);
  for (let i = 0; i < data.length; i += 2) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      data[2 * (256 * y + x) + 1] =
        data[2 * (256 * ((y + 17) % 256) + ((x + 37) % 256))];
    }
  }
  const texture = new DataTexture(data, 256, 256, RGFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// The engine owns shared spheres and textures. Each body owns its materials and rings.
export function createPlanet(
  body: Body,
  maps: Map<string, Texture>,
  sun: Vector3,
  bodies: Body[],
  pool: SpherePool,
  grain: Texture,
  budget: Profile = "high",
) {
  const p = resolvePlanet(body),
    profile = p.atmosphere;
  const radii = landmarkRadii(body, maps.get(p.detail)!);
  let rotationTime = 0;
  const root = new Group(),
    axis = new Group();
  axis.rotation.set(p.inclination, 0, p.tilt, "ZXY");
  root.add(axis);
  const blockers = eclipseSources(
    body,
    bodies,
    sun,
    axis.quaternion.clone().invert(),
  );
  const defines: Record<string, number> = {
    [body.surface.toUpperCase()]: 1,
    BLOCKERS: blockers.length,
    SUN_RADIUS: solarRadius,
  };
  if (p.microRelief && p.relief) defines.MICRO_RELIEF = 1;
  if (p.clouds) defines.CLOUDS = 1;
  if (p.rings) defines.RINGS = 1;
  if (!profile) defines.AIRLESS = 1;
  const bounce = parentLight(
    body,
    bodies,
    sun,
    axis.quaternion.clone().invert(),
  );
  const uniforms = {
    ...shadowUniforms(),
    meshBlend: { value: 1 },
    clock: { value: 0 },
    rotationSpeed: { value: p.rings?.rotationSpeed ?? 0 },
    eyeLocal: { value: new Vector3() },
    focalLength: { value: 1 },
    parentDirection: { value: bounce.direction },
    parentColor: { value: bounce.color },
    planetTint: { value: reflectedTint(body) },
    band: { value: new Vector2(p.rings?.innerRadius, p.rings?.outerRadius) },
    thickness: { value: p.rings?.thickness },
    density: { value: p.rings?.density },
    variation: { value: p.rings?.bandVariation },
    dustDensity: { value: p.rings?.dustDensity },
    ice: { value: p.rings ? iceFraction(p.rings) : 0 },
    pixelRadius: { value: 1 },
    halfDepth: { value: 0.02 },
    sunDirection: { value: sun },
    blockers: { value: blockers },
    microMap: { value: p.microRelief ? maps.get(p.microRelief) : null },
    nearDetail: { value: 0 },
    terrainMap: { value: maps.get(p.terrain) },
    detailMap: { value: maps.get(p.detail) },
    ringMap: { value: p.rings ? maps.get(p.rings.map) : null },
    weatherMap: { value: p.clouds ? maps.get(p.clouds.map) : null },
    cloudDensity: { value: p.clouds?.density },
    cloudHeight: { value: p.clouds?.height },
    cloudCoverage: { value: p.clouds?.coverage },
    reliefScale: { value: p.relief },
    saturation: { value: p.saturation },
    tint: { value: new Vector3(...p.tint) },
    grains: { value: grain },
    rayleighDepth: { value: new Vector3(...(profile?.depth ?? [0, 0, 0])) },
    scaleHeight: { value: profile?.height ?? 0.002 },
    aerosolDepth: { value: profile?.aerosol ?? 0 },
    spin: { value: p.longitude },
    wind: { value: 0 },
    detailQuality: { value: 1 },
    highlight: { value: 0 },
  };
  const surface = new Mesh(
    pool.get(quality.smallSegments),
    new ShaderMaterial({
      uniforms,
      defines: p.relief ? { ...defines, DISPLACE: 1 } : defines,
      vertexShader: vertex,
      fragmentShader: globe,
    }),
  );
  axis.add(surface);
  const shellBlend = { value: 1 };
  let air: Mesh | undefined;
  if (profile) {
    air = new Mesh(
      pool.get(quality.smallSegments, 1.05),
      new ShaderMaterial({
        uniforms: { ...uniforms, meshBlend: shellBlend },
        vertexShader: vertex,
        defines,
        fragmentShader: limb,
        side: BackSide,
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
      }),
    );
    air.raycast = () => {};
    air.renderOrder = 1;
    axis.add(air);
  }
  const fragments = p.rings?.debris
    ? ringField(
        p.rings,
        uniforms,
        defines,
        sun.clone().applyQuaternion(axis.quaternion.clone().invert()),
        budget,
      )
    : null;
  if (fragments) axis.add(fragments.root);
  const belt = p.rings ? ringVolume(p.rings, uniforms, defines) : undefined;
  if (belt) axis.add(belt);
  return {
    root,
    belt,
    landmark(id: string) {
      const site = body.landmarks?.find((s) => s.id === id);
      return site
        ? {
            normal: landmarkNormal(site, axis.quaternion, uniforms.spin.value),
            radius: radii.get(id)!,
          }
        : undefined;
    },
    highlight(enabled: boolean) {
      uniforms.highlight.value = enabled ? 1 : 0;
    },
    update(
      seconds: number,
      spinDelta: number,
      distanceInRadii: number,
      radiusPixels: number,
      scale: number,
      renderer: WebGLRenderer,
      camera: PerspectiveCamera,
      focal: number,
    ) {
      const level = sphereLevel(radiusPixels, !!p.relief, scale);
      surface.geometry = pool.get(level.segments);
      uniforms.meshBlend.value = level.blend;
      if (air) {
        const shell = sphereLevel(radiusPixels, false, scale, true);
        air.geometry = pool.get(shell.segments, 1.05);
        shellBlend.value = shell.blend;
      }
      uniforms.detailQuality.value =
        MathUtils.smoothstep(
          radiusPixels,
          quality.smallRadius,
          quality.largeRadius,
        ) * MathUtils.smoothstep(scale, quality.minimumScale, 1);
      // Concentrate existing vertices on the near hemisphere. Keep the
      // displacement independent of frame time so quality changes do not
      // move the horizon or the terrain under a landmark.
      uniforms.nearDetail.value =
        1 - MathUtils.smoothstep(distanceInRadii, 1.08, 1.95);
      if (p.rings) {
        axis.updateWorldMatrix(true, false);
        axis.worldToLocal(uniforms.eyeLocal.value.copy(camera.position));
        uniforms.focalLength.value = focal;
        uniforms.clock.value = seconds;
        uniforms.pixelRadius.value = radiusPixels;
        // Convolve the thin core with a pixel at a distance, preserving
        // the integrated column as its apparent thickness becomes subpixel.
        uniforms.halfDepth.value =
          8 *
          Math.hypot(
            p.rings.thickness / 6,
            (0.29 * Math.max(0.08, 1 - p.rings.outerRadius / distanceInRadii)) /
              Math.max(12, radiusPixels),
          );
      }
      rotationTime += spinDelta;
      fragments?.update(
        renderer,
        camera,
        uniforms.eyeLocal.value,
        focal,
        uniforms.detailQuality.value,
      );
      uniforms.spin.value =
        p.longitude + ((rotationTime * p.spin) % (2 * Math.PI));
      uniforms.wind.value = seconds * 0.00026;
    },
    dispose() {
      fragments?.dispose();
      axis.traverse((child) => {
        if (child instanceof Mesh) {
          if (child !== surface && child !== air) child.geometry.dispose();
          child.material.dispose();
        }
      });
    },
  };
}
