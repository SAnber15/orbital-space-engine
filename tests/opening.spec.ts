import { open3D } from "./open3D";
import { expect, test, type Page } from "@playwright/test";

const state = (p: Page, value: string) =>
  expect(p.locator("main")).toHaveAttribute("data-state", value, {
    timeout: 25000,
  });
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
async function holdMap(p: Page) {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await p.route(
    "**/art/**/ice.webp",
    async (route) => {
      await wait;
      await route.continue();
    },
    { times: 1 },
  );
  return release;
}

test("a slow deep link stays animated, then reveals the requested live orbit", async ({
  page: p,
}) => {
  const release = await holdMap(p);
  await open3D(p, "/#/world/lyra");
  const overlay = p.locator(".opening canvas");
  await expect(overlay).toHaveAttribute("data-phase", "hold");
  await expect(button(p, "Simple view")).toBeVisible();
  await expect(button(p, "Destinations")).toHaveCount(0);
  await p.keyboard.press("d");
  await p.keyboard.press("Home");
  await expect(p.locator("dialog")).not.toBeVisible();
  await expect(p).toHaveURL(/#\/world\/lyra$/);
  const before = await overlay.screenshot();
  await p.waitForTimeout(230);
  expect(before.equals(await overlay.screenshot())).toBe(false);
  release();
  await p.waitForFunction(
    () => document.querySelector('[data-phase="burst"]') !== null,
    undefined,
    { timeout: 25000 },
  );
  await state(p, "ready");
  await expect(overlay).toHaveCount(0);
  await expect(p.getByRole("heading", { name: "Lyra" })).toBeVisible();
  await button(p, "Destinations").click();
  await button(p, "Visit Ember").click();
  await button(p, "Skip").click();
  await expect(p).toHaveURL(/#\/world\/ember$/);
  await state(p, "ready");
});

test("touch Skip during loading still waits for a valid frame and allows fallback", async ({
  browser,
  baseURL,
}) => {
  const p = await browser.newPage({
    baseURL,
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  });
  try {
    const release = await holdMap(p);
    await open3D(p, "/#/world/aster");
    await button(p, "Skip").tap();
    await state(p, "loading");
    await expect(p.locator(".opening")).toHaveCount(0);
    await button(p, "Simple view").tap();
    release();
    await state(p, "simple");
    await expect(p.locator("canvas")).toHaveCount(0);
    await expect(p.getByRole("heading", { name: "Aster" })).toBeVisible();
  } finally {
    await p.close();
  }
});

test("keyboard Skip after the first draw preserves the deep link and reload replays", async ({
  page: p,
}) => {
  await open3D(p, "/#/world/halo");
  await expect(p.getByRole("status")).toHaveText("Entering universe…", {
    timeout: 20000,
  });
  await p.keyboard.press("Escape");
  await state(p, "ready");
  await expect(p).toHaveURL(/#\/world\/halo$/);
  await p.reload();
  await state(p, "opening");
  await p.keyboard.press("s");
  await state(p, "ready");
  await expect(p).toHaveURL(/#\/world\/halo$/);
});

test("enabling reduced motion mid-load removes the opening permanently for this visit", async ({
  page: p,
}) => {
  const release = await holdMap(p);
  await open3D(p, "/");
  await state(p, "opening");
  await p.emulateMedia({ reducedMotion: "reduce" });
  await state(p, "loading");
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await expect(p.locator(".opening")).toHaveCount(0);
  release();
  await state(p, "ready");
});

test("failure during a prolonged wait goes directly to recovery", async ({
  page: p,
}) => {
  let reject!: () => void;
  const wait = new Promise<void>((resolve) => {
    reject = resolve;
  });
  await p.route("**/art/**/ice.webp", async (route) => {
    await wait;
    await route.abort();
  });
  await open3D(p, "/");
  await expect(p.locator(".opening canvas")).toHaveAttribute(
    "data-phase",
    "hold",
  );
  reject();
  await state(p, "failed");
  await expect(button(p, "Retry 3D")).toBeVisible();
  await expect(p.locator(".opening")).toHaveCount(0);
  await button(p, "Simple view").click();
  await state(p, "simple");
});

test("a missing effect canvas leaves the independent 3D view usable", async ({
  page: p,
}) => {
  await p.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value: function (this: HTMLCanvasElement, ...args: unknown[]) {
        if (this.closest(".opening") && args[0] === "2d") return null;
        return Reflect.apply(original, this, args);
      },
    });
  });
  const release = await holdMap(p);
  await open3D(p, "/");
  await state(p, "loading");
  await expect(button(p, "Simple view")).toBeVisible();
  release();
  await state(p, "ready");
  await expect(button(p, "Destinations")).toBeVisible();
});

