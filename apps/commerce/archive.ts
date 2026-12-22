import { date, tx, event, id } from "../db";
export function cutoff(now: Date) {
  const d = new Date(now.valueOf() + 10800000);
  const end = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 0),
  ).getUTCDate();
  d.setUTCMonth(d.getUTCMonth() - 1, Math.min(end, d.getUTCDate()));
  return date(d.valueOf() - 10800000);
}
export async function archive(now = new Date()) {
  const boundary = cutoff(now);
  let count = 100;
  while (count === 100)
    count = await tx("commerce", async (q) => {
      const rows = await q(
        "select id from pizzas where state='ACTIVE' and coalesce(lastOrderedAt,createdAt)<? order by id limit 100 FOR UPDATE",
        boundary,
      );
      for (const row of rows) {
        await q(
          "update pizzas set state='ARCHIVED',version=version+1 where id=?",
          row.id,
        );
        await event(q, "catalog.changed.v1", { id: row.id }, id());
      }
      return rows.length;
    });
}
export function schedule() {
  setInterval(() => {
    const d = new Date();
    if (!d.getUTCHours() && !d.getUTCMinutes())
      archive().catch(() => console.error("archive failed"));
  }, 60000).unref();
}
