import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// Screenshots das telas, rodado por `make screenshots`. Os dois dispositivos são
// fixos pela fábrica, só no Chromium.
export default defineConfig({
  ...base,
  testDir: "./telas",
  testIgnore: [],
  reporter: "list",
  projects: [
    {
      name: "celular",
      use: {
        ...base.use,
        browserName: "chromium",
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: "computador",
      use: {
        ...base.use,
        browserName: "chromium",
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 1,
      },
    },
  ],
});