test("skipping the live expansion restores the added world and its navigation", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 760, height: 540 });
  await open3D(p, "/?system=lab#/world/frost");
  await p.waitForFunction(
    () => !!document.querySelector('[data-phase="burst"]'),
    undefined,
    { timeout: 25000 },
  );
  await p.waitForSelector("canvas[data-expansion]");
  await p.waitForTimeout(550);
  await expect(button(p, "Destinations")).toHaveCount(0);
  await p.keyboard.press("Escape");
  await state(p, "ready");
  await expect(p.getByRole("heading", { name: "Frost" })).toBeVisible();
  await expect(button(p, "Ring pass")).toBeVisible();
  await expect(p.locator("canvas[data-expansion]")).toHaveCount(0);
  await expect(p.locator("canvas")).toHaveCSS("transform", "none");
  await p.keyboard.press("d");
  await button(p, "Visit Ember").press("Enter");
  await expect(button(p, "Skip")).toBeVisible();
  await p.keyboard.press("s");
  await expect(p).toHaveURL(/#\/world\/ember$/);
});

test("switching to reduced motion during the expansion restores the linked scene", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 390, height: 844 });
  await open3D(p, "/#/world/halo");
  await p.waitForFunction(
    () => !!document.querySelector('[data-phase="burst"]'),
    undefined,
    { timeout: 25000 },
  );
  await p.emulateMedia({ reducedMotion: "reduce" });
  await state(p, "ready");
  await expect(p.locator(".opening")).toHaveCount(0);
  await expect(button(p, "Ring pass")).toBeVisible();
  await button(p, "Ring pass").click();
  await expect(button(p, "Wide orbit")).toBeVisible();
});

test("the flare waits for GPU completion, even after every map loads", async ({
  page: p,
}) => {
  await p.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const wait = proto.clientWaitSync;
    proto.clientWaitSync = function (...args) {
      const result = wait.apply(this, args);
      if (!document.body.dataset.releaseGpu) {
        document.body.dataset.waitingGpu = "true";
        return this.TIMEOUT_EXPIRED;
      }
      return result;
    };
  });
  await open3D(p, "/#/world/ember");
  await expect(p.locator("body")).toHaveAttribute("data-waiting-gpu", "true");
  await expect(p.locator(".opening canvas")).toHaveAttribute(
    "data-phase",
    "hold",
  );
  await expect(p.getByRole("status")).toHaveText("Loading universe…");
  await button(p, "Skip").click();
  await state(p, "loading");
  await p.evaluate(() => {
    document.body.dataset.releaseGpu = "yes";
  });
  await state(p, "ready");
  await expect(p.getByRole("heading", { name: "Ember" })).toBeVisible();
});

test("a failed GPU fence allows a clean retry", async ({ page: p }) => {
  await p.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const wait = proto.clientWaitSync;
    proto.clientWaitSync = function () {
      proto.clientWaitSync = wait;
      return this.WAIT_FAILED;
    };
  });
  await open3D(p, "/");
  await state(p, "failed");
  await button(p, "Retry 3D").click();
  await state(p, "ready");
});

