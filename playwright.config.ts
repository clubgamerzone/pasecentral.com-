import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  testIgnore: "**/qz-print-queue.spec.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 60000,
  expect: { timeout: 20000 },
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:3100", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command:
      "node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3100" +
      (process.platform === "win32" ? " --webpack" : ""),
    url: "http://127.0.0.1:3100",
    reuseExistingServer: false,
    timeout: 120000,
    env: {
      APP_MODE: "demo",
      APP_ENVIRONMENT: "staging",
      WOMPI_ENV: "sandbox",
      PASE_CONFIG_PROFILE: "default",
      // Keep the default browser-print fixture independent of this PC's real printer.
      // playwright.qz.config.ts supplies its own explicit simulated printer.
      NEXT_PUBLIC_QZ_PRINTER: "",
      APP_URL: "http://127.0.0.1:3100",
      PASE_DATA_DIR: `e2e-${Date.now()}`,
    },
  },
});
