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
