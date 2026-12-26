import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  timeout: 20_000,
  expect: { timeout: 4_000 },
  workers: process.env.CI ? 4 : 2,
  use: {
    viewport: { width: 1136, height: 782 },
    reducedMotion: "reduce",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "webkit", use: { browserName: "webkit" } },
    { name: "chromium", use: { browserName: "chromium" } },
  ],
  webServer: {
    command: process.env.CI
      ? "npx --no-install vite build && npx --no-install vite preview --host 127.0.0.1 --port 0"
      : "npm run dev -- --port 0 --bypass-lock",
    wait: { stdout: /Local:\s+(?<PLAYWRIGHT_TEST_BASE_URL>http:\/\/127\.0\.0\.1:\d+\/)/ },
  },
});
