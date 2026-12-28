import { test, expect } from "@playwright/test";
for (const width of [320, 390, 440, 1440])
  test("Дневник " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width > 500 ? 900 : 844 });
    await page.goto("./");
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true }).first();
    async function fit() {
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
    }
    await expect(page.locator("article")).toHaveCount(0);
    await page.waitForTimeout(1250);
    await fit();
    const shot = async (name: string) => {
      if (process.env.SHOTS && info.project.name === "chromium")
        await page.screenshot({ path: "/workspace/" + name + width + ".png" });
    };
    await shot("welcome");
    await button("Регистрация").click();
    await expect(
      page.getByText(/При первой регистрации администратора/),
    ).toHaveCount(0);
    await expect(page.getByLabel("Код приглашения")).toBeVisible();
    await fit();
    await button("Назад").click();
    await expect(page.getByText("Демо-режим")).toHaveCount(0);
    await page.goto("./#fixture");
    await page.reload();
    await expect(page.locator("article").first()).toBeVisible();
    await fit();
    await shot("diary");
    await button("Ученики").click();
    await page.getByLabel("Фамилия").fill("Тестов");
    await button("Добавить ученика").click();
    await expect(page.getByText("Тестов")).toBeVisible();
    await button("Дневник").click();
    await button("Добавить занятие").click();
    await page
      .locator("select[name=student]")
      .selectOption({ label: "Тестов" });
    await fit();
    await button("Сохранить").click();
    const card = page.locator("article").filter({ hasText: "Тестов" });
    await expect(card).toHaveCount(1);
    await card.getByLabel("Проведено").click();
    await expect(page.locator("strong").first()).toHaveText("2");
    await button("Вперёд").click();
    await expect(card).toContainText("Запланировано");
    await card.getByLabel("Отменено").click();
    await expect(card).toContainText("Отменено");
    await card.getByLabel("Отменено").click();
    await card.getByLabel("Редактировать").click();
    await page.getByLabel("Время", { exact: true }).fill("17:30");
    await button("Сохранить").click();
    await expect(card).toContainText("17:30");
    await button("Назад").click();
    await expect(card).toContainText("18:00");
    await button("Настройки").click();
    await button("Выйти").click();
    await expect(page.locator("article")).toHaveCount(0);
  });
test("Обновление двух вкладок", async ({ context }) => {
  const [a, b] = await Promise.all([context.newPage(), context.newPage()]);
  for (const p of [a, b]) {
    await p.goto("./#fixture");
    await expect(p.locator("strong").first()).toHaveText("1");
  }
  await a.locator("article").first().getByLabel("Проведено").click();
  await expect(b.locator("strong").first()).toHaveText("0");
});
test("Статистика, архив, разовый урок, PWA", async ({ page, context }) => {
  await page.goto("./");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.goto("./#fixture");
  await page.reload();
  const click = async (name: string) =>
    page.getByRole("button", { name, exact: true }).first().click();

  await click("Ученики");
  await page.getByLabel("Фамилия").fill("Разовый");
  await click("Добавить ученика");
  await expect(page.getByText("Разовый")).toBeVisible();
  await click("Дневник");
  await click("Добавить занятие");
  await page.locator("select[name=student]").selectOption({ label: "Разовый" });
  await page.getByLabel("Время", { exact: true }).fill("19:30");
  await page.getByLabel("Каждую неделю").uncheck();
  await click("Сохранить");
  await expect(page.getByText("Разовый")).toBeVisible();
  await click("Вперёд");
  await expect(page.getByText("Разовый")).toHaveCount(0);
  await click("Ученики");
  await page.getByText("Разовый").click();
  await click("В архив");
  await expect(page.getByText("Разовый")).toHaveCount(0);
  await click("Архив");
  await expect(page.getByText("Разовый")).toBeVisible();
  await click("Статистика");
  const download = page.waitForEvent("download");
  await click("Экспорт XLSX");
  if (process.env.SHOTS) await (await download).saveAs("/tmp/report.xlsx");
  expect((await download).suggestedFilename()).toContain(".xlsx");
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Дневник репетитора" }),
  ).toBeVisible();
});
test("Личные настройки и сброс", async ({ page }) => {
  await page.goto("./#fixture");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Настройки");
  await expect(page.locator("input[name=password]")).not.toHaveAttribute(
    "minlength",
    /.+/,
  );
  await page.getByLabel("Аватар").setInputFiles("public/logo.png");
  await expect(page.getByAltText("Аватар")).toBeVisible();
  await expect(page.locator("header img")).toHaveCount(1);
  await expect(page.getByAltText("Логотип")).toHaveCount(0);
  await click("Удалить аватар");
  await expect(page.getByAltText("Логотип")).toBeVisible();
  await expect(page.getByAltText("Аватар")).toHaveCount(0);
  await page.getByLabel("Часовой пояс").selectOption("Europe/Moscow");
  page.on("dialog", (d) => d.accept());
  await click("Сбросить статистику");
  await expect(page.getByText("Вернуть всю статистику")).toBeVisible();
  await click("Дневник");
  await expect(page.locator("strong").first()).toHaveText("0");
  await expect(page.locator("article").first()).toContainText("09:00");
  await click("Настройки");
  await click("Вернуть всю статистику");
  await click("Дневник");
  await expect(page.locator("strong").first()).toHaveText("1");
});
test("Пастельный цвет профиля и персональные приглашения", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 820 });
  await page.goto("./#fixture");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Настройки");
  await expect(page.locator(".palette")).toHaveCount(0);
  await click("Цвет моих занятий");
  await expect(page.locator(".sample")).toHaveCount(8);
  await expect(page.locator(".palette")).toHaveText("");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await click("Мятный");
  await expect(page.locator(".palette")).toHaveCount(0);
  await click("Цвет моих занятий");
  await expect(page.getByRole("button", { name: "Мятный" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByText("Связи педагогов")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator(".palette")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Создать код", exact: true }),
  ).toBeVisible();
  const invitations = page
    .getByLabel("Почта нового участника")
    .locator("..")
    .locator("..");
  await expect(invitations.getByRole("button")).toHaveText([
    "Отправить приглашение",
    "Создать код",
  ]);

  await expect(page.getByText("Отправить приглашение")).toBeVisible();
  await expect(page.getByText("Пригласить в друзья")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.reload();
  await expect(page.locator("article").first()).toHaveCSS(
    "background-color",
    "rgb(211, 242, 222)",
  );
  await expect(page.locator("article").nth(1)).toHaveCSS(
    "background-color",
    "rgb(249, 220, 232)",
  );
  await page.getByRole("button", { name: "Сменить тему" }).first().click();
  await expect(page.locator("article").first()).toHaveCSS(
    "color",
    "rgb(37, 43, 66)",
  );
});

test("Восстановление пароля без порога в 10 символов", async ({ page }) => {
  await page.goto("./#type=recovery");
  const password = page.locator("input[name=password]");
  await password.fill("Test-123");
  await expect(password).toHaveJSProperty("minLength", -1);
  await page.locator("input[name=again]").fill("Test-123");
  await expect(page.locator("form:valid")).toBeVisible();
});
