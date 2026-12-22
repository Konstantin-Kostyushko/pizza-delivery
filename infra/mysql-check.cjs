// Execute inside the disposable Compose test project before the first purchase.
const assert = require("node:assert/strict");
const { tx, insert, id } = require("./apps/db.ts");
const { reports } = require("./apps/commerce/reports.ts");
const rollback = new Error("test finished");
tx("commerce", async (q) => {
  const avg = await reports(q, "customer-averages", {});
  assert.equal(avg.total, 1);
  assert.equal(avg.items[0].avgMinor, 2000);
  assert.equal(avg.items[0].benchmarkMinor, 2000);
  const [x, y, z] = await q(
    "select id from pizzas where state='ACTIVE' order by id limit 3",
  );
  for (const [p, n, status, time] of [
    [x, 2, "NEW", "2024-01-31 21:00:00"],
    [x, 3, "NEW", "2024-02-02 00:00:00"],
    [y, 5, "NEW", "2024-02-28 00:00:00"],
    [z, 9, "CANCELLED", "2024-02-29 05:00:00"],
    [z, 10, "NEW", "2024-02-29 21:00:00"],
  ]) {
    const orderId = id();
    await insert(q, "orders", {
      id: orderId,
      userId: id(),
      createdAt: time,
      status,
      totalMinor: 100,
    });
    await insert(q, "order_items", {
      pizzaId: p.id,
      orderId,
      quantity: n,
      unitMinor: 100,
    });
  }
  const leaders = await reports(q, "top-pizzas", { month: "2024-02" });
  assert.deepEqual(
    leaders.map((i) => i.units),
    [5, 5],
  );
  assert.deepEqual(leaders.map((i) => i.id).sort(), [x.id, y.id].sort());
  throw rollback;
}).catch((e) => {
  if (e !== rollback) {
    console.error(e.code || e.message);
    process.exit(1);
  }
  console.log("MySQL reports passed, fixtures rolled back");
  process.exit(0);
});
