import { open3D } from "./open3D";
import { expect, test, type Page } from "@playwright/test";
const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const rendered = async (p: Page) => {
  await expect(p.locator("main")).toHaveAttribute("data-state", "ready", {
    timeout: 25000,
  });
};
const ready = async (p: Page, url = "/") => {
  await open3D(p, url);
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
  await p.route("**/art/**/ice.webp", (r) => r.abort(), { times: 1 });
  await open3D(p, "/#/world/lyra");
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
  const edge = p.getByRole("button", { name: /^Fly to Lyra/ });
  await expect(edge).toHaveClass(/edge/);
  await edge.tap();
  await at(p, "lyra");
  await expect(p.locator(".lit")).toHaveCount(0);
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
  // Serve an empty host with no app, router or React mounted.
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

test("inspect a different world from Home, cancel or skip, then return to wide orbit", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 1120, height: 700 });
  await ready(p);
  const main = p.locator("main");
  await p.mouse.dblclick(814, 284);
  await expect(main).toHaveAttribute("data-flight", "halo");
  await p.keyboard.press("Escape");
  await at(p, "home");
  await expect(p).not.toHaveURL(/world/);
  await p.mouse.dblclick(814, 284);
  await btn(p, "Skip").click();
  await expect(main).toHaveAttribute("data-view", "inspect");
  await expect(p).toHaveURL(/#\/world\/halo$/);
  await btn(p, "Wide orbit").click();
  await p.keyboard.press("s");
  await expect(main).toHaveAttribute("data-view", "orbit");
  await p.keyboard.press("i");
  await expect(main).toHaveAttribute("data-flight", "halo");
  await p.emulateMedia({ reducedMotion: "reduce" });
  await expect(main).toHaveAttribute("data-view", "inspect");
  await p.goBack();
  await at(p, "home");
  await expect(main).toHaveAttribute("data-view", "look");
});

test("touch inspection, moon links, recenter and simple view share the catalog", async ({
  browser,
}) => {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
  });
  try {
    await ready(p, "/#/world/selene");
    await expect(p.getByText("Moon of Aster", { exact: true })).toBeVisible();
    await p.touchscreen.tap(234, 410);
    await p.touchscreen.tap(234, 410);
    await expect(p.locator("main")).toHaveAttribute("data-view", "inspect");
    await btn(p, "Destinations").tap();
    await expect(btn(p, "Selene Recenter")).toHaveAccessibleDescription(
      /Moon of Aster · 3,060 km across/,
    );
    // The thumbnail is part of the same large touch target as the name.
    const row = p.locator(".choice").filter({ has: btn(p, "Selene Recenter") });
    const box = (await row.boundingBox())!;
    await p.touchscreen.tap(box.x + 32, box.y + box.height / 2);
    await expect(p.locator("main")).toHaveAttribute("data-view", "orbit");
    await visit(p, "Rime");
    await at(p, "rime");
    await expect(p).toHaveURL(/#\/world\/rime$/);
    await p.goto("/?view=simple#/world/rime");
    await expect(p.getByRole("img", { name: "Rime" })).toBeVisible();
    await expect(p.locator(".still")).toHaveJSProperty("naturalWidth", 384);
    await p.keyboard.press("d");
    const entry = p
      .getByRole("dialog")
      .getByRole("button", { name: "Visit Rime" });
    await expect(entry).toHaveAccessibleDescription(/Moon of Halo/);
    const detailId = await entry.getAttribute("aria-describedby");
    await expect(p.locator('[id="' + detailId + '"]')).toHaveCount(1);
    await p.keyboard.press("Escape");
  } finally {
    await p.close();
  }
});

