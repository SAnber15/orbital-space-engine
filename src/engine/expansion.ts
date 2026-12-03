import {
  MathUtils,
  Quaternion,
  Vector3,
  type Object3D,
  type PerspectiveCamera,
} from "three";
import { openingDefaults } from "./openingSettings.js";

export type ExpansionOptions = {
  starExpansionSpeed?: number;
  starTrails?: boolean;
  planetExpansionSpeed?: number;
  cameraMovement?: boolean;
  // Optional additional groups, directly under engine.scene, with their
  // origins at their centers. Configured bodies already participate.
  objects?: readonly Object3D[];
  speedFor?: (root: Object3D) => number;
};

function speed(value: number | undefined, fallback: number) {
  return value !== undefined && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

// A faster layer settles earlier. Even slow layers arrive with zero velocity.
function spread(t: number, rate: number) {
  return 1 - (1 - t) ** (1.15 + rate);
}

// Apply transforms only for the draw. Keep navigation, links, world data,
// picking and the caller's scene graph in their original coordinate system.
export function drawExpansion(
  camera: PerspectiveCamera,
  bodies: Iterable<Object3D>,
  progress: number,
  options: ExpansionOptions,
  draw: (skySpread: number, starSpread: number, light: number) => void,
) {
  const t = MathUtils.clamp(progress, 0, 1);
  if (t === 1) return draw(1, 1, 1);
  const eye = camera.position.clone();
  const forward = camera.getWorldDirection(new Vector3());
  const roots = new Set([...bodies, ...(options.objects ?? [])]);
  const originals = Array.from(roots, (root) => ({
    root,
    center: root.position.clone(),
    scale: root.scale.clone(),
  }));
  const nearest = Math.max(
    camera.near * 8,
    originals.reduce(
      (d, o) => Math.min(d, eye.distanceTo(o.center)),
      camera.far / 4,
    ),
  );
  const planets = speed(
    options.planetExpansionSpeed,
    openingDefaults.planetExpansionSpeed,
  );
  const stars = speed(
    options.starExpansionSpeed,
    openingDefaults.starExpansionSpeed,
  );
  const direction = new Vector3(),
    rotation = new Quaternion(),
    turn = new Quaternion();
  try {
    if (options.cameraMovement ?? openingDefaults.cameraMovement)
      camera.position.addScaledVector(forward, -nearest * 0.65 * (1 - t) ** 2);
    camera.updateMatrixWorld();
    for (const { root, center, scale } of originals) {
      // A world behind the destination camera can sit in the dolly path.
      // Keep its bearing relative to the final eye so we never enter it.
      const behind = direction.subVectors(center, eye).dot(forward) < 0;
      direction.subVectors(center, behind ? eye : camera.position);
      const distance = Math.max(camera.near, direction.length());
      direction.normalize();
      const depth = 1 - Math.min(1, nearest / distance);
      const apparent = Math.min(1, scale.length() / Math.sqrt(3) / distance);
      const rate =
        planets *
        speed(options.speedFor?.(root), 1) *
        (0.65 + 0.55 * depth - 0.25 * apparent);
      const travel = spread(t, rate);
      // Interpolate directions on the sphere, including destinations behind
      // the eye. A straight line through the camera would flip the image.
      turn.setFromUnitVectors(forward, direction);
      rotation.identity().slerp(turn, travel);
      const range = MathUtils.lerp(nearest * 0.45, distance, travel);
      root.position
        .copy(forward)
        .applyQuaternion(rotation)
        .multiplyScalar(range)
        .add(camera.position);
      // Grow angular size independently of range. The entire subtree shares
      // the same scale, keeping atmosphere, rings and debris attached.
      const growth = Math.max(0.0001, travel ** (1.14 + 0.12 * apparent));
      root.scale.copy(scale).multiplyScalar((growth * range) / distance);
    }
    draw(
      spread(t, stars),
      spread(t, stars * 1.65),
      MathUtils.smoothstep(t, 0.025, 0.66),
    );
  } finally {
    camera.position.copy(eye);
    camera.updateMatrixWorld();
    for (const { root, center, scale } of originals) {
      root.position.copy(center);
      root.scale.copy(scale);
      root.updateMatrixWorld(true);
    }
  }
}