test("the first HTML, charge, reveal and interactive view keep one brand position", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 390, height: 844 });
  let start!: () => void;
  const gate = new Promise<void>((resolve) => {
    start = resolve;
  });
  await p.route("**/src/main.tsx*", async (route) => {
    await gate;
    await route.continue();
  });
  const release = await holdMap(p);
  await p.goto("/?quality=low", { waitUntil: "commit" });
  const brand = p.locator(".brand");
  const message = p.getByRole("status");
  await expect(p.locator(".first .brand")).toBeVisible();
  await expect(message).toHaveText("Loading universe…");
  const initial = await brand.boundingBox();
  start();
  await state(p, "opening");
  await expect(brand).toBeDisabled();
  await expect(message).toBeVisible();
  expect(await brand.boundingBox()).toEqual(initial);
  release();
  await expect(message).toHaveText("Entering universe…", { timeout: 25000 });
  const scene = p.locator('canvas[data-expansion="composite"]');
  await expect(scene).toBeVisible({ timeout: 25000 });
  await expect(scene).toHaveCSS("mask-image", "none");
  const box = (await scene.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(390);
  expect(box.height).toBeGreaterThanOrEqual(844);
  expect(await brand.boundingBox()).toEqual(initial);
  await expect(message).toHaveCSS("opacity", "0");
  await state(p, "ready");
  expect(await brand.boundingBox()).toEqual(initial);
  await expect(brand).toBeEnabled();
  await expect(p.locator("canvas")).toHaveCSS("opacity", "1");
  await expect(p.locator("canvas")).toHaveCSS("transform", "none");
});

test("slow completed draws lower resolution and gate the flash on the replacement frame", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 400, height: 700 });
  await p.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const original = proto.clientWaitSync;
    const seen = new Map<WebGLSync, number>();
    proto.clientWaitSync = function (sync, flags, timeout) {
      const now = performance.now();
      if (!seen.has(sync)) seen.set(sync, now);
      if (now - seen.get(sync)! < 115) return this.TIMEOUT_EXPIRED;
      if (
        this.canvas.width === 200 &&
        !document.body.dataset.releaseReplacement
      ) {
        document.body.dataset.replacement = "pending";
        return this.TIMEOUT_EXPIRED;
      }
      return original.call(this, sync, flags, timeout);
    };
  });
  await p.goto("/?quality=low");
  await expect(p.locator("body")).toHaveAttribute(
    "data-replacement",
    "pending",
    { timeout: 25000 },
  );
  await expect(p.locator(".opening canvas")).toHaveAttribute(
    "data-phase",
    "hold",
  );
  await p.evaluate(() => {
    document.body.dataset.releaseReplacement = "yes";
  });
  const canvas = p.locator('canvas[data-expansion="composite"]');
  await expect(canvas).toHaveAttribute("width", "200");
  await button(p, "Skip").click();
  await state(p, "ready");
  await expect(p.locator("canvas")).toHaveCSS("mask-image", "none");
});

test("host copy and the optional visual status come from the first HTML", async ({
  page: p,
}) => {
  await p.route("**/?quality=low", async (route) => {
    const response = await route.fetch();
    const body = (await response.text())
      .replace('class="opening-status"', 'hidden class="opening-status"')
      .replace("Loading universe…", "Preparing orbit")
      .replace("Entering universe…", "Welcome aboard");
    await route.fulfill({ response, body });
  });
  const release = await holdMap(p);
  await p.goto("/?quality=low");
  await state(p, "opening");
  const message = p.getByRole("status");
  await expect(message).toHaveText("Preparing orbit");
  await expect(message).toHaveCSS("clip-path", "inset(50%)");
  release();
  await expect(message).toHaveText("Welcome aboard", { timeout: 25000 });
  await button(p, "Skip").click();
  await state(p, "ready");
});
