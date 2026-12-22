// Run only on an isolated local stack with no pending log dead letters.
const assert = require("node:assert/strict");
const { id, tx } = require("./apps/db.ts");
const { broker } = require("./apps/rpc.ts");
const { replay } = require("./apps/events.ts");
const { logs } = require("./apps/log-worker/index.ts");
const { MongoClient } = require("mongodb");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function verify() {
  const e = {
    traceId: id(),
    type: "test.logging.v1",
    eventId: id(),
    version: 1,
    occurredAt: new Date(),
    payload: {},
  };
  const ch = await broker();
  const dead = "log-worker.dead";
  assert.equal((await ch.checkQueue(dead)).messageCount, 0);
  const db = new MongoClient("mongodb://mongo:27017")
    .db("pizza")
    .collection("logs");
  const count = () => db.countDocuments({ eventId: e.eventId });
  const bytes = Buffer.from(JSON.stringify(e));
  ch.sendToQueue(dead, bytes, { persistent: true });
  await ch.waitForConfirms();
  await replay("log-worker", true);
  for (let i = 0; i < 30 && !(await count()); i++) await wait(200);
  assert.equal(await count(), 1);
  ch.sendToQueue("log-worker", bytes, { persistent: true });
  await ch.waitForConfirms();
  await wait(1000);
  assert.equal(await count(), 1);
  assert.equal((await ch.checkQueue(dead)).messageCount, 0);
  assert((await db.indexes()).some((i) => i.expireAfterSeconds === 2592000));
  process.env.LOG_DRIVER = "mysql";
  const sql = logs();
  for (let i = 0; i < 2; i++) await sql.write(e);
  const rows = await tx("notifications", (q) =>
    q("select id from logs where id=?", e.eventId),
  );
  assert.equal(rows.length, 1);
  console.log(
    "PASS controlled DLQ replay, duplicate delivery, MongoDB TTL and MySQL log driver",
  );
}
verify()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e.code || e.message);
    process.exit(1);
  });
