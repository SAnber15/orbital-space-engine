// Exercise the built ESM files and shipped maps in a blank browser document.
// Every browser request is fulfilled from disk. No app, Vite or server.
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL || undefined,
});
try {
  const manifest = JSON.parse(
    await readFile("dist-engine/package.json", "utf8"),
  );
  const opening = manifest.exports["./intro"];
  await readFile(resolve("dist-engine", opening.types));
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  const host = "http://127.0.0.1:5180";
  await page.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== host) return route.abort();
    if (u.pathname === "/")
      return route.fulfill({
        contentType: "text/html",
        body: `<!doctype html>
      <link rel="icon" href="data:,">
      <script type="importmap">{"imports":{"orbital-space-engine":"/index.js","orbital-space-engine/intro":"/${opening.import.slice(2)}","three":"/three/three.module.js"}}</script>
      <canvas style="width:480px;height:320px"></canvas>`,
      });
    if (
      !/^\/(?:art\/(?:compact\/)?[-a-z]+\.webp|(?:materials\/|three\/)?[a-zA-Z.]+\.js)$/.test(
        u.pathname,
      )
    )
      return route.abort();
    const path = u.pathname.startsWith("/three/")
      ? "node_modules/three/build/" + u.pathname.slice(7)
      : "dist-engine" + u.pathname;
    return route.fulfill({ path: resolve(path) });
  });
  await page.goto(host);
  await page.evaluate(async () => {
    const { playBigBang } = await import("orbital-space-engine/intro");
    const overlay = document.createElement("canvas");
    document.body.append(overlay);
    await new Promise((resolve) => {
      const effect = playBigBang(overlay, {
        minimumDuration: 0,
        expansionDuration: 0.12,
        onFinish: resolve,
      });
      effect.update(1, true);
    });
    overlay.remove();
  });
  const readings = await page.evaluate(async () => {
    const { SpaceEngine, system } = await import("orbital-space-engine");
    const canvas = document.querySelector("canvas");
    const world = {
      id: "stone",
      name: "Stone",
      surface: "ember",
      center: [0, 0, 0],
      radius: 1,
      approach: [0, 0, 1],
      features: { atmosphere: false, relief: 0 },
    };
    // Place the blocker along the light ray from the visible center, well
    // outside the camera frustum. It should darken the receiver itself.
    const moon = {
      id: "moon",
      name: "Moon",
      surface: "ringed",
      center: [8, 0, 9],
      radius: 1.3,
      approach: [0, 1, 0],
      features: { rings: false, atmosphere: false },
    };
    async function render(extra) {
      const s = {
        ...system,
        home: [0, 0, 6],
        sunlight: [1, 0, 1],
        bodies: [world, ...extra],
      };
      const engine = await SpaceEngine.open(
        canvas,
        s,
        new AbortController().signal,
        {},
        { quality: "high" },
      );
      try {
        engine.snap("stone");
        engine.advance(0);
        const gl = canvas.getContext("webgl2");
        const rgba = new Uint8Array(16 * 16 * 4);
        gl.readPixels(
          gl.drawingBufferWidth / 2 - 8,
          gl.drawingBufferHeight / 2 - 8,
          16,
          16,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          rgba,
        );
        const red = rgba.filter((_, i) => i % 4 === 0);
        return red.reduce((sum, value) => sum + value, 0) / red.length;
      } finally {
        engine.dispose();
      }
    }
    const lit = await render([]),
      eclipsed = await render([moon]),
      restored = await render([]);
    // Compare the same patch with and without the optional local field.
    // At orbital distance the field should disappear. At maximum zoom
    // it should affect many pixels even without moving the camera.
    async function terrainFrames(microRelief) {
      const surface = {
        ...world,
        features: { atmosphere: false, relief: 1, microRelief },
      };
      const engine = await SpaceEngine.open(
        canvas,
        {
          ...system,
          home: [0, 0, 6],
          sunlight: [1, 0, 0.5],
          bodies: [surface],
        },
        new AbortController().signal,
        {},
        { quality: "high" },
      );
      try {
        engine.setReduced(true);
        engine.resize(480, 320, 1);
        engine.snap("stone");
        const gl = canvas.getContext("webgl2");
        function sample() {
          engine.advance(0);
          const data = new Uint8Array(96 * 96 * 4);
          gl.readPixels(192, 112, 96, 96, gl.RGBA, gl.UNSIGNED_BYTE, data);
          return data.filter((_, i) => i % 4 === 0);
        }
        const wide = sample();
        engine.inspect("stone", engine.camera.position.clone().set(0, 0, 1));
        engine.nav.zoom(-12);
        return { wide, near: sample() };
      } finally {
        engine.dispose();
      }
    }
    const plain = await terrainFrames(),
      detailed = await terrainFrames("/art/rock-relief.webp");
    const difference = (key) =>
      plain[key].reduce(
        (sum, v, i) => sum + Math.abs(v - detailed[key][i]),
        0,
      ) / plain[key].length;
    const terrain = { wide: difference("wide"), near: difference("near") };

    // Supply a deterministic slow browser clock. Verify the real drawing
    // buffer changes while picking stays aligned with the CSS viewport.
    const engine = await SpaceEngine.open(
      canvas,
      { ...system, home: [0, 0, 6], bodies: [world] },
      new AbortController().signal,
      {},
      { quality: "high" },
    );
    const original = window.requestAnimationFrame;
    let step;
    try {
      engine.snap("stone");
      engine.resize(480, 320, 1);
      // Verify actual pixels in the packaged renderer, including an exact
      // return to the original shot after interrupting an intermediate draw.
      const gl = canvas.getContext("webgl2");
      function pixels(progress, starTrails = true) {
        engine.setExpansion(progress, { starTrails });
        engine.advance(0);
        const data = new Uint8Array(canvas.width * canvas.height * 4);
        gl.readPixels(
          0,
          0,
          canvas.width,
          canvas.height,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          data,
        );
        return data;
      }
      const before = pixels(1),
        middle = pixels(0.22),
        after = pixels(1);
      if (!before.every((v, i) => v === after[i]))
        throw Error("Expansion changed the settled view");
      if (!middle.some((v, i) => v !== before[i]))
        throw Error("Expansion did not move the rendered system");
      engine.highlight("stone");
      const highlighted = pixels(1);
      if (!highlighted.some((v, i) => v !== before[i]))
        throw Error("Highlight did not affect the rendered body");
      engine.highlight(null);
      const cleared = pixels(1);
      if (!cleared.every((v, i) => v === before[i]))
        throw Error("Clearing highlight changed the original shot");
      // The orbit is centered on an opaque sphere. Compare exactly the
      // same shot with trails on/off, then remove the sphere to prove that
      // trails really do cross the sampled area behind its silhouette.
      const stone = engine.scene.getObjectByName("stone");
      let radius = 0;
      engine.scene.onBeforeRender = (_renderer, _scene, camera) => {
        const distance = stone.position.distanceTo(camera.position);
        radius =
          (0.9 *
            canvas.height *
            camera.projectionMatrix.elements[5] *
            stone.scale.x) /
          (2 * distance);
      };
      function trailPixels() {
        const off = pixels(0.25, false),
          on = pixels(0.25, true);
        let inside = 0,
          outside = 0;
        for (let y = 0; y < canvas.height; y++)
          for (let x = 0; x < canvas.width; x++) {
            const i = 4 * (y * canvas.width + x);
            if (
              off[i] === on[i] &&
              off[i + 1] === on[i + 1] &&
              off[i + 2] === on[i + 2]
            )
              continue;
            if (
              Math.hypot(
                x + 0.5 - canvas.width / 2,
                y + 0.5 - canvas.height / 2,
              ) < radius
            )
              inside++;
            else outside++;
          }
        return { inside, outside };
      }
      const covered = trailPixels();
      stone.visible = false;
      const uncovered = trailPixels();
      stone.visible = true;
      engine.scene.onBeforeRender = () => {};
      engine.setExpansion(1);
      window.requestAnimationFrame = (callback) => {
        step = callback;
        return 1;
      };
      engine.play();
      for (let i = 1; i <= 25; i++) step(i * 80);
      const width = canvas.width;
      const box = canvas.getBoundingClientRect();
      const picked = engine.pick(
        box.left + box.width / 2,
        box.top + box.height / 2,
      );
      engine.setReduced(true);
      step(2100);
      return {
        terrain,
        lit,
        eclipsed,
        restored,
        width,
        picked,
        staticWidth: canvas.width,
        covered,
        uncovered,
      };
    } finally {
      window.requestAnimationFrame = original;
      engine.dispose();
    }
  });
  assert.deepEqual(errors, []);
  assert.ok(
    readings.terrain.wide < 1 && readings.terrain.near > 2,
    JSON.stringify(readings.terrain),
  );
  assert.equal(readings.covered.inside, 0);
  assert.ok(
    readings.covered.outside > 0 && readings.uncovered.inside > 0,
    JSON.stringify(readings),
  );
  assert.equal(readings.width, 240);
  assert.equal(readings.picked, "stone");
  assert.equal(readings.staticWidth, 480);
  assert.ok(
    readings.lit > 20 && readings.eclipsed < 0.7 * readings.lit,
    JSON.stringify(readings),
  );
  assert.ok(Math.abs(readings.lit - readings.restored) < 1);
  console.log(
    "Standalone package rendered an eclipse and restored daylight",
    readings,
  );
} finally {
  await browser.close();
}
