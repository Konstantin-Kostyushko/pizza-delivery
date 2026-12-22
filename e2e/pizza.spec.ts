import { test, expect, Page } from "@playwright/test";
import { readFileSync } from "node:fs";
const output = process.env.CI ? "test-results/docker/" : "docs/demo/";
const password = process.env.CI
  ? readFileSync(".env", "utf8").match(/^DEMO_PASSWORD=(.+)$/m)![1]
  : readFileSync(".local/e2e/password", "utf8");
async function login(p: Page, role: string) {
  await p.goto("/login");
  await p.getByLabel("Электронная почта").fill(role + "@pizza.test");
  await p.getByLabel(/Пароль/).fill(password);
  await p.getByText("Войти", { exact: true }).click();
  await expect(p).toHaveURL(
    new RegExp(role === "admin" ? "/admin/orders" : "/menu"),
  );
}
test("customer orders, admin completes delivery", async ({
  page: p,
  browser,
}) => {
  await login(p, "user");
  await expect(p.locator("article")).toHaveCount(8);
  for (const width of [360, 768, 1440]) {
    await p.setViewportSize({ width, height: 960 });
    await p.evaluate(() =>
      Promise.all(Array.from(document.images, (img) => img.decode())),
    );
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
      width,
    );
    await p.screenshot({
      path: output + "menu-" + width + ".png",
      fullPage: true,
    });
  }
  const mobile = !!process.env.PIZZA_MOBILE;
  if (mobile) await p.setViewportSize({ width: 360, height: 800 });
  await p.getByText("Добавить").first().click();
  await p.getByText(/Корзина · [1-9]/).click();
  if ((await p.getByLabel("Промокод").count()) === 0)
    await p.waitForTimeout(300);
  if (await p.getByLabel("Промокод").count()) {
    await p.getByLabel("Промокод").fill("PIZZA10");
    await p.getByText("Применить").click();
    await expect(p.getByText("Убрать PIZZA10")).toBeVisible();
  }
  await p.getByText("Оформить заказ").click();
  await p.getByLabel("Адрес доставки").fill("Минск, улица Примерная, 1");
  await p.screenshot({
    path: mobile ? output + "checkout-mobile.png" : output + "checkout.png",
    fullPage: true,
  });
  await p.getByText("Подтвердить заказ").click();
  await expect(p).toHaveURL(/orders\//);
  const number = p.url().split("/").pop()!.slice(0, 8);
  const a = await browser.newPage();
  if (mobile) await a.setViewportSize({ width: 360, height: 800 });
  await login(a, "admin");
  await a.getByText("№ " + number, { exact: true }).click();
  for (const status of ["Подтверждён", "Готовится", "В пути", "Завершён"])
    await a.getByRole("button", { name: status, exact: true }).click();
  await expect(a.locator(".current")).toContainText("Завершён");
  await a.getByText("Отчёты").click();
  await expect(a.locator("td").first()).toBeVisible();
  await a.screenshot({
    path: mobile ? output + "reports-mobile.png" : output + "reports.png",
    fullPage: true,
  });
  await expect(p.locator(".current")).toContainText("Завершён", {
    timeout: 14000,
  });
  if (mobile)
    for (const page of [a, p])
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(360);
  await a.close();
});
