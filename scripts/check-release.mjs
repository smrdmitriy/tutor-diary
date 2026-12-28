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
  // Перехватываем запрос до сети. Тест не создаёт аккаунт и не отправляет письмо.
  let target;
  await page.route("**/auth/v1/signup**", async (route) => {
    target = new URL(route.request().url()).searchParams.get("redirect_to");
    await route.fulfill({
      json: { id: "test-user", email: "test@example.invalid" },
      headers: { "access-control-allow-origin": "*" },
    });
  });
  await page.locator("[name=teacher]").fill("Проверка");
  await page.locator("[name=email]").fill("test@example.invalid");
  await page.locator("[name=password]").fill("Test-123");
  await page.locator("[name=again]").fill("Test-123");
  await page.getByRole("button", { name: "Регистрация" }).click();
  await expect(page.getByRole("status")).toContainText("Подтвердите почту");
  expect(target).toEqual(new URL("./", url).href);
  console.log(
    "Проверены сборка, стартовая страница и форма регистрации",
    url.href,
  );
} finally {
  await browser.close();
}
