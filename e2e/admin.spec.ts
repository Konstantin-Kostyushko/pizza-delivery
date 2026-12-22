import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
test("admin draft, validated upload, ingredient constraint, publication, deletion", async ({
  request,
  baseURL,
}) => {
  const password = process.env.CI
    ? readFileSync(".env", "utf8").match(/^DEMO_PASSWORD=(.+)$/m)![1]
    : readFileSync(".local/e2e/password", "utf8");
  const login = await request.post("/api/v1/auth/login", {
    data: { email: "admin@pizza.test", password },
    headers: { Origin: baseURL! },
  });
  const headers = {
    Origin: baseURL!,
    "x-csrf-token": (await login.json()).csrf,
  };
  const send = async (
    method: string,
    path: string,
    data?: any,
    status = 200,
  ) => {
    const response = await request.fetch("/api/v1/admin/" + path, {
      method,
      headers,
      data,
    });
    expect(response.status(), path).toBe(status);
    return response.json().catch(() => ({}));
  };
  expect((await request.get("/api/v1/cart")).status()).toBe(403);
  expect(
    (
      await request.post("/api/v1/admin/pizzas", {
        headers: { Origin: baseURL! },
        data: {},
      })
    ).status(),
  ).toBe(403);
  const draft = await send(
    "POST",
    "pizzas",
    { name: "Тест", description: "Сыр", priceMinor: 999 },
    201,
  );
  const path = "pizzas/" + draft.id;
  await send("PATCH", path, { state: "ACTIVE" }, 422);
  const part = await send(
    "POST",
    "ingredients",
    { name: crypto.randomUUID() },
    201,
  );
  await send("PUT", path + "/ingredients", { ingredientIds: [part.id] });
  await send("DELETE", "ingredients/" + part.id, undefined, 409);
  const upload = (buffer: Buffer) =>
    request.put("/api/v1/admin/" + path + "/image", {
      headers,
      multipart: {
        image: { name: "pizza.webp", mimeType: "image/webp", buffer },
      },
    });
  expect((await upload(Buffer.from("invalid"))).status()).toBe(415);
  expect(
    (await upload(readFileSync("apps/web/public/slice.webp"))).status(),
  ).toBe(200);
  expect((await send("PATCH", path, { state: "ACTIVE" })).state).toBe("ACTIVE");
  expect((await send("PATCH", path, { description: null })).state).toBe(
    "DRAFT",
  );
  await send("PUT", path + "/ingredients", { ingredientIds: [] });
  await send("DELETE", "ingredients/" + part.id, undefined, 204);
  await send("DELETE", path, undefined, 204);
});
