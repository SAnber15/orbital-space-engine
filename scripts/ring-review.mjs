// Run against npm run dev. Set FFMPEG to a VP9-capable executable to
// also encode a fixed-step WebM. No encoder is needed by the explorer.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
const out = process.env.REVIEW_DIR || "docs/rings";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL || undefined,
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
  });
  await page.goto(
    (process.env.BASE_URL || "http://127.0.0.1:5173/") + "?view=simple",
  );
  await page.evaluate(async () => {
    const { SpaceEngine, system } = await import("/src/engine/index.ts");
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%";
    document.body.append(canvas);
    const e = await SpaceEngine.open(
      canvas,
      system,
      new AbortController().signal,
    );
    e.snap("halo");
    e.nav.rotate(0, 0);
    const body = e.scene.getObjectByName("halo"),
      belt = body.getObjectByName("Ring volume");
    const up = body.position
      .clone()
      .set(0, 1, 0)
      .applyQuaternion(belt.parent.quaternion);
    const start = e.nav.pose.eye.clone().sub(body.position),
      rotation = e.nav.pose.rotation.clone();
    const axis = start.clone().cross(up).normalize(),
      latitude = Math.asin(start.clone().normalize().dot(up));
    function tilt(angle) {
      const turn = rotation.clone().setFromAxisAngle(axis, angle - latitude);
      e.nav.pose.eye.copy(start).applyQuaternion(turn).add(body.position);
      e.nav.pose.rotation.copy(rotation).premultiply(turn);
    }
    const image = () => canvas.toDataURL("image/jpeg", 0.95).split(",")[1];
    window.review = {
      still(name) {
        e.setReduced(true);
        e.snap("halo");
        if (name === "edge") tilt(0);
        if (name === "pass" || name === "close") e.nav.snap("halo", true);
        if (name === "close") e.nav.zoom(-9);
        e.invalidate();
        e.advance(0);
        return image();
      },
      frame(i) {
        if (!i) {
          e.setReduced(false);
          e.snap("halo");
          e.nav.rotate(0, 0);
        }
        // Script the initial tilt to cross the exact midplane. From that
        // point the explorer's normal Ring pass flight and idle drift run.
        if (i <= 120)
          tilt(
            latitude +
              (-0.045 - latitude) * (0.5 - 0.5 * Math.cos((Math.PI * i) / 120)),
          );
        if (i === 121) e.travel("halo", true);
        e.advance(1 / 30);
        return image();
      },
    };
  });
  for (const name of ["wide", "edge", "pass", "close"]) {
    const data = await page.evaluate((n) => window.review.still(n), name);
    await writeFile(out + "/" + name + ".jpg", Buffer.from(data, "base64"));
  }
  if (process.env.FFMPEG) {
    const encoder = spawn(
      process.env.FFMPEG,
      [
        "-loglevel",
        "error",
        "-y",
        "-f",
        "image2pipe",
        "-framerate",
        "30",
        "-c:v",
        "mjpeg",
        "-i",
        "pipe:0",
        "-c:v",
        "libvpx-vp9",
        "-threads",
        "4",
        "-speed",
        "4",
        "-pix_fmt",
        "yuv420p",
        "-b:v",
        "0",
        "-crf",
        "30",
        out + "/pass.webm",
      ],
      { stdio: ["pipe", "ignore", "inherit"] },
    );
    const done = once(encoder, "close");
    for (let i = 0; i < 300; i++) {
      const data = await page.evaluate((n) => window.review.frame(n), i);
      if (!encoder.stdin.write(Buffer.from(data, "base64")))
        await once(encoder.stdin, "drain");
    }
    encoder.stdin.end();
    if ((await done)[0] !== 0) throw Error("Ring pass encoding failed");
  }
  console.log("Captured", out, "with Chromium", browser.version());
} finally {
  await browser.close();
}
