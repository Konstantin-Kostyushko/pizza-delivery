import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
test("catalog, pickup search and local account mail", async ({
  request,
  baseURL,
}) => {
  const mode = process.env.PIZZA_STACK;
  test.skip(!mode);
  const email = randomUUID() + "@pizza.test",
    password = randomUUID();
  const headers = { Origin: baseURL! };
  const auth = { email, password };
  expect(
    (
      await request.post("/api/v1/auth/register", {
        headers,
        data: { ...auth, firstName: "Проверка", lastName: "Демо" },
      })
    ).status(),
  ).toBe(201);
  const login = await request.post("/api/v1/auth/login", {
    headers,
    data: auth,
  });
  expect(login.status()).toBe(200);
  const csrf = (await login.json()).csrf;
  const mail = async (text: string) => {
    await expect
      .poll(
        async () => {
          const r = await request.get(
            "http://127.0.0.1:8025/api/v1/messages?limit=100",
          );
          const inbox = await r.json();
          return inbox.messages.some(
            (m: any) =>
              m.To.some((t: any) => t.Address === email) &&
              m.Snippet.includes(text),
          );
        },
        { timeout: 20000 },
      )
      .toBe(true);
  };
  if (mode === "full") await mail("Добро пожаловать");
  for (const [path, q] of [
    ["pizzas", "Пепперони"],
    ["locations", "метро"],
  ]) {
    await expect
      .poll(
        async () => {
          const res = await request.get("/api/v1/" + path, { params: { q } });
          const data = await res.json();
          return [res.status(), data.total, data.degraded];
        },
        { timeout: 20000 },
      )
      .toEqual([200, 1, mode !== "full"]);
  }
  for (const path of ["cart", "pizzas", "cart", "pizzas"]) {
    expect((await request.get("/api/v1/" + path)).status()).toBe(200);
  }
  expect(
    (
      await request.delete("/api/v1/me", {
        headers: { ...headers, "x-csrf-token": csrf },
        data: { password },
      })
    ).status(),
  ).toBe(204);
  if (mode === "full") await mail("аккаунт удалён");
});
