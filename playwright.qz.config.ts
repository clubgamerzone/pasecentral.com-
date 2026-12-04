import base from "./playwright.config";
import { defineConfig } from "@playwright/test";
export default defineConfig({
  ...base,
  testIgnore: [],
  testMatch: "**/qz-print-queue.spec.ts",
  webServer: {
    ...base.webServer,
    command:
      "node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3100 --webpack",
    url: "http://127.0.0.1:3100",
    reuseExistingServer: false,
    env: {
      APP_MODE: "demo",
      APP_ENVIRONMENT: "staging",
      WOMPI_ENV: "sandbox",
      PASE_CONFIG_PROFILE: "default",
      APP_URL: "http://127.0.0.1:3100",
      PASE_DATA_DIR: `e2e-qz-${Date.now()}`,
      NEXT_PUBLIC_QZ_PRINTER: "Impresora DEMO simulada",
    },
  },
});
