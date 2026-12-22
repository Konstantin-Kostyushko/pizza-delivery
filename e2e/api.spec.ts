import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
test("ownership, cart mutations, rollback, parallel checkout and revocation", async ({
  request,
  baseURL,
  playwright,
}) => {
  const email = randomUUID() + "@pizza.test",
    password = randomUUID();
  const auth = { email, password },
    account = { ...auth, firstName: "Тест", lastName: "Покупатель" };
  let csrf = "";
  const send = async (
    path: string,
    method = "GET",
    data?: any,
    status = 200,
    key?: string,
  ) => {
    const response = await request.fetch("/api/v1/" + path, {
      method,
      data,
      headers: {
        Origin: baseURL!,
        "x-csrf-token": csrf,
        ...(key ? { "Idempotency-Key": key } : {}),
      },
    });
    expect(
      response.status(),
      path + " " + (response.status() !== status ? await response.text() : ""),
    ).toBe(status);
    return response.json().catch(() => ({}));
  };
  await send("me", "GET", undefined, 401);
  await send("auth/register", "POST", { ...account, role: "ADMIN" }, 400);
  await send("auth/register", "POST", account, 201);
  await send("auth/register", "POST", account, 409);
  csrf = (await send("auth/login", "POST", auth)).csrf;
  await send("admin/users", "GET", undefined, 403);
  const pizzaId = (await send("pizzas?q=" + encodeURIComponent("Пепперони")))
    .items[0].id;
  const add = () => send("cart/items", "POST", { pizzaId, quantity: 1 }, 201);
  await add();
  await add();
  expect((await send("cart")).items[0].quantity).toBe(2);
  await send("cart/items/" + pizzaId, "PATCH", { quantity: 3 });
  expect((await send("cart")).items[0].quantity).toBe(3);
  await send("cart/items/" + pizzaId, "DELETE", undefined, 204);
  await add();
  await send("cart", "DELETE", undefined, 204);
  expect((await send("cart")).items).toEqual([]);
  await add();
  await send("cart/promo", "PUT", { code: "EXPIRED" }, 422);
  await send("cart/promo", "PUT", { code: "pizza10" });
  const cart = await send("cart");
  const locationId = (await send("locations?q=" + encodeURIComponent("метро")))
    .items[0].id;
  const b = {
    cartVersion: cart.version,
    expectedTotalMinor: cart.totalMinor,
    fulfillment: "PICKUP",
    locationId,
    paymentMethod: "CARD_ON_RECEIPT",
  };
  const key = randomUUID();
  await send("orders", "POST", { ...b, expectedTotalMinor: 0 }, 409, key);
  expect((await send("cart")).version).toBe(cart.version);
  const [a, c] = await Promise.all([
    send("orders", "POST", b, 201, key),
    send("orders", "POST", b, 201, key),
  ]);
  expect(a).toEqual(c);
  await send("orders", "POST", { ...b, comment: "изменение" }, 409, key);
  await send("orders", "POST", b, 409, randomUUID());
  expect((await send("orders")).total).toBe(1);
  await add();
  const fresh = await send("cart");
  const responses = await Promise.all(
    [randomUUID(), randomUUID()].map((k) =>
      request.post("/api/v1/orders", {
        data: {
          ...b,
          cartVersion: fresh.version,
          expectedTotalMinor: fresh.totalMinor,
        },
        headers: {
          Origin: baseURL!,
          "x-csrf-token": csrf,
          "Idempotency-Key": k,
        },
      }),
    ),
  );
  expect(responses.map((res) => res.status()).sort()).toEqual([201, 409]);
  expect((await send("orders")).total).toBe(2);
  const other = await playwright.request.newContext({ baseURL });
  const demo = process.env.CI
    ? readFileSync(".env", "utf8").match(/^DEMO_PASSWORD=(.+)$/m)![1]
    : readFileSync(".local/e2e/password", "utf8");
  const result = await other.post("/api/v1/auth/login", {
    headers: { Origin: baseURL! },
    data: { email: "ivan@pizza.test", password: demo },
  });
  expect(result.status()).toBe(200);
  expect((await other.get("/api/v1/orders/" + a.id)).status()).toBe(404);
  expect((await (await other.get("/api/v1/cart")).json()).items).toEqual([]);
  await other.dispose();
  await send("me", "DELETE", { password }, 204);
  await send("me", "GET", undefined, 401);
  await send("auth/login", "POST", auth, 401);
});
