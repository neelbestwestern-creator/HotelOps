import { defineConfig, devices } from "@playwright/test";
import { resolve } from "node:path";
const python =
  process.env.E2E_PYTHON ||
  resolve(
    process.platform === "win32"
      ? "../../.venv/Scripts/python.exe"
      : "../../.venv/bin/python",
  );
const apiPort = process.env.E2E_API_PORT || "8000";
const webPort = process.env.E2E_WEB_PORT || "5173";
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 60000,
  expect: { timeout: 15000 },
  retries: 0,
  reporter: [
    ["list"],
    ["junit", { outputFile: "../../test-results/browser.xml" }],
    ["html", { outputFolder: "../../playwright-report", open: "never" }],
  ],
  use: {
    baseURL: `http://127.0.0.1:${webPort}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
    { name: "mobile-chromium", use: { ...devices["Pixel 7"] } },
    { name: "mobile-webkit", use: { ...devices["iPhone 14"] } },
  ],
  webServer: [
    {
      command: `"${python}" ../../tests/e2e/serve.py`,
      url: `http://127.0.0.1:${apiPort}/api/v1/auth/csrf/`,
      reuseExistingServer: false,
      timeout: 120000,
    },
    {
      command:
        process.env.E2E_BUILD === "1"
          ? `npm run build && npm run preview -- --port ${webPort} --strictPort`
          : `npm run dev -- --port ${webPort} --strictPort`,
      url: `http://127.0.0.1:${webPort}`,
      reuseExistingServer: false,
      timeout: 120000,
    },
  ],
});
