import { expect, test, type Page } from "@playwright/test";
const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const rendered = async (p: Page) => {
  await expect(p.locator("main")).toHaveAttribute("data-state", "ready", {
    timeout: 25000,
  });
};
const ready = async (p: Page, url = "/") => {
  await p.goto(url);
  await rendered(p);
};
const at = (p: Page, id: string, timeout = 25000) =>
  expect(p.locator("main")).toHaveAttribute("data-location", id, {
    timeout,
  });
async function visit(p: Page, name: string) {
  await btn(p, "Destinations").click();
  await btn(p, "Visit " + name).click();
}
test("first-person default, sphere picking, interrupted and completed continuous flight", async ({
  page: p,
}) => {
  // Software WebGL can take several wall-clock seconds per second of simulation.
  test.setTimeout(240000);
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.setViewportSize({ width: 1120, height: 700 });
  await ready(p);
  await expect(p.getByText(/tour|prototype avatar|field note/i)).toHaveCount(0);
  // The center of the ringed globe is below the projected DOM label.
  await p.mouse.click(820, 274);
  await expect(p.locator("main")).toHaveAttribute("data-flight", "halo");
  await btn(p, "Cancel").click();
  await at(p, "home");
  await btn(p, "Fly to Halo").click();
  await at(p, "halo", 180000);
  await expect(p).toHaveURL(/#\/world\/halo$/);
  await btn(p, "Ring pass").click();
  await btn(p, "Skip").click();
  await expect(btn(p, "Wide orbit")).toBeVisible();
  await visit(p, "Lyra");
  await p.keyboard.press("Escape");
  await expect(btn(p, "Wide orbit")).toBeVisible();
  await btn(p, "Home").click();
  await btn(p, "Skip").click();
  await at(p, "home");
  expect(errors).toEqual([]);
});
test("look, zoom, reset, labels, keyboard and reduced motion navigation", async ({
  page: p,
}) => {
  await p.emulateMedia({ reducedMotion: "reduce" });
  await ready(p);
  const marker = btn(p, "Fly to Ember");
  await expect(marker).toBeVisible();
  const before = (await marker.boundingBox())!;
  await p.mouse.move(510, 475);
  await p.mouse.down();
  await p.mouse.move(603, 475, { steps: 6 });
  await p.mouse.up();
  await expect
    .poll(async () => Math.abs((await marker.boundingBox())!.x - before.x))
    .toBeGreaterThan(20);
  await btn(p, "Home").click();
  await p.keyboard.press("l");
  await expect(marker).toHaveCount(0);
  await p.keyboard.press("d");
  await btn(p, "Visit Aster").press("Enter");
  await at(p, "aster");
  const altitude = p.getByText(/km altitude/);
  const a = await altitude.innerText();
  await p.keyboard.press("=");
  await expect(altitude).not.toHaveText(a);
  await btn(p, "Look around").click();
  await expect(btn(p, "Orbit planet")).toBeVisible();
  await btn(p, "Low orbit").click();
  await expect(btn(p, "Wide orbit")).toBeVisible();
  await p.keyboard.press("h");
  await btn(p, "Show controls").click();
  await visit(p, "Ember");
  await at(p, "ember");
  await p.goBack();
  await at(p, "aster");
});
test("a failed map can retry, and context loss offers a navigable simple view", async ({
  page: p,
}) => {
  await p.route("**/art/ice.webp", (r) => r.abort(), { times: 1 });
  await p.goto("/#/world/lyra");
  await btn(p, "Retry 3D").click();
  await expect(p.locator("main")).toHaveAttribute("data-state", "ready", {
    timeout: 25000,
  });
  await at(p, "lyra");
  await p
    .locator("canvas")
    .evaluate((c) =>
      (c as HTMLCanvasElement)
        .getContext("webgl2")!
        .getExtension("WEBGL_lose_context")!
        .loseContext(),
    );
  await btn(p, "Simple view").click();
  await btn(p, "Visit Ember").click();
  await at(p, "ember");
  await expect(p.locator("canvas")).toHaveCount(0);
});
test("narrow touch navigation, direct orbit, low pass and graphics-free startup", async ({
  browser,
}) => {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
  });
  await ready(p, "/#/world/aster");
  await btn(p, "Low orbit").tap();
  await expect(btn(p, "Wide orbit")).toBeVisible();
  await btn(p, "Home").tap();
  await btn(p, "Fly to Halo").tap();
  await at(p, "halo");
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  const maps: string[] = [];
  p.on("request", (r) => {
    if (r.url().includes("/art/") && !r.url().includes("-thumb"))
      maps.push(r.url());
  });
  await p.goto("/?view=simple#/world/lyra");
  await at(p, "lyra");
  await btn(p, "Visit Halo").tap();
  await at(p, "halo");
  expect(maps).toEqual([]);
  await p.close();
});

test("a separate host can add a moon, fly on its own clock, pick it and remove it", async ({
  page: p,
}) => {
  // Serve an empty host with no app, router, React or portfolio mounted.
  await p.route("**/engine-host.html", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<canvas style="width:480px;height:320px"></canvas>',
    }),
  );
  await p.goto("/engine-host.html");
  const result = await p.evaluate(async () => {
    const renderer = "/src/engine/engine.ts",
      config = "/src/engine/system.ts";
    const { SpaceEngine }: typeof import("../src/engine/engine") = await import(
      renderer
    );
    const { system }: typeof import("../src/engine/system") = await import(
      config
    );
    const canvas = document.querySelector("canvas")!;
    const signal = new AbortController().signal;
    const extended = structuredClone(system);
    extended.bodies.push({
      ...extended.bodies[2],
      id: "test-moon",
      name: "Moon",
      center: [90, 50, 130],
    });
    const arrivals: (string | null)[] = [];
    const e = await SpaceEngine.open(canvas, extended, signal, {
      arrived: (id) => arrivals.push(id),
    });
    let picked, moved;
    try {
      e.advance(0);
      const eye = e.camera.position.clone();
      e.travel("test-moon");
      e.advance(1);
      moved = eye.distanceTo(e.camera.position) > 0 && e.nav.active === null;
      e.advance(e.nav.trip!.path.duration);
      const r = canvas.getBoundingClientRect();
      picked = e.pick(r.left + r.width / 2, r.top + r.height / 2);
    } finally {
      e.dispose();
    }
    const original = await SpaceEngine.open(canvas, system, signal);
    try {
      original.advance(0);
      return {
        arrivals,
        moved,
        picked,
        removed: !original.scene.getObjectByName("test-moon"),
      };
    } finally {
      original.dispose();
    }
  });
  expect(result).toEqual({
    arrivals: ["test-moon"],
    moved: true,
    picked: "test-moon",
    removed: true,
  });
});

test("mixed planet layers use the normal picker, ring camera, links and removal", async ({
  page: p,
}) => {
  await p.emulateMedia({ reducedMotion: "reduce" });
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  // This journey opens three WebGL scenes, including a cold direct reload.
  test.setTimeout(120000);
  await ready(p, "/?system=lab");
  await visit(p, "Frost");
  await at(p, "frost");
  await expect(p).toHaveURL(/#\/world\/frost$/);
  await btn(p, "Ring pass").click();
  await expect(btn(p, "Wide orbit")).toBeVisible();
  await p.reload();
  await rendered(p);
  await at(p, "frost");
  await expect(btn(p, "Ring pass")).toBeVisible();
  await ready(p, "/#/world/frost");
  await at(p, "home");
  await btn(p, "Destinations").click();
  await expect(btn(p, "Visit Frost")).toHaveCount(0);
  expect(errors).toEqual([]);
});
