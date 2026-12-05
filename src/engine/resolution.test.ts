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

it("responds early only during the opening and restores detail on reset", () => {
  const scale = new RenderScale();
  expect(scale.sample(0.14, true)).toBe(1);
  expect(scale.sample(0.14, true)).toBe(0.5);
  scale.reset();
  expect(scale.sample(0.14)).toBe(1);
  expect(scale.sample(0.14)).toBe(1);
});

it("uses sustained startup cost, tolerates an outlier and can recover detail", () => {
  const scale = new RenderScale();
  expect(scale.startFromFrames([0.017, 0.4, 0.018])).toBe(0.018);
  expect(scale.value).toBe(1);
  scale.startFromFrames([0.068, 0.017, 0.065]);
  expect(scale.value).toBe(0.75);
  scale.startFromFrames([0.12, 0.14, 0.017]);
  expect(scale.value).toBe(0.5);
  for (let i = 0; i < 360; ++i) scale.sample(1 / 60);
  expect(scale.value).toBe(1);
});
