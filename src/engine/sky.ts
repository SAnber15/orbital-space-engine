import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Group,
  Matrix3,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  Vector2,
  Vector3,
  type PerspectiveCamera,
  type Texture,
} from "three";
import {
  fieldFragment,
  lensFragment,
  screenVertex,
  starFragment,
  starVertex,
} from "./skyShaders.js";

import { openingDefaults } from "./settings.js";

// Longitude and latitude in the authored sky map. The same rotation places
// its resolved foreground stars, so the band remains coherent through a pan.
const galactic = new Matrix3().setFromMatrix4(
  new Matrix4()
    .makeRotationY(0.055)
    .multiply(new Matrix4().makeRotationX(-0.24))
    .multiply(new Matrix4().makeRotationZ(1.04)),
);

function catalogue(count: number) {
  let seed = 982451653;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const positions = new Float32Array(count * 3);
  const photometry = new Float32Array(count * 2);
  const toWorld = galactic.clone().transpose();
  const point = new Vector3();
  for (let i = 0; i < count; i++) {
    const lon = (random() * 2 - 1) * Math.PI;
    const band = 0.17 * Math.sin(lon) + 0.019 * Math.sin(2 * lon) - 0.01;
    const lat =
      random() < 0.38
        ? Math.PI * (band + 0.097 * (random() + random() + random() - 1.5))
        : Math.asin(2 * random() - 1);
    point
      .set(
        Math.sin(lon) * Math.cos(lat),
        Math.sin(lat),
        -Math.cos(lon) * Math.cos(lat),
      )
      .applyMatrix3(toWorld)
      .toArray(positions, 3 * i);
    // A steep apparent brightness distribution keeps most stars subpixel.
    photometry[2 * i] = Math.min(3.5, 0.12 / (0.0006 + random()) ** 0.57);
    photometry[2 * i + 1] = random();
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("photometry", new BufferAttribute(photometry, 2));
  return geometry;
}

/**
 * Infinite celestial background and an optical glare layer. The caller owns
 * the raw (NoColorSpace) equirectangular map and supplies the visible fraction
 * of the stellar disc each frame. Distances never enter the celestial frame.
 */
export function createSky(field: Texture, sun: Vector3, count = 72_000) {
  const root = new Group();
  root.name = "Celestial sphere";
  const uniforms = {
    field: { value: field },
    galactic: { value: galactic },
    lightDirection: { value: sun },
    visibility: { value: 1 },
    exposure: { value: 1 },
    skySpread: { value: 1 },
    starSpread: { value: 1 },
    starTrails: { value: false },
    skyLight: { value: 1 },
    resolution: { value: new Vector2(1, 1) },
  };
  const quad = new PlaneGeometry(2, 2);
  const backdrop = new Mesh(
    quad,
    new ShaderMaterial({
      uniforms,
      vertexShader: screenVertex,
      fragmentShader: fieldFragment,
      depthWrite: false,
    }),
  );
  // Opaque foreground depth masks the disc and saves shading hidden sky.
  backdrop.renderOrder = 100;
  const stars = new Points(
    catalogue(count),
    new ShaderMaterial({
      uniforms,
      vertexShader: starVertex,
      fragmentShader: starFragment,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );
  stars.renderOrder = -100;
  stars.onBeforeRender = (renderer) => {
    renderer.getDrawingBufferSize(uniforms.resolution.value);
  };
  const lens = new Mesh(
    quad,
    new ShaderMaterial({
      uniforms,
      vertexShader: screenVertex,
      fragmentShader: lensFragment,
      transparent: true,
      blending: AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    }),
  );
  // Camera scatter spills across a foreground silhouette while the source
  // remains visible. An eclipsed sun contributes no lens light.
  lens.renderOrder = 1_000;
  for (const object of [backdrop, stars, lens]) {
    object.frustumCulled = false;
    object.raycast = () => {};
    root.add(object);
  }
  const forward = new Vector3();
  return {
    root,
    update(
      camera: PerspectiveCamera,
      exposure: number,
      visibility: number,
      skySpread = 1,
      starSpread = 1,
      light = 1,
      starTrails = openingDefaults.starTrails,
    ) {
      uniforms.skySpread.value = Math.max(0.001, skySpread);
      uniforms.starSpread.value = Math.max(0.001, starSpread);
      uniforms.skyLight.value = light;
      uniforms.starTrails.value = starTrails && starSpread < 0.96;
      uniforms.exposure.value = exposure;
      uniforms.visibility.value = Math.max(0, Math.min(1, visibility));
      lens.visible =
        visibility > 0 && camera.getWorldDirection(forward).dot(sun) > 0;
    },
    dispose() {
      quad.dispose();
      stars.geometry.dispose();
      backdrop.material.dispose();
      stars.material.dispose();
      lens.material.dispose();
      root.clear();
    },
  };
}
