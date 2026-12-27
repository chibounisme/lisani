import { availableParallelism } from "node:os";
import { defineConfig } from "@playwright/test";
import { hostedTransport } from "./tests/support/hosted";

export default defineConfig({
  testDir: "tests",
  timeout: 20_000,
  expect: { timeout: 4_000 },
  fullyParallel: true,
  workers: Math.max(1, Math.min(12, availableParallelism() - 2)),
  use: {
    viewport: { width: 1136, height: 782 },
    reducedMotion: "reduce",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "webkit", testIgnore: "**/hosted/**", use: { browserName: "webkit" } },
    ...(hostedTransport
      ? [
          {
            name: "transport",
            testDir: "tests/hosted",
            use: { browserName: "chromium" as const, launchOptions: { args: ["--mute-audio"] } },
          },
        ]
      : []),
  ],
  webServer: {
    command: "sh scripts/serve-tests.sh",
    gracefulShutdown: { signal: "SIGTERM", timeout: 2_000 },
    wait: { stdout: /Local:\s+(?<PLAYWRIGHT_TEST_BASE_URL>http:\/\/127\.0\.0\.1:\d+\/)/ },
  },
});
