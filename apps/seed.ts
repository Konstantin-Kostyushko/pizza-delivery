import { tx, insert, id, date, root, env, media, local } from "./db";
import { menu, art } from "../packages/testing/fixtures";
import { mkdirSync, existsSync, writeFileSync, readFileSync } from "node:fs";
import sharp from "sharp";
import argon from "argon2";
export async function seed() {
  if (!local && env.NODE_ENV !== "development") throw Error("dev only");
  mkdirSync(media, { recursive: true });
  const file = root + "/password";
  if (local && !existsSync(file)) writeFileSync(file, id());
  const passwordHash = await argon.hash(
    local ? readFileSync(file, "utf8") : env.DEMO_PASSWORD!,
  );
  const buyers: string[] = [];
  await tx("identity", async (q) => {
    for (const [i, name] of ["Админ", "Анна", "Иван", "Лев"].entries()) {
      const email = ["admin", "user", "ivan", "lev"][i] + "@pizza.test";
      const userId = "00000000-0000-4000-8000-00000000000" + i;
      if (
        !(await q("select id from users where id=? or email=?", userId, email))
          .length
      )
        await insert(q, "users", {
          id: userId,
          email,
          passwordHash,
          firstName: name,
          lastName: "Демо",
          role: i ? "USER" : "ADMIN",
        });
      if (i) buyers.push(userId);
    }
  });
  await tx("commerce", async (q) => {
    if ((await q("select id from pizzas limit 1")).length) return;
    const pizzas = [];
    for (const [i, [name, description, priceMinor]] of menu.entries()) {
      const pizzaId = id(),
        imageKey = id() + ".webp";
      await sharp(art(i))
        .webp()
        .toFile(media + "/" + imageKey);
      await insert(q, "pizzas", {
        id: pizzaId,
        name,
        description,
        priceMinor,
        imageKey,
        state: "ACTIVE",
        createdAt: date(Date.now() - 1000 * i),
      });
      pizzas.push(pizzaId);
      for (const part of description.split(/, | и /)) {
        const ingredientId =
          (await q("select id from ingredients where name=?", part))[0]?.id ||
          id();
        await q(
          "INSERT IGNORE INTO ingredients(id,name) VALUES (?,?)",
          ingredientId,
          part,
        );
        await insert(q, "pizza_ingredients", { pizzaId, ingredientId });
      }
    }
    for (const [name, address, description] of [
      ["Центр", "Независимости, 18", "Рядом с метро"],
      ["Восток", "Мстиславца, 9", "У парка"],
    ])
      await insert(q, "locations", {
        id: id(),
        name,
        address,
        description,
        active: 1,
      });
    for (const code of ["PIZZA10", "EXPIRED"])
      await insert(q, "promotions", {
        id: id(),
        code,
        percent: 10,
        startsAt: "2020-01-01 00:00:00",
        endsAt:
          code === "EXPIRED" ? "2021-01-01 00:00:00" : "2099-01-01 00:00:00",
        enabled: 1,
      });
    const now = new Date(),
      createdAt = date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15),
      );
    for (const [i, n] of [1, 2, 3, 3, 1, 1, 1].entries()) {
      const orderId = id(),
        userId = buyers[i < 3 ? 0 : i === 3 ? 1 : 2];
      await insert(q, "orders", {
        id: orderId,
        userId,
        status: "COMPLETED",
        fulfillment: "DELIVERY",
        paymentMethod: "CASH",
        subtotalMinor: n * 1000,
        totalMinor: n * 1000,
        discountMinor: 0,
        createdAt,
      });
      await insert(q, "order_items", {
        orderId,
        pizzaId: pizzas[0],
        nameSnapshot: menu[0][0],
        unitMinor: 1000,
        quantity: n,
      });
      await insert(q, "order_history", {
        id: id(),
        orderId,
        toStatus: "COMPLETED",
        actorId: userId,
        createdAt,
      });
    }
  });
}
