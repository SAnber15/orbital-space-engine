import {
  DepthTexture,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  MathUtils,
  Matrix3,
  Matrix4,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type IUniform,
  type WebGLRenderer,
} from "three";
import { graphicsProfiles, type Profile } from "./quality.js";
import type { RingSettings } from "./ringSettings.js";
import { particleVertex, particleFragment } from "./materials/ringParticles.js";

// Stable orbit data in the planet's frame. The same population is used
// throughout travel, including reversals, direct links and reduced motion.
const layers = [
  { count: 1650, detail: 3, min: 0.0011, max: 0.0058 },
  { count: 8100, detail: 0, min: 0.00025, max: 0.00155 },
  { count: 52000, detail: -1, min: 0.000035, max: 0.00042 },
];

export function particleGeometry(
  r: RingSettings,
  index: number,
  profile: Profile = "high",
) {
  const budget = graphicsProfiles[profile];
  const layer = {
      ...layers[index],
      count: Math.round(layers[index].count * budget.fragments),
    },
    motes = layer.detail < 0;
  let seed = 2917 + index;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const source = motes
    ? new PlaneGeometry(2, 2)
    : new IcosahedronGeometry(1, Math.min(layer.detail, budget.rockDetail));
  const geom = new InstancedBufferGeometry();
  geom.setIndex(source.index);
  for (const [key, value] of Object.entries(source.attributes))
    geom.setAttribute(key, value);
  const vertices = geom.getAttribute("position"),
    p = new Vector3();
  if (!motes)
    for (let i = 0; i < vertices.count; i++) {
      p.fromBufferAttribute(vertices, i);
      const { x, y, z } = p;
      p.multiplyScalar(
        0.91 +
          0.15 * Math.sin(4 * x + z + index) * Math.cos(5 * y - 2 * x) +
          0.1 * Math.cos(10 * z + 6 * y) * Math.sin(8 * x) +
          0.045 * Math.cos(21 * y + 5 * x),
      );
      vertices.setXYZ(i, p.x, Math.min(0.69 + p.x * 0.23, p.y), p.z);
    }
  // IcosahedronGeometry repeats face corners. Restore shared indices
  // so orbit and tumble are evaluated once per corner in the GPU cache.
  if (!motes) {
    const seen = new Map<string, number>(),
      indices: number[] = [];
    for (let i = 0; i < vertices.count; i++) {
      p.fromBufferAttribute(vertices, i);
      const key = p
        .toArray()
        .map((v) => Math.round(v * 1e5))
        .join("/");
      if (!seen.has(key)) seen.set(key, i);
      indices.push(seen.get(key)!);
    }
    geom.setIndex(indices);
  }
  const orbit = new Float32Array(layer.count * 4),
    shape = new Float32Array(layer.count * 4);
  for (let i = 0; i < layer.count; i++) {
    const fringe = rand() < 0.43;
    const radius = fringe
      ? r.outerRadius + 0.116 * rand()
      : MathUtils.lerp(r.innerRadius, r.outerRadius, rand());
    const spread = fringe
      ? 0.043 + r.thickness
      : r.thickness * (motes ? 0.86 : 0.58);
    const height = (rand() + rand() + rand() - 1.5) * spread;
    const size =
      MathUtils.lerp(layer.min, layer.max, rand() ** 3) * r.particleScale;
    orbit.set([rand() * Math.PI * 2, radius, height, size], 4 * i);
    shape.set([rand() * Math.PI * 2, rand(), rand(), rand()], 4 * i);
  }
  geom.instanceCount = layer.count;
  geom.setAttribute("orbit", new InstancedBufferAttribute(orbit, 4));
  geom.setAttribute("shape", new InstancedBufferAttribute(shape, 4));
  return geom;
}

export function shadowUniforms() {
  return {
    shadowDepth: { value: null as DepthTexture | null },
    solarMatrix: { value: new Matrix4() },
    shadowWeight: { value: 0 },
  };
}

