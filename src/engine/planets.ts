import {
  BackSide,
  DataTexture,
  DoubleSide,
  Group,
  LinearFilter,
  InstancedMesh,
  Mesh,
  RepeatWrapping,
  RGFormat,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  type Texture,
  Vector3,
} from "three";
import { ringField } from "./ringField";
import { limb, vertex } from "./materials/air";
import { globe, rings } from "./materials/surface";

// Vertical RGB optical depth, aerosol optical depth, scale height as a
// fraction of radius, axial tilt and illustrative angular speed (rad/s).
const profiles = {
  ocean: {
    depth: [0.042, 0.095, 0.22],
    aerosol: 0.011,
    height: 0.0026,
    tilt: -0.21,
    speed: 0.0018,
  },
  ringed: {
    depth: [0.023, 0.014, 0.008],
    aerosol: 0.006,
    height: 0.0027,
    tilt: 0.41,
    speed: 0.0026,
  },
  ember: {
    depth: [0.028, 0.011, 0.005],
    aerosol: 0.004,
    height: 0.0022,
    tilt: -0.16,
    speed: 0.0015,
  },
  ice: {
    depth: [0.004, 0.014, 0.018],
    aerosol: 0.002,
    height: 0.0021,
    tilt: 0.24,
    speed: 0.0008,
  },
};

// Adjacent Z slices are stored side by side in R and G. The offset must
// match noiseAt in the surface shader. This costs 128 KiB per body.
function noiseTexture() {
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

/**
 * A self-lit unit globe under one distant directional sun. The caller owns
 * the two raw input maps. Set RepeatWrapping on longitude for globe maps.
 * Place and uniformly scale root in world space. Time is absolute, so a
 * paused simulation or a replay can restore the exact surface orientation.
 */
export function createPlanet(
  preset: keyof typeof profiles,
  terrain: Texture,
  detail: Texture,
  sun: Vector3,
) {
  const profile = profiles[preset];
  const grain = noiseTexture();
  const initialLongitude = preset === "ocean" ? 4.17 : 0;
  const uniforms = {
    sunDirection: { value: sun },
    terrainMap: { value: terrain },
    detailMap: { value: detail },
    grains: { value: grain },
    rayleighDepth: { value: new Vector3(...profile.depth) },
    scaleHeight: { value: profile.height },
    aerosolDepth: { value: profile.aerosol },
    spin: { value: initialLongitude },
    wind: { value: 0 },
  };
  const root = new Group();
  const axis = new Group();
  axis.rotation.set(preset === "ringed" ? 0.46 : 0.2, 0, profile.tilt, "ZXY");
  root.add(axis);
  const surface = new Mesh(
    new SphereGeometry(1, 192, 112),
    new ShaderMaterial({
      uniforms,
      defines: { [preset.toUpperCase()]: 1 },
      vertexShader: vertex,
      fragmentShader: globe,
    }),
  );
  axis.add(surface);
  const air = new Mesh(
    new SphereGeometry(1.05, 144, 88),
    new ShaderMaterial({
      uniforms,
      vertexShader: vertex,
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
  const fragments = preset === "ringed" ? ringField(sun) : null;
  if (fragments) axis.add(fragments);
  if (preset === "ringed") {
    const belt = new Mesh(
      new RingGeometry(1.17, 1.79, 240).rotateX(-Math.PI / 2),
      new ShaderMaterial({
        uniforms,
        vertexShader: vertex,
        fragmentShader: rings,
        side: DoubleSide,
        transparent: true,
        depthWrite: false,
        forceSinglePass: true,
      }),
    );
    belt.renderOrder = 2;
    axis.add(belt);
  }
  return {
    root,
    update(seconds: number, distanceInRadii = 2) {
      if (fragments) {
        fragments.visible = distanceInRadii < 4;
        fragments.rotation.y = seconds * 0.002;
      }
      uniforms.spin.value =
        initialLongitude + ((seconds * profile.speed) % (2 * Math.PI));
      uniforms.wind.value = seconds * 0.00026;
    },
    dispose() {
      axis.traverse((child) => {
        if (child instanceof Mesh) {
          if (child instanceof InstancedMesh) child.dispose();
          child.geometry.dispose();
          child.material.dispose();
        }
      });
      grain.dispose();
    },
  };
}
