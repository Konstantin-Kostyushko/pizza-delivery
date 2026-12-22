import { cached } from "./search";
import { check, RequestData, next } from "../../packages/contracts";
import { Query, Row, id, date, hash, insert, event, local } from "../db";
import { page } from "../common";
import { quantity, validPromo, totals } from "./cart";
export async function lock(q: Query, uid: string) {
  await q(
    local
      ? "INSERT IGNORE INTO carts(userId) VALUES (?)"
      : "INSERT INTO carts(userId) VALUES (?) ON DUPLICATE KEY UPDATE userId=userId",
    uid,
  );
  return (await q("select * from carts where userId=? FOR UPDATE", uid))[0];
}
export async function anonymize(q: Query, uid: string) {
  await lock(q, uid);
  await q("delete from cart_items where userId=?", uid);
  await q(
    "update carts set blockedAt=?,promoId=null where userId=?",
    date(),
    uid,
  );
  await q("update orders set address=null,comment=null where userId=?", uid);
}
export async function orders(q: Query, r: RequestData) {
  const { path, method, query, body: b, key, traceId } = r,
    uid = r.user!.id;
  if (path === "anonymize") return anonymize(q, uid);
  const admin = path.startsWith("admin/");
  const [, pid] = path.replace(/^admin\//, "").split("/");
  if (path.includes("orders") && method !== "POST") {
    if (pid && !path.startsWith("admin/users/")) {
      const [o] = await q("select * from orders where id=? FOR UPDATE", pid);
      check(o && (admin || o.userId === uid), 404, "Заказ не найден");
      if (method === "PATCH") {
        check(
          o.status === b.expectedStatus &&
            next(o.fulfillment, o.status).includes(b.status),
          409,
          "Статус изменился или переход недоступен",
        );
        await q("update orders set status=? where id=?", b.status, pid);
        await insert(q, "order_history", {
          id: id(),
          orderId: pid,
          actorId: uid,
          fromStatus: o.status,
          toStatus: b.status,
        });
        await event(
          q,
          "order.status_changed.v1",
          { orderId: pid, status: b.status },
          traceId,
        );
        o.status = b.status;
      }
      o.items = await q("select * from order_items where orderId=?", pid);
      o.history = await q(
        "select * from order_history where orderId=? order by createdAt",
        pid,
      );
      return o;
    }
    const where = ["1=1"],
      args = [];
    const owner = admin ? pid || query.userId : uid;
    if (owner) {
      where.push("userId=?");
      args.push(owner);
    }
    if (query.status) {
      where.push("status=?");
      args.push(query.status);
    }
    if (query.activeOnly === "true")
      where.push("status not in ('CANCELLED','COMPLETED')");
    return page(q, query, "orders where " + where.join(" AND "), args);
  }
  const cart = await lock(q, uid);
  check(!cart.blockedAt, 403);
  const checkout = path === "orders";
  const requestHash = hash(JSON.stringify(b));
  if (checkout) {
    const [prior] = await q(
      "select * from idempotency where userId=? and requestKey=? FOR UPDATE",
      uid,
      key,
    );
    if (prior) {
      check(
        prior.requestHash === requestHash,
        409,
        "Этот ключ уже использован",
      );
      return JSON.parse(prior.responseJson);
    }
    check(cart.version === b.cartVersion, 409, "Обновите корзину");
  }
  const clear = async () => {
    await q("delete from cart_items where userId=?", uid);
    await q("update carts set promoId=null where userId=?", uid);
  };
  if (!checkout && method !== "GET") {
    if (path === "cart") await clear();
    else if (path === "cart/promo") {
      const [promo] =
        method === "PUT"
          ? await q("select * from promotions where code=? FOR UPDATE", b.code)
          : [];
      check(
        method === "DELETE" || validPromo(promo, date()),
        422,
        "Промокод недействителен",
      );
      await q(
        "update carts set promoId=? where userId=?",
        promo?.id || null,
        uid,
      );
    } else {
      const pizzaId = b.pizzaId || path.split("/")[2];
      const rows = await q("select * from cart_items where userId=?", uid);
      const current = rows.find((p) => p.pizzaId === pizzaId);
      if (method !== "POST") check(current, 404);
      if (method === "DELETE")
        await q(
          "delete from cart_items where pizzaId=? and userId=?",
          pizzaId,
          uid,
        );
      else {
        check(
          (
            await q(
              "select id from pizzas where id=? and state='ACTIVE' FOR UPDATE",
              pizzaId,
            )
          ).length,
          422,
          "Пицца недоступна",
        );
        const n =
          method === "POST"
            ? quantity(current?.quantity || 0, b.quantity, rows.length)
            : b.quantity;
        if (current)
          await q(
            "update cart_items set quantity=? where userId=? and pizzaId=?",
            n,
            uid,
            pizzaId,
          );
        else
          await insert(q, "cart_items", { pizzaId, userId: uid, quantity: n });
      }
    }
    await q("update carts set version=version+1 where userId=?", uid);
    return { version: cart.version + 1 };
  }
  const items = await q(
    "select i.pizzaId,i.quantity,p.name,p.priceMinor,p.state from cart_items i join pizzas p on p.id=i.pizzaId where i.userId=? order by i.pizzaId FOR UPDATE",
    uid,
  );
  const [promo] = cart.promoId
    ? await q("select * from promotions where id=? FOR UPDATE", cart.promoId)
    : [];
  const invalidPromo = !!promo && !validPromo(promo, date());
  const amounts = totals(items, invalidPromo ? 0 : promo?.percent || 0);
  if (!checkout)
    return cached(
      JSON.stringify([uid, cart.version, items, promo, invalidPromo]),
      async () => ({
        items,
        version: cart.version,
        ...amounts,
        promoCode: promo?.code,
        invalidPromo,
      }),
    );
  check(
    items.length && items.every((i) => i.state === "ACTIVE"),
    422,
    "Проверьте доступность пицц",
  );
  check(!invalidPromo, 422, "Срок промокода истёк");
  check(
    amounts.totalMinor === b.expectedTotalMinor,
    409,
    "Стоимость изменилась. Обновите корзину",
  );
  let locationSnapshot = null;
  if (b.fulfillment === "PICKUP") {
    const [location] = await q(
      "select * from locations where id=? and active=1 FOR UPDATE",
      b.locationId,
    );
    check(location, 422, "Пункт закрыт");
    locationSnapshot = location.name + " · " + location.address;
  }
  const orderId = id(),
    result = { id: orderId, status: "NEW", ...amounts };
  await insert(q, "orders", {
    ...result,
    userId: uid,
    address: b.address ?? null,
    locationId: b.locationId ?? null,
    locationSnapshot,
    fulfillment: b.fulfillment,
    paymentMethod: b.paymentMethod,
    comment: b.comment ?? null,
    promoCode: promo?.code ?? null,
  });
  for (const i of items) {
    await insert(q, "order_items", {
      orderId,
      pizzaId: i.pizzaId,
      nameSnapshot: i.name,
      quantity: i.quantity,
      unitMinor: i.priceMinor,
    });
    await q("update pizzas set lastOrderedAt=? where id=?", date(), i.pizzaId);
  }
  await insert(q, "order_history", {
    id: id(),
    orderId,
    toStatus: "NEW",
    actorId: uid,
  });
  await insert(q, "idempotency", {
    userId: uid,
    requestKey: key,
    requestHash,
    orderId,
    responseJson: JSON.stringify(result),
    expiresAt: date(Date.now() + 86400000),
  });
  await event(q, "order.created.v1", { orderId }, traceId);
  await clear();
  await q("update carts set version=version+1 where userId=?", uid);
  return result;
}
