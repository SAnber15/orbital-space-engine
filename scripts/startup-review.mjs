// Run after npm run build. Separate profiles avoid sharing a browser cache.
// CPU/network emulation does not reproduce the GPU or memory of a phone.
import { chromium } from "@playwright/test";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4192, strictPort: true },
});
try {
  for (const constrained of [false, true]) {
    const browser = await chromium.launch({
      channel: process.env.PW_CHANNEL || undefined,
      args: ["--disable-gpu-shader-disk-cache"],
    });
    try {
      const viewport = constrained
        ? { width: 390, height: 844 }
        : { width: 1440, height: 900 };
      const page = await browser.newPage({
        viewport,
        deviceScaleFactor: constrained ? 2 : 1,
        hasTouch: constrained,
        isMobile: constrained,
      });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
      if (constrained) {
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        await cdp.send("Network.emulateNetworkConditions", {
          offline: false,
          latency: 100,
          downloadThroughput: 375000,
          uploadThroughput: 125000,
        });
        await cdp.send("Emulation.setHardwareConcurrencyOverride", {
          hardwareConcurrency: 2,
        });
      }
      await page.addInitScript(() => {
        let last, phase;
        const timeline = [],
          worst = {};
        window.report = { timeline, worst };
        function tick(t) {
          const next =
            document.querySelector("[data-phase]")?.dataset.phase ||
            document.querySelector("main")?.dataset.state;
          if (phase)
            worst[phase] = Math.max(worst[phase] || 0, Math.round(t - last));
          if (next && phase !== next) timeline.push([next, Math.round(t)]);
          last = t;
          phase = next;
          requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      });
      await page.goto(server.resolvedUrls.local[0]);
      await page.waitForSelector('main[data-state="ready"]', {
        timeout: 65000,
      });
      await page.waitForTimeout(1200);
      const report = await page.evaluate(() => {
        const canvas = document.querySelector("canvas"),
          gl = canvas.getContext("webgl2"),
          ext = gl.getExtension("WEBGL_debug_renderer_info");
        return {
          ...window.report,
          profile: canvas.dataset.quality,
          buffer: [canvas.width, canvas.height],
          gpu: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
          bytes: performance
            .getEntriesByType("resource")
            .reduce((n, r) => n + r.transferSize, 0),
        };
      });
      assert.deepEqual(errors, []);
      assert.ok(report.timeline.some(([phase]) => phase === "burst"));
      if (constrained) assert.equal(report.profile, "low");
      console.log(
        JSON.stringify(
          { browser: browser.version(), viewport, constrained, ...report },
          null,
          2,
        ),
      );
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
