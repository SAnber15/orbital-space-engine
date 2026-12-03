import { describe, expect, it } from "vitest";
import { Group, PerspectiveCamera, Vector3 } from "three";
import { drawExpansion } from "./expansion";
import { system } from "./system";
import { frost } from "../../examples/frost";

function fixture() {
  const camera = new PerspectiveCamera(52, 1.6, 0.01, 4000);
  const roots = [...system.bodies, frost].map((b) => {
    const root = new Group();
    root.name = b.id;
    root.position.set(...b.center);
    root.scale.setScalar(b.radius);
    root.add(new Group());
    root.updateMatrixWorld();
    return root;
  });
  return { camera, roots };
}

describe("live system expansion", () => {
  it("starts every configured body at the same projected point, including a fifth body behind the eye", () => {
    const { camera, roots } = fixture();
    camera.position.set(1, 3, 5);
    camera.rotation.set(0.2, 0.6, -0.9);
    drawExpansion(camera, roots, 0, {}, () => {
      for (const root of roots) {
        const p = root.position.clone().project(camera);
        expect(Math.abs(p.x) + Math.abs(p.y)).toBeLessThan(1e-8);
        expect(p.z).toBeLessThan(1);
        expect(root.scale.x).toBeGreaterThan(0);
      }
    });
  });
  it("moves real groups with their children, then restores matrices even if drawing fails", () => {
    const { camera, roots } = fixture();
    const initial = roots.map((r) => r.matrixWorld.clone());
    expect(() =>
      drawExpansion(camera, roots, 0.32, {}, (sky, stars, light) => {
        expect(stars).toBeGreaterThan(sky);
        expect(light).toBeGreaterThan(0);
        expect(camera.position.z).toBeGreaterThan(0);
        roots.forEach((r, i) => {
          r.updateMatrixWorld();
          expect(r.matrixWorld.equals(initial[i])).toBe(false);
          expect(r.children[0].matrixWorld.equals(r.matrixWorld)).toBe(true);
        });
        throw Error("interrupted");
      }),
    ).toThrow("interrupted");
    expect(camera.position.length()).toBe(0);
    roots.forEach((r, i) =>
      expect(r.children[0].matrixWorld.equals(initial[i])).toBe(true),
    );
  });
  it("supports custom roots, independent rates and a stationary camera", () => {
    const { camera, roots } = fixture();
    const clone = roots[1].clone();
    drawExpansion(
      camera,
      roots,
      0.4,
      {
        objects: [clone],
        cameraMovement: false,
        speedFor: (r) => (r === clone ? 2 : 1),
      },
      () => {
        expect(camera.position.length()).toBe(0);
        expect(clone.scale.x).toBeGreaterThan(roots[1].scale.x);
      },
    );
    expect(clone.position.equals(roots[1].position)).toBe(true);
  });
  it("converges on a linked orbit without moving the navigation target", () => {
    const { camera, roots } = fixture();
    camera.position.copy(roots[1].position).add(new Vector3(145, 22, 48));
    camera.lookAt(roots[1].position);
    const ends = roots.map((r) => r.position.clone());
    drawExpansion(camera, roots, 0.99999, {}, (sky, stars, light) => {
      expect([sky, stars, light].every((n) => n > 0.9999)).toBe(true);
      roots.forEach((r, i) =>
        expect(r.position.distanceTo(ends[i])).toBeLessThan(0.001),
      );
    });
    drawExpansion(camera, roots, 1, {}, (sky, stars, light) => {
      expect([sky, stars, light]).toEqual([1, 1, 1]);
      roots.forEach((r, i) => expect(r.position.equals(ends[i])).toBe(true));
    });
  });
});
