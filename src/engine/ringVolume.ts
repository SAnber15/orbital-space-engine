import {
  CylinderGeometry,
  Matrix4,
  Mesh,
  Ray,
  ShaderMaterial,
  Vector3,
} from "three";
import { ringVertex, rings } from "./materials/rings.js";
import type { RingSettings } from "./ringSettings.js";

// Return the first positive contact with either wall or cap. The cylinder
// used for drawing has a solid middle, so ordinary mesh picking would also
// select empty sky between a ring and its planet.
export function hitBand(
  ray: Ray,
  inner: number,
  outer: number,
  height: number,
) {
  const { origin: p, direction: d } = ray;
  let hit = Infinity;
  const test = (t: number) => {
    if (t < 0 || t >= hit) return;
    const r = Math.hypot(p.x + t * d.x, p.z + t * d.z);
    if (
      r >= inner - 1e-7 &&
      r <= outer + 1e-7 &&
      Math.abs(p.y + t * d.y) <= height + 1e-7
    )
      hit = t;
  };
  test(0);
  if (Math.abs(d.y) > 1e-10) {
    test((height - p.y) / d.y);
    test((-height - p.y) / d.y);
  }
  const a = d.x * d.x + d.z * d.z,
    b = p.x * d.x + p.z * d.z;
  if (a > 1e-12)
    for (const radius of [inner, outer]) {
      const det = b * b - a * (p.x * p.x + p.z * p.z - radius * radius);
      if (det >= 0) {
        test((-b - Math.sqrt(det)) / a);
        test((-b + Math.sqrt(det)) / a);
      }
    }
  return hit;
}

export function ringVolume(
  r: RingSettings,
  uniforms: Record<string, { value: unknown }> & {
    halfDepth: { value: number };
  },
  defines: Record<string, number>,
) {
  const radius = r.outerRadius * 1.0002;
  const belt = new Mesh(
    new CylinderGeometry(radius, radius, 2, 192),
    new ShaderMaterial({
      uniforms,
      defines,
      vertexShader: ringVertex,
      fragmentShader: rings,
      transparent: true,
      depthWrite: false,
    }),
  );
  belt.name = "Ring volume";
  belt.renderOrder = 2;
  belt.raycast = (caster, hits) => {
    const ray = caster.ray
      .clone()
      .applyMatrix4(new Matrix4().copy(belt.matrixWorld).invert());
    const t = hitBand(
      ray,
      r.innerRadius,
      r.outerRadius,
      Math.min(uniforms.halfDepth.value, Math.max(r.thickness * 0.65, 0.005)),
    );
    if (!Number.isFinite(t)) return;
    const point = ray.at(t, new Vector3()).applyMatrix4(belt.matrixWorld);
    const distance = point.distanceTo(caster.ray.origin);
    if (distance >= caster.near && distance <= caster.far)
      hits.push({ distance, point, object: belt });
  };
  return belt;
}
