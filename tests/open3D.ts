import type { Page } from "@playwright/test";

// A software-only test runner can explicitly request the 3D journeys with
// PW_QUALITY=low. The automatic fallback has its own independent test.
export function open3D(page: Page, path: string) {
  if (!process.env.PW_QUALITY) return page.goto(path);
  const url = new URL(path, "http://localhost");
  url.searchParams.set("quality", process.env.PW_QUALITY);
  return page.goto(url.pathname + url.search + url.hash);
}