test("a host can tune both clocks and inspect the exact off-center direction it picked", async ({
  page: p,
}) => {
  await p.goto("/?view=simple");
  const result = await p.evaluate(async () => {
    const modulePath = "/src/engine/index.ts";
    const { SpaceEngine, system }: typeof import("../src/engine") =
      await import(modulePath);
    const canvas = document.createElement("canvas");
    canvas.style.cssText =
      "position:fixed;left:0;top:0;width:480px;height:320px";
    document.body.append(canvas);
    const e = await SpaceEngine.open(
      canvas,
      system,
      new AbortController().signal,
      {},
      { travel: { transferSeconds: 1.8, localSeconds: 0.8 } },
    );
    try {
      e.snap("aster");
      e.advance(0);
      e.snap("selene");
      const beforePaint = e.surfaceAt(240, 160)?.id;
      e.travel("ember");
      const transfer = e.nav.trip!.path.duration;
      e.advance(transfer);
      const hit = e.surfaceAt(292, 149)!;
      e.inspect(hit.id, hit.direction);
      const local = e.nav.trip!.path.duration;
      e.advance(local);
      const center = e.surfaceAt(240, 160)!;
      e.advance(2);
      return {
        transfer,
        local,
        beforePaint,
        id: center.id,
        error: hit.direction.angleTo(center.direction),
        held: center.direction.angleTo(e.surfaceAt(240, 160)!.direction),
      };
    } finally {
      e.dispose();
      canvas.remove();
    }
  });
  expect(result).toMatchObject({
    transfer: 1.8,
    local: 0.8,
    beforePaint: "selene",
    id: "ember",
  });
  expect(result.error).toBeLessThan(1e-6);
  expect(result.held).toBeLessThan(1e-6);
});

test("Home can pull back, orbit and reset while free look keeps orbital distance controls", async ({
  page: p,
}) => {
  await p.emulateMedia({ reducedMotion: "reduce" });
  await ready(p);
  await p.setViewportSize({ width: 850, height: 720 });
  const hint = await p.locator(".hint").boundingBox();
  const tools = await p.locator(".tools").boundingBox();
  expect(hint!.y + hint!.height).toBeLessThan(tools!.y);
  const range = async () => {
    await btn(p, "Destinations").click();
    const text = await btn(p, "Visit Aster").getAttribute("aria-describedby");
    const row = p.locator('[id="' + text + '"] small').last();
    await expect(row).toHaveText(/km$/);
    const distance = await row.innerText();
    await btn(p, "Close").click();
    return distance;
  };
  const start = await range();
  for (let i = 0; i < 12; i++) await p.keyboard.press("-");
  expect(await range()).not.toBe(start);
  await expect(btn(p, "Orbit planet")).toHaveCount(0);
  await p.keyboard.press("o");
  await expect(p.locator("main")).toHaveAttribute("data-view", "orbit");
  await expect(btn(p, "Look around")).toHaveCount(0);
  await p.keyboard.press("ArrowLeft");
  await p.keyboard.press("o");
  await btn(p, "Home").click();
  expect(await range()).toBe(start);
  await visit(p, "Aster");
  await at(p, "aster");
  const altitude = p.getByText(/km altitude/);
  const wide = await altitude.innerText();
  await btn(p, "Look around").click();
  await p.keyboard.press("-");
  await expect(altitude).not.toHaveText(wide);
});

