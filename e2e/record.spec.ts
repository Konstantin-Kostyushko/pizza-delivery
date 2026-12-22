import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
test("record buyer journey", async ({ browser, baseURL }) => {
  test.skip(!process.env.PIZZA_VIDEO);
  const password = readFileSync(".local/e2e/password", "utf8");
  const auth = await browser.newContext({ baseURL });
  await auth.request.post("/api/v1/auth/login", {
    headers: { Origin: baseURL! },
    data: { email: "user@pizza.test", password },
  });
  const viewport = { width: 1360, height: 840 };
  const context = await browser.newContext({
    baseURL,
    storageState: await auth.storageState(),
    viewport,
    recordVideo: { dir: "test-results/record", size: viewport },
  });
  const page = await context.newPage();
  const pause = () => page.waitForTimeout(1400);
  await page.goto("/menu");
  await expect(page.locator("article")).toHaveCount(8);
  await pause();
  await page.getByText("Пепперони", { exact: true }).click();
  await pause();
  await page.getByText("Добавить").click();
  await pause();
  await page.getByText(/Корзина · [1-9]/).click();
  await pause();
  await page
    .getByLabel("Промокод")
    .pressSequentially("PIZZA10", { delay: 120 });
  await page.getByText("Применить").click();
  await pause();
  await page.getByText("Оформить заказ").click();
  await pause();
  await page
    .getByLabel("Адрес доставки")
    .pressSequentially("Минск, улица Примерная, 1", { delay: 70 });
  await pause();
  await page.getByText("Подтвердить заказ").click();
  await expect(page.locator(".current")).toContainText("Новый");
  await pause();
  await pause();
  const video = page.video()!;
  await context.close();
  await video.saveAs("docs/demo/purchase.webm");
  await auth.close();
});
