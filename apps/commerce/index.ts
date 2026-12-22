import { search, connect, cached } from "./search";
import { schedule } from "./archive";
import { reports } from "./reports";
import { orders } from "./orders";
import { tx, insert, id, date, event, Query, Row } from "../db";
import { RequestData, check } from "../../packages/contracts";
import { page, dbError } from "../common";
import { initMedia, change } from "./images";
export async function setup() {
  schedule();
  void connect();
  await initMedia();
}
export async function commerce(r: RequestData): Promise<any> {
  const { method, path, query, body: b, traceId } = r;
  const admin = path.startsWith("admin/");
  const [table, pid, sub] = path.replace(/^admin\//, "").split("/");
  if (table === "pizzas" && method === "DELETE")
    return change(pid).catch(dbError);
  return tx("commerce", async (q) => {
    if (path === "ready") return q("select 1");
    if (table === "reports") return reports(q, path, query);
    if (["orders", "users", "cart", "anonymize"].includes(table))
      return orders(q, r);
    check(
      ["pizzas", "ingredients", "promotions", "locations"].includes(table),
      404,
    );
    const pizza = table === "pizzas";
    if (method === "GET") {
      const where = admin
        ? pizza
          ? "state!='DELETED'"
          : "1=1"
        : pizza
          ? "state='ACTIVE'"
          : "active=1";
      if (pid) {
        const [p] = await q(
          "select * from pizzas where id=? and " + where,
          pid,
        );
        check(p, 404, "Пицца недоступна");
        p.ingredients = await q(
          "select i.* from ingredients i join pizza_ingredients j on i.id=j.ingredientId where j.pizzaId=?",
          pid,
        );
        return p;
      }
      const like = "%" + (query.q || "") + "%";
      const ids = query.q && !admin ? await search(table, query.q) : null;
      const filter = ids
        ? ids.length
          ? " and id in (" + ids.map(() => "?").join(",") + ")"
          : " and 1=0"
        : query.q
          ? " and (name like ? or description like ?)"
          : "";
      const load = () =>
        page(
          q,
          query,
          table + " where " + where + filter,
          ids ?? (query.q ? [like, like] : []),
        );
      const result =
        pizza && !admin && !query.q
          ? await cached(
              JSON.stringify([
                query,
                await q("select id,version,state from pizzas order by id"),
              ]),
              load,
            )
          : await load();
      if (pizza && result.items.length) {
        const rows = await q(
          "select i.name,i.id,j.pizzaId from ingredients i join pizza_ingredients j on i.id=j.ingredientId where j.pizzaId in (" +
            result.items.map(() => "?").join(",") +
            ")",
          ...result.items.map((p) => p.id),
        );
        for (const p of result.items)
          p.ingredients = rows.filter((i) => i.pizzaId === p.id);
      }
      return { ...result, degraded: !!query.q && !ids };
    }
    const uid = pid || id();
    const [old] = pid
      ? await q("select * from " + table + " where id=? FOR UPDATE", uid)
      : [];
    if (pid) check(old && old.state !== "DELETED", 404);
    if (method === "DELETE") {
      await q("delete from ingredients where id=?", pid);
      return;
    }
    for (const k of ["active", "enabled"]) if (k in b) b[k] = Number(b[k]);
    for (const k of ["startsAt", "endsAt"])
      if (k in b) b[k] = date(Date.parse(b[k]));
    if (table === "promotions")
      check(
        (b.startsAt ?? old?.startsAt) < (b.endsAt ?? old?.endsAt),
        422,
        "Проверьте срок действия",
      );
    if (method === "POST")
      await insert(q, table, {
        id: uid,
        ...b,
        ...(pizza ? { state: "DRAFT" } : {}),
      });
    else {
      if (sub === "ingredients") {
        await q("delete from pizza_ingredients where pizzaId=?", pid);
        for (const ingredientId of new Set(b.ingredientIds))
          await insert(q, "pizza_ingredients", { pizzaId: pid, ingredientId });
        delete b.ingredientIds;
      }
      if (pizza) {
        const complete =
          old.imageKey &&
          (b.description === undefined ? old.description : b.description) &&
          (
            await q(
              "select ingredientId from pizza_ingredients where pizzaId=?",
              pid,
            )
          ).length;
        check(
          complete || b.state !== "ACTIVE" || b.description === null,
          422,
          "Добавьте фото, описание и состав",
        );
        if (!complete) b.state = "DRAFT";
      }
      if (pizza || table === "locations") b.version = old.version + 1;
      check(Object.keys(b).length);
      await q(
        "update " +
          table +
          " set " +
          Object.keys(b)
            .map((k) => k + "=?")
            .join(",") +
          " where id=?",
        ...Object.values(b),
        uid,
      );
    }
    if (pizza || table === "locations")
      await event(
        q,
        pizza ? "catalog.changed.v1" : "location.changed.v1",
        { id: uid },
        traceId,
      );
    return (await q("select * from " + table + " where id=?", uid))[0];
  }).catch(dbError);
}