test("one label stays at the edge with range and returns to its world", async ({
  page: p,
}) => {
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.setViewportSize({ width: 1120, height: 700 });
  await ready(p);
  const lyra = p.getByRole("button", { name: /^Fly to Lyra/ });
  await expect(lyra).toHaveClass(/edge/);
  await expect(lyra.locator("small")).toHaveText(/km$/);
  await expect(lyra).toHaveAccessibleName(/^Fly to Lyra [\d,]+ km$/);
  await expect(lyra).toHaveAccessibleDescription(/Outside view, left/);
  const glyph = lyra.locator("svg");
  const original = await glyph.elementHandle();
  await expect(glyph).toBeVisible();
  await expect(glyph.locator("circle")).toHaveAttribute("r", "0");
  const outline = glyph.locator("path");
  await expect(outline).toHaveCSS("fill", "none");
  await expect(outline).toHaveAttribute("stroke-width", "1.3");
  // The closed outline passes through the tip, both wings and the rear
  // notch, leaving the center clear even at the small marker size.
  expect(
    await outline.evaluate((el) => {
      const path = el as SVGPathElement;
      return [
        [7.6, 0],
        [-6.3, -6.1],
        [-3.2, 0],
        [-6.3, 6.1],
        [0, 0],
      ].map(([x, y]) => path.isPointInStroke(new DOMPoint(x, y)));
    }),
  ).toEqual([true, true, true, true, false]);
  const arrow = await glyph.locator("path").getAttribute("d");
  // Lyra is to the left. The pointer follows its camera bearing.
  expect(
    await glyph.evaluate(
      (el) => new DOMMatrix(getComputedStyle(el).transform).a,
    ),
  ).toBeLessThan(-0.9);
  await expect(lyra).toHaveCSS("background-image", "none");
  const appearance = () =>
    lyra.evaluate((button) => {
      const name = getComputedStyle(button.querySelector("span")!);
      return [name.font, name.color];
    });
  const pinned = await appearance();
  const range = await lyra.locator("small").boundingBox();
  const icon = await glyph.boundingBox();
  expect(range!.y).toBeGreaterThan(icon!.y + icon!.height);
  for (let i = 0; i < 9; i++) await p.keyboard.press("Shift+ArrowLeft");
  await expect(lyra).toBeVisible();
  await expect(lyra).not.toHaveClass(/edge/);
  await expect(lyra.locator("small")).toBeHidden();
  await expect(glyph.locator("circle")).toHaveAttribute("r", "2");
  expect(await glyph.locator("path").getAttribute("d")).not.toEqual(arrow);
  expect(await appearance()).toEqual(pinned);
  expect(
    await lyra.evaluate(
      (button, node) => button.querySelector("svg") === node,
      original,
    ),
  ).toBe(true);
  await expect(lyra).toHaveAccessibleName("Fly to Lyra");
  await original.dispose();
  await btn(p, "Home").click();
  await expect(lyra).toHaveClass(/edge/);
  await p.keyboard.press("l");
  await expect(lyra).toHaveCount(0);
  await p.keyboard.press("l");
  await lyra.click();
  await at(p, "lyra");
  await btn(p, "Look around").click();
  for (let i = 0; i < 8; i++) await p.keyboard.press("Shift+ArrowRight");
  const recenter = p.getByRole("button", { name: /^Recenter Lyra/ });
  await expect(recenter).toHaveClass(/edge/);
  await recenter.click();
  await expect(p.locator("main")).toHaveAttribute("data-view", "orbit");
});

test("the globe, rings, label and keyboard focus share one highlight", async ({
  page: p,
}) => {
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.setViewportSize({ width: 1120, height: 700 });
  await ready(p);
  const halo = btn(p, "Fly to Halo"),
    canvas = p.locator("canvas"),
    lit = p.locator(".lit");
  // Center of the disk, then the exposed ring to its left.
  for (const [x, y] of [
    [820, 274],
    [655, 307],
  ]) {
    await p.mouse.move(x, y);
    await expect(halo).toHaveClass(/lit/);
    await expect(canvas).toHaveCSS("cursor", "pointer");
  }
  await halo.locator("span").hover();
  await expect(halo).toHaveClass(/lit/);
  await expect(lit).toHaveCount(1);
  await p.mouse.move(560, 20);
  await expect(lit).toHaveCount(0);
  await canvas.focus();
  await p.keyboard.press("Tab");
  await expect(lit).toBeFocused();
  await p.keyboard.press("Tab");
  await expect(lit).toHaveCount(1);
  await expect(lit).toBeFocused();
  await p.mouse.move(820, 274);
  await p.mouse.down();
  await expect(lit).toHaveCount(0);
  await p.mouse.move(600, 265, { steps: 3 });
  await p.mouse.up();
  await p.keyboard.press("h");
  await expect(lit).toHaveCount(0);
  await expect(canvas).not.toHaveClass(/over-body/);
  await p.keyboard.press("h");
  await visit(p, "Aster");
  await at(p, "aster");
  await p.mouse.move(560, 350);
  await expect(p.locator("h1")).toHaveClass(/lit/);
  await btn(p, "Destinations").click();
  await expect(lit).toHaveCount(0);
});

test("the marker retraces an interrupted morph and respects reduced motion", async ({
  page: p,
}) => {
  await p.goto("/?view=simple");
  const frames = await p.evaluate(async () => {
    const path = "/src/explorer/markerIcon.ts";
    const { updateMarkerIcon }: typeof import("../src/explorer/markerIcon") =
      await import(path);
    const label = document.createElement("button");
    label.innerHTML = "<svg><path/><circle/></svg>";
    const sample = (time: number, bearing?: number, reduced = false) => {
      updateMarkerIcon(label, bearing, time, reduced);
      return {
        outline: label.querySelector("path")!.getAttribute("d"),
        radius: Number(label.querySelector("circle")!.getAttribute("r")),
      };
    };
    return [
      sample(0),
      sample(1000, 0),
      sample(1055, 0),
      sample(1110, 0),
      sample(1110),
      sample(1165),
      sample(1220),
      sample(1220, 0, true),
      sample(1220, undefined, true),
    ];
  });
  const [circle, start, quarter, half, reverse, back, closed, arrow, instant] =
    frames;
  expect(start).toEqual(circle);
  expect(circle.radius).toBe(2);
  expect(quarter.radius).toBeLessThan(circle.radius);
  expect(half.radius).toBeLessThan(quarter.radius);
  expect(half.radius).toBeGreaterThan(arrow.radius);
  expect(arrow.radius).toBe(0);
  expect(half.outline).not.toEqual(circle.outline);
  expect(half.outline).not.toEqual(arrow.outline);
  expect(reverse).toEqual(half);
  expect(back).toEqual(quarter);
  expect(closed).toEqual(circle);
  expect(instant).toEqual(circle);
});

