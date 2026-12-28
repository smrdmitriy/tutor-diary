import { chromium, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const url = new URL(process.argv[2]);
const html = await readFile("dist/index.html", "utf8");
const script = html.match(/src="([^"]+\.js)"/)?.[1];
if (!script) throw Error("Нет собранного модуля");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    serviceWorkers: "block",
  });
  await expect
    .poll(
      async () => {
        const response = await page.goto(url.href, {
          waitUntil: "domcontentloaded",
        });
        return (
          response?.ok() &&
          (await page
            .locator("script[src]")
            .evaluateAll(
              (nodes, path) =>
                nodes.some((n) => n.getAttribute("src") === path),
              script,
            ))
        );
      },
      { timeout: 90000, intervals: [2000, 5000] },
    )
    .toBe(true);
  await expect(
    page.getByRole("heading", { name: "Дневник репетитора" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Войти" })).toBeVisible();
  await page.getByRole("button", { name: "Регистрация" }).click();
  await expect(page.getByLabel("Код приглашения")).toBeVisible();
  console.log(
    "Проверены сборка, стартовая страница и форма регистрации",
    url.href,
  );
} finally {
  await browser.close();
}
