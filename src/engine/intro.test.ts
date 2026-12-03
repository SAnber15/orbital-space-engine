import { describe, expect, it } from "vitest";
import { OpeningClock } from "./intro";

describe("opening timeline", () => {
  it("plays the same shot for a one-second and five-second first frame", () => {
    const fast = new OpeningClock(),
      slow = new OpeningClock();
    for (let i = 0; i <= 170; i++) {
      const dt = i ? 0.05 : 0;
      const a = fast.step(dt, i >= 20, Math.min(i / 20, 1));
      const b = slow.step(dt, i >= 100, Math.min(i / 100, 1));
      expect(a).toEqual(b);
      if (i < 100) expect(["seed", "charge"]).toContain(a.phase);
      if (i === 106) expect(a.phase).toBe("burst");
      if (i === 170) expect(a.phase).toBe("done");
    }
  });
  it("keeps moving with real progress and waits even when all maps are decoded", () => {
    const slow = new OpeningClock(),
      stalled = new OpeningClock();
    slow.step(5, false, 0);
    stalled.step(5, false, 0);
    const a = slow.step(5, false, 1);
    expect(a.phase).toBe("hold");
    expect(a.extra).toBeGreaterThan(stalled.step(5, false, 0).extra);
    expect(a.held).toBe(5);
    expect(slow.step(1, true, 1).phase).toBe("collapse");
    // A late frame cannot jump directly over the release.
    expect(slow.step(3, true, 1).phase).toBe("collapse");
    for (let i = 0; i < 70; i++) slow.step(0.05, true, 1);
    expect(slow.step(0, true, 1).phase).toBe("done");
  });
  it("keeps a three-second expansion on time at four frames per second", () => {
    const clock = new OpeningClock(0);
    clock.step(0, true, 1);
    for (let i = 0; i < 3; i++) clock.step(0.08, true, 1);
    for (let i = 0; i < 12; i++) clock.step(0.25, true, 1);
    expect(clock.step(0, true, 1).phase).toBe("done");
  });
  it("supports a custom minimum without weakening the first-frame gate", () => {
    expect(new OpeningClock(0).step(0, false, 1).phase).toBe("hold");
    const clock = new OpeningClock(2);
    expect(clock.step(1, true, 1).phase).toBe("charge");
    expect(clock.step(1, true, 1).phase).toBe("collapse");
    expect(() => new OpeningClock(-1)).toThrow();
    expect(() => new OpeningClock(1, 0)).toThrow();
    const short = new OpeningClock(0, 0.1);
    short.step(0, true, 1);
    for (let i = 0; i < 9; i++) short.step(0.08, true, 1);
    expect(short.step(0, true, 1).phase).toBe("done");
  });
});