test("a hidden world stays selectable at the blocking limb and the full-screen edge", async ({
  page: p,
}) => {
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.setViewportSize({ width: 1120, height: 700 });
  await ready(p, "/#/world/selene");
  const aster = p.locator('button[data-body="aster"]');
  // At arrival a sliver is still visible, but the center is behind Selene.
  await expect(aster).toHaveClass(/obstructed/);
  await p.keyboard.press("Shift+ArrowRight");
  await expect(aster).not.toHaveClass(/obstructed/);
  await p.keyboard.press("Shift+ArrowLeft");
  await expect(aster).toHaveClass(/obstructed/);
  await expect(aster).not.toHaveClass(/edge/);
  await expect(aster).toHaveAttribute("title", "Behind Selene");
  await expect(aster).toHaveAccessibleDescription(/Behind Selene/);
  await expect(aster.locator("small")).toHaveText(/km$/);
  await expect(aster.locator("path")).toHaveCSS(
    "stroke-dasharray",
    /3\.4.*2\.6/,
  );
  // Selene is centered and spans 80% of the shorter viewport axis.
  const bounds = await aster.boundingBox();
  expect(
    Math.hypot(bounds!.x + 23 - 560, bounds!.y + 23 - 350),
  ).toBeGreaterThan(280);
  await p.keyboard.press("Shift+ArrowRight");
  await expect(aster).not.toHaveClass(/obstructed/);
  await expect(aster.locator("small")).toBeHidden();
  await p.keyboard.press("Shift+ArrowLeft");
  await p.keyboard.press("Shift+ArrowLeft");
  // Keep the sightline fixed so the close-up still fills the frame.
  // Orbital zoom now tilts toward the horizon on descent.
  await btn(p, "Look around").click();
  for (let i = 0; i < 15; i++) await p.keyboard.press("=");
  await expect(aster).toHaveClass(/obstructed/);
  await expect(aster).toHaveClass(/edge/);
  await aster.press("Enter");
  await at(p, "aster");
});

test("crowded touch labels clear the foreground and still fly to a hidden world", async ({
  browser,
}) => {
  const p = await browser.newPage({
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
  });
  try {
    await ready(p, "/#/world/rime");
    for (let i = 0; i < 3; i++) await p.keyboard.press("Shift+ArrowLeft");
    const blocked = p.locator(".target.obstructed");
    await expect(blocked).toHaveCount(3);
    await expect(p.locator('button[data-body="lyra"]')).not.toHaveClass(
      /obstructed/,
    );
    await expect(p.locator(".target:visible")).toHaveCount(6);
    // Rime fills 80% of the short axis. Check the actual name, range and
    // icon bounds rather than the invisible padding of the touch button.
    for (const node of await blocked.locator("span,small,svg").all()) {
      const r = (await node.boundingBox())!;
      const dx = Math.max(0, r.x - 160, 160 - r.x - r.width);
      const dy = Math.max(0, r.y - 284, 284 - r.y - r.height);
      expect(Math.hypot(dx, dy)).toBeGreaterThan(128);
    }
    await p.locator('button[data-body="ember"]').tap();
    await at(p, "ember");
    await expect(p.locator('button[data-body="ember"]')).not.toHaveClass(
      /obstructed/,
    );
  } finally {
    await p.close();
  }
});

