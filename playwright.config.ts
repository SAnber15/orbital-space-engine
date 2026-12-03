import { defineConfig } from "@playwright/test";
const port = Number(process.env.PW_PORT || 5173);
const url = `http://127.0.0.1:${port}`;
export default defineConfig({
  testDir: "tests",
  workers: 1,
  timeout: 60000,
  expect: { timeout: 12000 },
  use: {
    baseURL: url,
    channel: process.env.PW_CHANNEL || undefined,
    launchOptions: { args: ["--enable-unsafe-swiftshader"] },
  },
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${port} --strictPort`,
    url,
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
  },
});
