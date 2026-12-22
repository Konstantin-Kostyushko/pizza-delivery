import assert from "node:assert/strict";
import { tx, migrate, media, id, insert } from "../apps/db";
import { seed } from "../apps/seed";
import { reports } from "../apps/commerce/reports";
import { change, read, initMedia } from "../apps/commerce/images";
import { rename } from "node:fs/promises";
async function main() {
  await migrate();
  await seed();
  await seed();
  await tx("commerce", async (q) => {
    const avg = (await reports(q, "customer-averages", {})) as any;
    assert.equal(avg.total, 1);
    assert.equal(avg.items[0].benchmarkMinor, 2000);
    assert.equal(avg.items[0].avgMinor, 2000);
    const [x, y, z] = await q("select id from pizzas");
    for (const [p, n, status, time] of [
      [x, 2, "NEW", "2024-01-31 21:00:00"],
      [x, 3, "NEW", "2024-02-02 00:00:00"],
      [y, 5, "NEW", "2024-02-28 00:00:00"],
      [z, 9, "CANCELLED", "2024-02-29 05:00:00"],
      [z, 10, "NEW", "2024-02-29 21:00:00"],
    ] as const) {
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
    const leaders = (await reports(q, "top-pizzas", {
      month: "2024-02",
    })) as any[];
    assert.deepEqual(
      leaders.map((i) => i.units),
      [5, 5],
    );
    assert.deepEqual(leaders.map((i) => i.id).sort(), [x.id, y.id].sort());
  });
  const [p] = await tx("commerce", (q) => q("select * from pizzas limit 1"));
  const original = await read(p.id);
  await assert.rejects(
    change(p.id, null, async () => {
      throw Error("disk failure");
    }),
    { code: "IMAGE_DELETE_FAILED" },
  );
  assert.deepEqual(await read(p.id), original);
  const stagedKey = id() + ".bak";
  await tx("commerce", (q) =>
    insert(q, "file_jobs", {
      id: id(),
      phase: "PREPARED",
      pizzaId: p.id,
      originalKey: p.imageKey,
      stagedKey,
    }),
  );
  await rename(media + "/" + p.imageKey, media + "/" + stagedKey);
  await initMedia();
  assert.deepEqual(await read(p.id), original);
  await change(p.id);
  await assert.rejects(read(p.id), { status: 404 });
  console.log(
    "PASS seed, averages, leaders, boundaries, failure, recovery and deletion",
  );
}
main();
