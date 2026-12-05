import { afterEach, expect, it, vi } from "vitest";
import { interruptible, withVisibleTimeout } from "./readiness";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("charges the preparation deadline only while frames can be presented", async () => {
  vi.useFakeTimers();
  const page = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", globalThis);
  const wait = withVisibleTimeout(new AbortController().signal, 100, (signal) =>
    interruptible(new Promise(() => {}), signal),
  );
  const check = expect(wait).rejects.toThrow("Graphics preparation timed out");
  vi.advanceTimersByTime(40);
  page.hidden = true;
  page.dispatchEvent(new Event("visibilitychange"));
  vi.advanceTimersByTime(90000);
  expect(vi.getTimerCount()).toBe(0);
  page.hidden = false;
  page.dispatchEvent(new Event("visibilitychange"));
  vi.advanceTimersByTime(59);
  expect(vi.getTimerCount()).toBe(1);
  vi.advanceTimersByTime(1);
  await check;
});

it("cancels even while the driver is still preparing shaders", async () => {
  const abort = new AbortController();
  const wait = interruptible(new Promise(() => {}), abort.signal);
  abort.abort();
  await expect(wait).rejects.toMatchObject({ name: "AbortError" });
});
