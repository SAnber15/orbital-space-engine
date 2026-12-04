// Capture the two sample moons from the live engine with other objects hidden.
// Run against npm run dev. These thumbnails are only used by the explorer.
import { chromium } from "@playwright/test";
import { writeFile } from "node:fs/promises";
const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL || undefined,
});
try {
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:5173/?view=simple");
  const frames = await page.evaluate(async () => {
    const { SpaceEngine, system } = await import("/src/engine/index.ts");
    const canvas = document.createElement("canvas");
    const engine = await SpaceEngine.open(
      canvas,
      system,
      new AbortController().signal,
    );
    try {
      engine.resize(384, 384, 1);
      const frames = [];
      for (const id of ["selene", "rime"]) {
        engine.snap(id);
        for (const root of engine.scene.children)
          root.visible = root.name === id;
        engine.advance(0);
        // Leave the background transparent around the 80% disk. Allow a
        // small margin at the limb for the displaced terrain.
        const icon = document.createElement("canvas");
        icon.width = icon.height = 384;
        const ctx = icon.getContext("2d");
        ctx.beginPath();
        ctx.arc(192, 192, 158, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(canvas, 0, 0);
        frames.push([id, icon.toDataURL("image/webp", 0.93).split(",")[1]]);
      }
      return frames;
    } finally {
      engine.dispose();
    }
  });
  for (const [id, frame] of frames)
    await writeFile(
      "public/art/" + id + "-thumb.webp",
      Buffer.from(frame, "base64"),
    );
} finally {
  await browser.close();
}
