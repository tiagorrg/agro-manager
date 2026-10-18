import { defineConfig } from "playwright/test";
const mode = process.env.AGRO_E2E_MODE;
if (mode !== "postgresql" && mode !== "demo")
  throw new Error(
    "Set AGRO_E2E_MODE=postgresql or demo; run modes sequentially",
  );
export default defineConfig({
  testDir: "./e2e",
  testMatch: mode === "postgresql" ? "postgresql.spec.ts" : "demo.spec.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 120000,
  retries: 0,
  reporter: "list",
  use: {
    actionTimeout: 15000,
    navigationTimeout: 20000,
    baseURL:
      mode === "postgresql"
        ? "http://localhost:3311"
        : "http://localhost:3312/agro-manager/",
    browserName: "chromium",
    viewport: { width: 1440, height: 1000 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: {
      executablePath: process.env.AGRO_E2E_CHROMIUM_PATH,
      args: ["--no-proxy-server"],
    },
  },
  webServer:
    mode === "postgresql"
      ? [
          {
            command: "node scripts/startPostgresqlE2e.js",
            url: "http://127.0.0.1:3310/health/db",
            reuseExistingServer: false,
            timeout: 60000,
          },
          {
            command: "npm start",
            url: "http://localhost:3311",
            reuseExistingServer: false,
            timeout: 120000,
            env: {
              PORT: "3311",
              HOST: "127.0.0.1",
              BROWSER: "none",
              PUBLIC_URL: "/",
              REACT_APP_DEMO: "false",
              REACT_APP_API_URL: "http://localhost:3310",
            },
          },
        ]
      : {
          command: "node scripts/serveDemoE2e.js",
          url: "http://localhost:3312/agro-manager/",
          reuseExistingServer: false,
          timeout: 15000,
        },
});