export function ringField(
  r: RingSettings,
  shared: Record<string, IUniform> & ReturnType<typeof shadowUniforms>,
  defines: Record<string, number>,
  sunLocal: Vector3,
  profile: Profile = "high",
) {
  const root = new Group(),
    casters = new Scene();
  root.name = "Ring fragments";
  const uniforms = {
    ...shared,
    eyeBasis: { value: new Matrix3() },
    sunLocal: { value: sunLocal },
    fieldWeight: { value: 0 },
    nearClip: { value: 0 },
  };
  const shadowMaterial = new ShaderMaterial({
    uniforms,
    defines: { ...defines, CAST: 1 },
    vertexShader: particleVertex,
    fragmentShader: "void main(){gl_FragColor=vec4(1.);}",
    colorWrite: false,
  });
  const meshes = layers.map((layer, i) => {
    const motes = layer.detail < 0;
    const geometry = particleGeometry(r, i, profile);
    const material = new ShaderMaterial({
      uniforms,
      defines: motes ? { ...defines, MOTES: 1 } : defines,
      vertexShader: particleVertex,
      fragmentShader: particleFragment,
      transparent: true,
      depthWrite: !motes,
    });
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    mesh.renderOrder = 5 - i;
    root.add(mesh);
    if (!motes) {
      const caster = new Mesh(geometry, shadowMaterial);
      caster.frustumCulled = false;
      casters.add(caster);
    }
    return mesh;
  });
  // A small sun-facing map follows the near stream. Allocate only on a
  // close approach and reuse it. Its fading border never crosses the view
  // as a hard line. The same depth field shades chunks and the diffuse belt.
  const light = new OrthographicCamera(-0.29, 0.29, 0.29, -0.29, 0.01, 10);
  if (Math.abs(sunLocal.y) > 0.99) light.up.set(1, 0, 0);
  let target: WebGLRenderTarget | null = null;
  const inverse = new Matrix4(),
    focus = new Vector3();
  return {
    root,
    update(
      renderer: WebGLRenderer,
      camera: PerspectiveCamera,
      eye: Vector3,
      focal: number,
      quality: number,
    ) {
      root.updateWorldMatrix(true, false);
      inverse.copy(root.matrixWorld).invert();

      uniforms.eyeBasis.value
        .setFromMatrix4(inverse.multiply(camera.matrixWorld))
        .multiplyScalar(root.matrixWorld.getMaxScaleOnAxis());
      uniforms.nearClip.value =
        camera.near / root.matrixWorld.getMaxScaleOnAxis();
      uniforms.fieldWeight.value = MathUtils.smoothstep(
        focal / eye.length(),
        55,
        170,
      );
      // Skip a draw only when even its nearest possible particle is below
      // the zero-alpha footprint. A CPU distance switch must never be visible.
      const gap = Math.max(0.00001, eye.length() - r.outerRadius - 0.21);
      meshes.forEach((mesh, i) => {
        mesh.visible =
          uniforms.fieldWeight.value > 0 &&
          (focal * layers[i].max * r.particleScale) / gap >
            (i === 2 ? 0.035 : 0.105);
      });
      const horizontal = Math.hypot(eye.x, eye.z);
      const distance = Math.hypot(horizontal - r.outerRadius, eye.y);
      shared.shadowWeight.value =
        uniforms.fieldWeight.value *
        quality *
        (1 - MathUtils.smoothstep(distance, 0.19, 0.64));
      if (!shared.shadowWeight.value) return;
      if (!target) {
        const depth = new DepthTexture(768, 768);
        depth.minFilter = depth.magFilter = NearestFilter;
        target = new WebGLRenderTarget(768, 768, { depthTexture: depth });
        shared.shadowDepth.value = depth;
      }
      focus.set(eye.x, 0, eye.z).setLength(r.outerRadius - 0.055);
      light.position.copy(focus).addScaledVector(sunLocal, 5);
      light.lookAt(focus);
      light.updateMatrixWorld();
      shared.solarMatrix.value.multiplyMatrices(
        light.projectionMatrix,
        light.matrixWorldInverse,
      );
      const previous = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(target);
        renderer.render(casters, light);
      } finally {
        renderer.setRenderTarget(previous);
      }
    },
    dispose() {
      target?.dispose();
      shadowMaterial.dispose();
      casters.clear();
    },
  };
}
