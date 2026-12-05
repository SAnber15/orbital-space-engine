import { expect, test } from "@playwright/test";

test("the belt survives a level sightline, resolves continuously and stays still under reduced motion", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto("/?view=simple");
  const result = await page.evaluate(async () => {
    const path = "/src/engine/index.ts";
    const { SpaceEngine, system }: typeof import("../src/engine") =
      await import(path);
    const canvas = document.createElement("canvas");
    canvas.style.cssText =
      "position:fixed;left:0;top:0;width:800px;height:500px";
    document.body.append(canvas);
    const e = await SpaceEngine.open(
      canvas,
      system,
      new AbortController().signal,
      {},
      { quality: "high" },
    );
    try {
      e.resize(800, 500, 1);
      e.setReduced(true);
      e.snap("halo");
      e.advance(0);
      const body = e.scene.getObjectByName("halo")!,
        volume = body.getObjectByName("Ring volume")!,
        particles = body.getObjectByName("Ring fragments")!;
      const up = body.position
        .clone()
        .set(0, 1, 0)
        .applyQuaternion(volume.parent!.quaternion);
      const radial = e.nav.pose.eye
        .clone()
        .sub(body.position)
        .projectOnPlane(up)
        .normalize();
      const gl = canvas.getContext("webgl2")!;
      function pixels(dt = 0) {
        e.invalidate();
        e.advance(dt);
        const data = new Uint8Array(800 * 500 * 4);
        gl.readPixels(0, 0, 800, 500, gl.RGBA, gl.UNSIGNED_BYTE, data);
        return data;
      }
      const difference = (a: Uint8Array, b: Uint8Array) =>
        a.reduce((n, x, i) => n + Math.abs(x - b[i]), 0);
      function view(angle: number, distance: number) {
        const v = radial
          .clone()
          .multiplyScalar(Math.cos(angle))
          .addScaledVector(up, Math.sin(angle));
        e.nav.pose.eye
          .copy(body.position)
          .addScaledVector(v, body.scale.x * distance);
        e.camera.position.copy(e.nav.pose.eye);
        e.camera.up.copy(up);
        e.camera.lookAt(body.position);
        e.nav.pose.rotation.copy(e.camera.quaternion);
        e.nav.pose.fov = 48;
        return pixels();
      }
      const edges = [-0.002, 0, 0.002].map((angle) => {
        const on = view(angle, 4);
        volume.visible = false;
        const off = pixels();
        volume.visible = true;
        return difference(on, off);
      });
      view(0, 4);
      const edgeHit = e.pick(604, 250);
      const empty = e.pick(604, 191);
      // Crossing the previous cutoff by two millionths of a radius must
      // change far fewer pixels than a regular step on either side.
      const left = view(0.31, 4.002),
        a = view(0.31, 4.000001),
        b = view(0.31, 3.999999),
        right = view(0.31, 3.998);
      const crossing =
        difference(a, b) /
        Math.max(1, difference(left, a) + difference(b, right));
      e.nav.snap("halo", true);
      const pass = pixels(),
        still = pixels(2);
      particles.visible = false;
      const clear = pixels();
      particles.visible = true;
      e.setReduced(false);
      e.advance(0.2);
      e.setReduced(true);
      e.nav.snap("halo", true);
      const later = pixels();
      return {
        edges,
        edgeHit,
        empty,
        crossing,
        still: difference(pass, still),
        chunks: difference(pass, clear),
        motion: difference(pass, later),
        error: gl.getError(),
      };
    } finally {
      e.dispose();
      canvas.remove();
    }
  });
  expect(errors).toEqual([]);
  expect(result.error).toBe(0);
  expect(Math.min(...result.edges)).toBeGreaterThan(10000);
  expect(result.edgeHit).toBe("halo");
  expect(result.empty).not.toBe("halo");
  expect(result.crossing).toBeLessThan(0.05);
  expect(result.still).toBe(0);
  expect(result.chunks).toBeGreaterThan(10000);
  expect(result.motion).toBeGreaterThan(10000);
});
