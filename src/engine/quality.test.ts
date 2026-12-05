import { expect, it } from "vitest";
import { chooseProfile, qualityFrom } from "./quality";
import { system } from "./catalog";
import { mapsFor } from "./textures";
import { existsSync } from "node:fs";

it("chooses a budget before fetching, supports overrides and tolerates missing device hints", () => {
  expect(chooseProfile("auto", {})).toBe("high");
  expect(chooseProfile("auto", { coarse: true })).toBe("medium");
  for (const hints of [{ cores: 4 }, { memory: 2 }, { saveData: true }]) {
    expect(chooseProfile("auto", hints)).toBe("low");
    expect(chooseProfile("high", hints)).toBe("high");
  }
  expect(qualityFrom("constructor")).toBe("auto");
});

it("ships both sizes for every example map apart from the shared ring strip", () => {
  for (const url of new Set([system.sky, ...system.bodies.flatMap(mapsFor)])) {
    expect(existsSync("public" + url)).toBe(true);
    if (url !== "/art/rings.webp")
      expect(existsSync("public" + system.compactMaps?.[url])).toBe(true);
  }
});
