// Run against the optimized local preview. Output stays outside the saved gallery.
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const base = process.env.BASE_URL || "http://127.0.0.1:4173/";
const out = process.env.CAPTURE_DIR || "test-results/opening";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL || "chrome",
});
const results = [];
async function visit(
  name,
  delay,
  narrow = false,
  capture = false,
  record = false,
) {
  const viewport = narrow
    ? { width: 390, height: 844 }
    : { width: 1280, height: 800 };
  const context = await browser.newContext({
    viewport,
    isMobile: narrow,
    hasTouch: narrow,
    deviceScaleFactor: narrow ? 2 : 1,
    reducedMotion: "no-preference",
    recordVideo: record ? { dir: out, size: viewport } : undefined,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (delay)
    await page.route("**/art/ice.webp", async (r) => {
      await new Promise((resolve) => setTimeout(resolve, delay));
      await r.continue();
    });
  await page.addInitScript(() => {
    const marks = {};
    window.openingMarks = marks;
    new MutationObserver(() => {
      const phase = document.querySelector("[data-phase]")?.dataset.phase;
      const mark = (k) => {
        marks[k] ??= Math.round(performance.now());
      };
      if (phase) mark(phase);
      const mode = document.querySelector("canvas[data-expansion]")?.dataset
        .expansion;
      if (mode) window.openingMode = mode;
      if (
        document.querySelector(".opening-status")?.textContent ===
        "Entering the star system"
      )
        mark("firstDraw");
      if (document.querySelector("main[data-state=ready]")) mark("controls");
    }).observe(document, {
      attributes: true,
      attributeFilter: ["data-state", "data-phase", "data-expansion"],
      characterData: true,
      childList: true,
      subtree: true,
    });
  });
  await page.goto(base + (narrow ? "#/world/lyra" : ""));
  const shot = (label) =>
    page.screenshot({
      path: out + "/" + label + (narrow ? "-narrow" : "") + ".jpg",
      quality: 93,
      scale: "css",
    });
  if (capture) {
    await page.waitForSelector('[data-phase="seed"]');
    await shot("seed");
    await page.waitForSelector('[data-phase="charge"]');
    await page.waitForTimeout(2450);
    await shot("charge");
    if (delay > 5000) {
      await page.waitForSelector('[data-phase="hold"]');
      await shot("hold");
    }
    await page.waitForFunction(
      () => document.querySelector('[data-phase="burst"]') !== null,
    );
    await page.waitForTimeout(52);
    await shot("burst");
    await page.waitForTimeout(520);
    await shot("emerge");
    await page.waitForTimeout(640);
    await shot("reveal");
    await page.waitForTimeout(780);
    await shot("approach");
  }
  await page.waitForSelector("main[data-state=ready]");
  await page.waitForTimeout(800);
  if (capture) await shot("orbit");
  const ms = await page.evaluate(() => window.openingMarks);
  assert.ok(
    ms.collapse >= ms.firstDraw &&
      ms.collapse - ms.seed >= 4950 &&
      ms.controls > ms.burst,
  );
  if (delay > 5000) assert.ok(ms.hold < ms.firstDraw);
  assert.deepEqual(errors, []);
  const mode = await page.evaluate(() => window.openingMode);
  assert.ok(mode === "scene" || mode === "composite");
  const result = {
    mode,
    name,
    viewport,
    dpr: narrow ? 2 : 1,
    delayOneMapMs: delay,
    capture,
    record,
    ms,
  };
  console.log(result);
  results.push(result);
  const video = page.video();
  await context.close();
  if (video) {
    await video.saveAs(out + "/opening.webm");
    await video.delete();
  }
}
try {
  await visit("local", 0);
  await visit("near five seconds", 4050);
  await visit("extended", 9000);
  await visit("desktop stills", 0, false, true);
  await visit("portrait stills", 9000, true, true);
  await visit("recording", 0, false, false, true);
  await writeFile(
    out + "/timing.json",
    JSON.stringify({ browser: browser.version(), results }, null, 2) + "\n",
  );
} finally {
  await browser.close();
}
