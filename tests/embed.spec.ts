import { expect, test } from "@playwright/test";

test("the framework-free example can mount, inspect and release its scene", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/embed.html", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<canvas style="width:480px;height:320px;touch-action:none"></canvas>',
    }),
  );
  await page.goto("/embed.html");
  const result = await page.evaluate(async () => {
    const path = "/examples/mount.ts";
    const { mount }: typeof import("../examples/mount") = await import(path);
    const controller = new AbortController();
    const canvas = document.querySelector("canvas")!;
    const engine = await mount(canvas, controller.signal, (error) => {
      throw error;
    });
    try {
      engine.travel("selene");
      engine.advance(0);
      const bounds = canvas.getBoundingClientRect();
      const hit = engine.surfaceAt(bounds.left + 240, bounds.top + 160)!;
      engine.inspect(hit.id, hit.direction);
      engine.advance(0);
      const inspected = engine.nav.inspecting;
      controller.abort();
      return { id: hit.id, inspected, remaining: engine.scene.children.length };
    } finally {
      controller.abort();
    }
  });
  expect(result).toEqual({ id: "selene", inspected: true, remaining: 0 });
});

test("the public mount separates cancellation from arrival and isolates host controls", async ({
  page,
}) => {
  await page.route("**/host.html", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<button id="outside">Host</button><div id="space" style="height:420px"><span>Keep</span></div>',
    }),
  );
  await page.goto("/host.html");
  const result = await page.evaluate(async () => {
    const path = "/src/engine/index.ts";
    const { createOrbitalEngine }: typeof import("../src/engine/index") =
      await import(path);
    const container = document.querySelector<HTMLElement>("#space")!;
    const api = await createOrbitalEngine({
      container,
      quality: "low",
      controls: false,
      travel: { transferSeconds: 0.15 },
    });
    const events: string[] = [];
    api.on("travelStarted", (d) => events.push("start " + d.planet));
    api.on("travelCancelled", (d) => events.push("cancel " + d.planet));
    api.on("planetArrived", (p) => events.push("planet " + p.id));
    api.on("landmarkSelected", (l) => events.push(l.planet + "/" + l.id));
    api.on("home", () => events.push("home"));
    api.on("disposed", () => events.push("disposed"));
    const off = api.on("planetArrived", () => events.push("removed"));
    off();
    const absent =
      !container.querySelector("nav") && api.engine.canvas.tabIndex === -1;
    const unknown =
      api.visitLandmark("ember", "missing") || api.travelTo("unknown");
    api.visitLandmark("ember", "twins");
    const busy = api.travelTo("halo");
    api.cancel();
    const arrived = new Promise<void>((resolve) =>
      api.on("change", (s) => {
        if (s.landmark === "atlas" && !s.traveling) resolve();
      }),
    );
    api.visitLandmark("ember", "atlas");
    api.skip();
    await arrived;
    const view = api.state.view;
    const home = new Promise<void>((resolve) => api.on("home", resolve));
    api.goHome();
    await home;
    api.dispose();
    api.dispose();
    return {
      events,
      absent,
      unknown,
      busy,
      view,
      left: container.innerHTML,
      closed: api.goHome(),
    };
  });
  expect(result).toEqual({
    events: [
      "start ember",
      "cancel ember",
      "start ember",
      "planet ember",
      "ember/atlas",
      "start null",
      "home",
      "disposed",
    ],
    absent: true,
    unknown: false,
    busy: false,
    view: "inspect",
    left: "<span>Keep</span>",
    closed: false,
  });
});

test("optional native navigation works with reduced motion and cleans up after context loss", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/host.html", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<div id="space" style="height:480px"></div><output></output>',
    }),
  );
  await page.goto("/host.html");
  await page.evaluate(async () => {
    const path = "/src/engine/index.ts";
    const { createOrbitalEngine }: typeof import("../src/engine/index") =
      await import(path);
    const api = await createOrbitalEngine({
      container: document.querySelector("div")!,
      initialPlanet: "halo",
      interface: true,
    });
    const output = document.querySelector("output")!;
    api.on("landmarkSelected", (s) => {
      output.textContent = s.name;
    });
    api.on("home", () => {
      output.textContent = "home";
    });
    api.on("error", () => {
      output.textContent = "lost";
    });
  });
  await page
    .getByLabel("Destinations")
    .selectOption({ label: "Ember · Atlas Crater" });
  await expect(page.locator("output")).toHaveText("Atlas Crater");
  await page.locator("canvas").press("Home");
  await expect(page.locator("output")).toHaveText("home");
  await page
    .locator("canvas")
    .evaluate((el) =>
      el.dispatchEvent(new Event("webglcontextlost", { cancelable: true })),
    );
  await expect(page.locator("output")).toHaveText("lost");
  await expect(page.locator("canvas,nav")).toHaveCount(0);
});

test("aborting a pending embedded load removes only its own DOM", async ({
  page,
}) => {
  await page.route("**/host.html", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<div style="height:320px">Host</div>',
    }),
  );
  await page.goto("/host.html");
  expect(
    await page.evaluate(async () => {
      const path = "/src/engine/index.ts";
      const { createOrbitalEngine }: typeof import("../src/engine/index") =
        await import(path);
      const abort = new AbortController(),
        container = document.querySelector("div")!;
      try {
        await createOrbitalEngine({
          container,
          signal: abort.signal,
          onProgress: () => abort.abort(),
        });
        return "unexpected success";
      } catch (error) {
        return [(error as Error).name, container.innerHTML];
      }
    }),
  ).toEqual(["AbortError", "Host"]);
});
