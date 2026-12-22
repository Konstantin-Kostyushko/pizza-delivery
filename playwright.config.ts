import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  timeout: 65000,
  workers: 1,
  use: {
    baseURL: process.env.CI
      ? process.env.PIZZA_URL || "http://localhost:8080"
      : "http://127.0.0.1:18080",
    channel: process.platform === "win32" ? "chrome" : undefined,
  },
  webServer: process.env.CI
    ? undefined
    : {
        command: "node --import tsx apps/start.ts local",
        env: {
          PIZZA_TEST: "1",
          READY_PORT: "13002",
          PORT: "18080",
          ORIGIN: "http://127.0.0.1:18080",
        },
        url: "http://127.0.0.1:18080",
        reuseExistingServer: true,
      },
});
