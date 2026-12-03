import { expect, it } from "vitest";
import { RenderScale } from "./resolution";

it("ignores one stall, caps sustained load and slowly restores full detail", () => {
  const scale = new RenderScale();
  const run = (n: number, dt: number) => {
    for (let i = 0; i < n; i++) scale.sample(dt);
    return scale.value;
  };
  scale.sample(2);
  expect(run(11, 1 / 60)).toBe(1);
  expect(run(12, 0.07)).toBe(0.75);
  expect(run(60, 0.12)).toBe(0.5);
  expect(run(120, 1 / 30)).toBe(0.5);
  expect(run(180, 1 / 60)).toBe(0.75);
  expect(run(180, 1 / 60)).toBe(1);
  run(24, 0.1);
  scale.reset();
  expect(scale.value).toBe(1);
});
