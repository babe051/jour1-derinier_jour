import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

/**
 * @playwright/test 1.65.2 attend chromium-1255 ; seule la révision 1243 est installée localement.
 * On pointe donc vers un Chromium existant (PW_CHROMIUM_PATH pour forcer un autre chemin) ;
 * si rien n'est trouvé, Playwright utilise son navigateur par défaut (npx playwright install chromium).
 */
const CHROMIUM_CANDIDATES = [
  process.env.PW_CHROMIUM_PATH,
  path.join(homedir(), ".cache/ms-playwright/chromium-1255/chrome-linux64/chrome"),
  path.join(homedir(), ".cache/ms-playwright/chromium-1243/chrome-linux64/chrome"),
];
const executablePath = CHROMIUM_CANDIDATES.find((p): p is string => !!p && existsSync(p));

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  fullyParallel: false,
  timeout: 120_000,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], launchOptions: { executablePath } } }],
  webServer: {
    command: "npm run dev",
    url: "http://127.0.0.1:3100",
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      NEXT_PUBLIC_USE_EMULATORS: "true",
      NEXT_PUBLIC_GDF_DEMO_MODE: "true",
      GDF_DEMO_MODE: "true",
      FIREBASE_DATABASE_EMULATOR_HOST: "127.0.0.1:9000",
      FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
      FIREBASE_PROJECT_ID: "demo-gardiens",
    },
  },
});
