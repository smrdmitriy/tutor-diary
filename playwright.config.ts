import { defineConfig } from "@playwright/test";
export default defineConfig({
  timeout: 60000,
  testMatch: "**/*.pw.ts",
  use: { baseURL: "http://127.0.0.1:4182/tutor-diary/" },
  projects: [
    {
      name: "chromium",
      use: { launchOptions: { executablePath: process.env.CHROMIUM } },
    },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
  webServer: {
    command:
      "vite build --mode fixture --outDir dist-test && vite preview --bypass-lock --outDir dist-test --host 127.0.0.1 --port 4182",
    url: "http://127.0.0.1:4182/tutor-diary/",
    reuseExistingServer: !process.env.CI,
  },
});