test("the destination index flies directly to a landmark and arrows stay local to its planet", async ({
  page: p,
}) => {
  await p.emulateMedia({ reducedMotion: "reduce" });
  await ready(p);
  const sites = p.locator("button[data-landmark]:visible");
  await expect(sites).toHaveCount(0);
  await btn(p, "Destinations").click();
  await p.locator("dialog summary").press("Enter");
  await p.getByRole("button", { name: /^Umbra Basin/ }).press("Enter");
  await at(p, "ember");
  await expect(p.locator("h1")).toHaveText("Umbra Basin");
  await expect(sites).toHaveCount(3);
  await btn(p, "Wide orbit").click();
  const far = p.locator('[data-landmark="umbra"]');
  await expect(far).toHaveClass(/obstructed/);
  await expect(far).toHaveAccessibleDescription(/Beyond the horizon of Ember/);
  await far.click();
  await expect(far).toHaveAttribute("aria-current", "location");
  await expect(far).not.toHaveClass(/obstructed/);
  await p.keyboard.press("l");
  await expect(sites).toHaveCount(0);
  await p.keyboard.press("l");
  await expect(sites).toHaveCount(3);
  await visit(p, "Lyra");
  await at(p, "lyra");
  await expect(sites).toHaveCount(0);
});

test("a narrow angled pass and close inspection keep each landmark reachable by touch", async ({
  browser,
}) => {
  const p = await browser.newPage({
    viewport: { width: 320, height: 568 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  try {
    await ready(p, "/#/world/ember");
    await p.keyboard.press("Shift+ArrowLeft");
    for (const text of await p.locator("[data-landmark] .site-name").all()) {
      const box = await text.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(320);
    }
    await btn(p, "Low orbit").tap();
    const sites = p.locator("button[data-landmark]:visible");
    await expect(sites).toHaveCount(3);
    await expect(p.locator('[data-landmark="atlas"]')).not.toHaveClass(
      /obstructed|edge/,
    );
    await btn(p, "Landmarks").tap();
    await p.getByRole("button", { name: /^Atlas Crater/ }).tap();
    await expect(p.locator("h1")).toHaveText("Atlas Crater");
    await expect(sites).toHaveCount(3);
    await p.locator('[data-landmark="twins"]').tap();
    await expect(p.locator("h1")).toHaveText("Twin Pits");
  } finally {
    await p.close();
  }
});

test("wheel zoom crosses orbit states in place and returns without a flight", async ({
  page: p,
}) => {
  await p.emulateMedia({ reducedMotion: "reduce" });
  await ready(p, "/#/world/ember");
  const main = p.locator("main"),
    altitude = p.getByText(/km altitude/);
  const start = await altitude.innerText();
  await p.mouse.move(540, 315);
  for (let i = 0; i < 8; i++) {
    await p.mouse.wheel(0, -300);
    await p.waitForTimeout(35);
  }
  await expect(main).toHaveAttribute("data-view", "low");
  await expect(btn(p, "Wide orbit")).toBeVisible();
  await expect(main).not.toHaveAttribute("data-flight", /./);
  for (let i = 0; i < 8; i++) {
    await p.mouse.wheel(0, 300);
    await p.waitForTimeout(35);
  }
  await expect(main).toHaveAttribute("data-view", "orbit");
  await expect(altitude).toHaveText(start);
  await p.locator('[data-landmark="atlas"]').click();
  await expect(p.locator("h1")).toHaveText("Atlas Crater");
  await expect(p.locator('[data-landmark="atlas"]')).toHaveAttribute(
    "aria-current",
    "location",
  );
  const close = await altitude.innerText();
  await p.locator('[data-landmark="atlas"]').hover();
  await p.mouse.wheel(0, 300);
  await expect(altitude).not.toHaveText(close);
  for (let i = 0; i < 10; i++) await p.keyboard.press("-");
  await expect(p.locator("h1")).toHaveText("Ember");
  await expect(btn(p, "Low orbit")).toBeVisible();
});

test("matching orbit controls route trackpad gestures to the camera and leave menu scrolling alone", async ({
  page: p,
}) => {
  await p.emulateMedia({ reducedMotion: "reduce" });
  await ready(p, "/#/world/ember");
  const low = btn(p, "Low orbit"),
    look = btn(p, "Look around");
  for (const width of [1280, 390]) {
    await p.setViewportSize({ width, height: 800 });
    const a = await low.boundingBox(),
      b = await look.boundingBox();
    expect(a!.width).toBe(b!.width);
    expect(a!.height).toBe(b!.height);
    expect(a!.height).toBeGreaterThanOrEqual(44);
  }
  const altitude = p.getByText(/km altitude/);
  const before = await altitude.innerText();
  const pinch = async (ctrlKey: boolean) =>
    low.evaluate(
      (button, ctrlKey) =>
        button.dispatchEvent(
          new WheelEvent("wheel", {
            bubbles: true,
            cancelable: true,
            ctrlKey,
            deltaY: -22,
          }),
        ),
      ctrlKey,
    );
  expect(await pinch(true)).toBe(false);
  await expect(altitude).not.toHaveText(before);
  const next = await altitude.innerText();
  await look.evaluate((button) => {
    for (const [type, scale] of [
      ["gesturestart", 1],
      ["gesturechange", 1.24],
      ["gestureend", 1.24],
    ] as const) {
      const ev = Object.assign(
        new Event(type, { bubbles: true, cancelable: true }),
        { scale },
      );
      if (button.dispatchEvent(ev)) throw Error("Unclaimed gesture");
    }
  });
  await expect(altitude).not.toHaveText(next);
  expect(await p.evaluate(() => visualViewport?.scale)).toBe(1);
  await btn(p, "Destinations").click();
  expect(
    await p.locator("dialog").evaluate((d) =>
      [false, true].map((ctrlKey) =>
        d.dispatchEvent(
          new WheelEvent("wheel", {
            bubbles: true,
            cancelable: true,
            ctrlKey,
            deltaY: 25,
          }),
        ),
      ),
    ),
  ).toEqual([true, false]);
});

test("landmark arrows fill with gold while planet pointers retain their outline", async ({
  page: p,
}) => {
  await p.emulateMedia({ reducedMotion: "reduce" });
  await ready(p, "/#/world/ember");
  const far = p.locator('[data-landmark="umbra"] path');
  await expect(far).toHaveCSS("fill", "rgb(255, 218, 148)");
  await expect(far).toHaveCSS("fill-opacity", "1");
  await expect(far).toHaveCSS("stroke-dasharray", "none");
  await expect(p.locator('[data-landmark="atlas"] path')).toHaveCSS(
    "fill-opacity",
    "0",
  );
  await expect(p.locator(".target.edge:not(.landmark) path").first()).toHaveCSS(
    "fill",
    "none",
  );
  await p.getByRole("button", { name: "Low orbit", exact: true }).click();
  await expect(far).toHaveCSS("fill-opacity", "1");
});

test("a constrained device starts with compact maps and a capped canvas, including reduced motion", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "hardwareConcurrency", { value: 2 }),
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  const maps: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("nebula.webp")) maps.push(new URL(r.url()).pathname);
  });
  await page.goto("/#/world/ember");
  await page.waitForSelector(
    'main:is([data-state="simple"],[data-state="ready"])',
    { timeout: 25000 },
  );
  if (await page.locator(".software-note").count())
    await btn(page, "Open 3D view").click();
  await expect(page.locator("main")).toHaveAttribute("data-state", "ready", {
    timeout: 25000,
  });
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-quality", "low");
  expect(
    await canvas.evaluate((el: HTMLCanvasElement) => el.width * el.height),
  ).toBeLessThanOrEqual(850000);
  expect(maps).toEqual(["/art/compact/nebula.webp"]);
  await page.goto("/?quality=high#/world/ember");
  await expect(page.locator("main")).toHaveAttribute("data-state", "ready", {
    timeout: 25000,
  });
  await expect(canvas).toHaveAttribute("data-quality", "high");
  expect(maps.at(-1)).toBe("/art/nebula.webp");
});

test("software rendering opens Simple view before map requests and retains the linked world on opt-in", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype,
      read = proto.getParameter;
    proto.getParameter = function (key: number) {
      if (
        key ===
        this.getExtension("WEBGL_debug_renderer_info")?.UNMASKED_RENDERER_WEBGL
      )
        return "SwiftShader";
      return read.call(this, key);
    };
  });
  const maps: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/art/") && !r.url().includes("-thumb"))
      maps.push(r.url());
  });
  await page.goto("/#/world/lyra");
  await expect(page.locator("main")).toHaveAttribute("data-state", "simple");
  await expect(
    page.getByText(/Hardware acceleration is unavailable/),
  ).toBeVisible();
  expect(maps).toEqual([]);
  await btn(page, "Open 3D view").click();
  await rendered(page);
  await at(page, "lyra");
  await expect(page.locator("canvas")).toHaveAttribute("data-quality", "low");
});
