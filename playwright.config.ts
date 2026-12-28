import { defineConfig } from "@playwright/test";
export default defineConfig({
  testMatch: "**/*.pw.ts",
  use: { baseURL: "http://127.0.0.1:4173/tutor-diary/" },
  projects: [
    {
      name: "chromium",
      use: { launchOptions: { executablePath: process.env.CHROMIUM } },
    },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
  webServer: {
    command: "npm run build && npx vite preview --port 4173",
    url: "http://127.0.0.1:4173/tutor-diary/",
    reuseExistingServer: !process.env.CI,
  },
});
