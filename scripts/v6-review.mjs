// Run with dev on 5173 and the optimized preview on 4173. Only the isolated
// adaptive-detail comparison imports source. All journeys use the build.
import { chromium, webkit } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const out = "docs/v6";
await mkdir(out, { recursive: true });
const base = "http://127.0.0.1:4173/";
const errors = [];
const report = {};
function monitor(p) {
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
}
const ready = (p) => p.waitForSelector('[data-state="ready"]');
const shot = async (p, id) => {
  await p.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await p.screenshot({ path: out + "/" + id + ".jpg", quality: 92 });
};
const button = (p, name) => p.getByRole("button", { name, exact: true });
async function go(p, id) {
  await p.goto(base + (id ? "#/world/" + id : ""));
  await p.waitForSelector(
    '[data-location="' + (id || "home") + '"][data-state="ready"]',
  );
}
const desktop = { width: 1440, height: 900 },
  phone = { width: 390, height: 844 };
const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL || "chrome",
});
try {
  report.chrome = browser.version();
  const p = await browser.newPage({
    viewport: desktop,
    reducedMotion: "reduce",
  });
  monitor(p);
  await go(p);
  await shot(p, "home");
  report.gpu = await p.evaluate(() => {
    const gl = document.querySelector("canvas").getContext("webgl2");
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "unavailable";
  });
  for (const id of ["selene", "rime", "halo", "aster", "ember"]) {
    await go(p, id);
    if (id !== "aster" && id !== "ember") await shot(p, id);
    if (id === "aster") {
      await button(p, "Low orbit").click();
      await p.waitForSelector('[data-view="low"]');
      await shot(p, "sunrise");
    }
    if (id === "ember") {
      await p.mouse.dblclick(795, 420);
      await p.waitForSelector('[data-location="ember"][data-view="inspect"]');
      await shot(p, "terrain");
    }
  }
  await p.close();

  // Timing excludes startup, destination selection and the recording overhead.
  const t = await browser.newPage({ viewport: { width: 1120, height: 700 } });
  monitor(t);
  await t.goto(base + "#/world/aster");
  await ready(t);
  await t.evaluate(() => {
    const root = document.querySelector("main");
    let started, frames;
    window.times = [];
    function frame(time) {
      if (frames) frames.push(time);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    new MutationObserver(() => {
      if (root.dataset.flight) {
        started = performance.now();
        frames = [];
      } else if (frames) {
        window.times.push({
          to: root.dataset.location,
          view: root.dataset.view,
          ms: Math.round(performance.now() - started),
          animationCallbacks: frames.length,
        });
        frames = null;
      }
    }).observe(root, { attributes: true, attributeFilter: ["data-flight"] });
  });
  await button(t, "Destinations").click();
  await button(t, "Visit Halo").click();
  await t.waitForSelector('[data-location="halo"]:not([data-flight])');
  await button(t, "Ring pass").click();
  await t.waitForSelector('[data-view="low"]:not([data-flight])');
  await button(t, "Destinations").click();
  await button(t, "Visit Ember").click();
  await t.waitForSelector('[data-location="ember"]:not([data-flight])');
  await t.mouse.dblclick(602, 326);
  await t.waitForSelector('[data-view="inspect"]:not([data-flight])');
  report.timing = await t.evaluate(() => window.times);
  assert.equal(report.timing.length, 4);
  await t.close();

  const q = await browser.newPage({ viewport: { width: 960, height: 600 } });
  monitor(q);
  await q.goto("http://127.0.0.1:5173/?view=simple");
  const result = await q.evaluate(async () => {
    const { SpaceEngine, system } = await import("/src/engine/index.ts");
    const canvas = document.createElement("canvas");
    const engine = await SpaceEngine.open(
      canvas,
      system,
      new AbortController().signal,
    );
    const original = window.requestAnimationFrame;
    try {
      engine.resize(960, 600, 1);
      engine.nav.snap("aster", true);
      // Feed the browser loop slow timestamps, then pause and draw the
      // same instant at full detail. Geometry and pixels are real.
      let step;
      window.requestAnimationFrame = (cb) => {
        step = cb;
        return 1;
      };
      engine.play();
      const read = () => ({
        ...engine.renderStats,
        width: canvas.width,
        height: canvas.height,
        image: canvas.toDataURL("image/jpeg", 0.92),
      });
      step(80);

      for (let i = 2; i <= 25; i++) step(i * 80);
      const constrained = read();
      engine.pause();
      engine.advance(0);
      const full = read();
      return { full, constrained };
    } finally {
      window.requestAnimationFrame = original;
      engine.dispose();
    }
  });
  assert.ok(result.constrained.triangles < result.full.triangles);
  assert.equal(result.constrained.width, 480);
  for (const [key, { image, ...stats }] of Object.entries(result)) {
    report[key] = stats;
    await writeFile(
      out + "/" + key + ".jpg",
      Buffer.from(image.split(",")[1], "base64"),
    );
  }
  await q.close();
} finally {
  await browser.close();
}
const safari = await webkit.launch();
try {
  report.webkit = safari.version();
  const p = await safari.newPage({
    viewport: phone,
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
    deviceScaleFactor: 1,
  });
  monitor(p);
  await go(p);
  await shot(p, "phone");
  await button(p, "Destinations").tap();
  await p
    .locator(".choice")
    .first()
    .getByText(/^[0-9,]+ km$/)
    .waitFor();
  await shot(p, "picker");
  await button(p, "Visit Halo").tap();
  await p.waitForSelector('[data-location="halo"]');
  await shot(p, "phone-halo");
  await p.touchscreen.tap(185, 418);
  await p.touchscreen.tap(185, 418);
  await p.waitForSelector('[data-view="inspect"]');
  await button(p, "Wide orbit").tap();
  await p.waitForSelector('[data-view="orbit"]');
} finally {
  await safari.close();
}
assert.deepEqual(errors, []);
await writeFile(
  out + "/measurements.json",
  JSON.stringify(report, null, 2) + "\n",
);
console.log(report);
