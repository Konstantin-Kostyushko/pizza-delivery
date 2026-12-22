import { broker } from "./rpc";
import { tx, date, Row, id } from "./db";
import { anonymize } from "./commerce/orders";
import { logs } from "./log-worker";
import { notify } from "./notifications";
import { refresh } from "./commerce/search";
import { ConfirmChannel } from "amqplib";
const delays = [5000, 30000, 120000];
async function topology(ch: ConfirmChannel) {
  for (const [name, topics] of Object.entries({
    commerceEvents: [
      "identity.deleted.v1",
      "catalog.changed.v1",
      "location.changed.v1",
    ],
    notifications: ["system.critical.v1"],
    "log-worker": ["#"],
  })) {
    await ch.assertQueue(name, { durable: true });
    for (const topic of topics) await ch.bindQueue(name, "pizza.events", topic);
    await ch.assertQueue(name + ".dead", { durable: true });
    for (const ms of delays)
      await ch.assertQueue(name + ".retry." + ms, {
        durable: true,
        messageTtl: ms,
        deadLetterExchange: "",
        deadLetterRoutingKey: name,
      });
  }
  await ch.assertQueue("privateMail", { durable: true, messageTtl: 600000 });
}
export async function publisher(db: string) {
  const ch = await broker();
  await topology(ch);
  if (db === "commerce") await worker("commerceEvents");
  async function pump() {
    try {
      await tx(db, async (q) => {
        const rows = await q(
          "select * from outbox where publishedAt is null order by createdAt limit 50 FOR UPDATE",
        );
        for (const row of rows) {
          const secret = row.type.startsWith("private.");
          if (secret) {
            if (
              Date.now() - Date.parse(JSON.parse(row.payload).occurredAt) <
              600000
            )
              ch.sendToQueue("privateMail", Buffer.from(row.payload), {
                persistent: true,
              });
          } else
            ch.publish("pizza.events", row.type, Buffer.from(row.payload), {
              persistent: true,
            });
          await ch.waitForConfirms();
          if (secret)
            await q("delete from outbox where eventId=?", row.eventId);
          else
            await q(
              "update outbox set publishedAt=? where eventId=?",
              date(),
              row.eventId,
            );
        }
      });
    } catch {
      console.error("outbox unavailable");
    }
    setTimeout(pump, 1000);
  }
  await pump();
}
export async function worker(name: string) {
  const ch = await broker();
  await topology(ch);
  await ch.prefetch(1);
  const store = name === "log-worker" ? logs() : null;
  for (const queue of name === "notifications"
    ? [name, "privateMail"]
    : [name]) {
    await ch.consume(queue, async (m) => {
      if (!m) return;
      try {
        const e: Row = JSON.parse(m.content.toString());
        if (store)
          await store.write({
            eventId: e.eventId,
            timestamp: new Date(),
            level: e.type.startsWith("system.") ? "error" : "info",
            traceId: e.traceId,
            event: e.type,
            service: e.type.split(".")[0],
            redactedContext: {},
          });
        else if (name === "notifications") await notify(e);
        else
          await tx("commerce", async (q) => {
            if (
              (
                await q(
                  "select eventId from inbox where consumer=? and eventId=?",
                  name,
                  e.eventId,
                )
              ).length
            )
              return;
            if (e.type === "identity.deleted.v1")
              await anonymize(q, e.payload.userId);
            else await refresh(q, e);
            await q(
              "insert into inbox(consumer,eventId,processedAt) values(?,?,?)",
              name,
              e.eventId,
              date(),
            );
          });
        ch.ack(m);
      } catch {
        const n = Number(m.properties.headers?.attempt || 0);
        if (queue === "privateMail") {
          if (n < 3) {
            await new Promise((r) => setTimeout(r, delays[n]));
            ch.sendToQueue(queue, m.content, {
              persistent: true,
              headers: { attempt: n + 1 },
            });
          } else console.error("private mail expired");
        } else
          ch.sendToQueue(
            n < 3 ? queue + ".retry." + delays[n] : queue + ".dead",
            m.content,
            { persistent: true, headers: { attempt: n + 1 } },
          );
        await ch.waitForConfirms();
        ch.ack(m);
      }
    });
  }
}
export async function replay(queue: string, send: boolean) {
  if (!["commerceEvents", "notifications", "log-worker"].includes(queue))
    throw Error("queue");
  const ch = await broker();
  console.log((await ch.checkQueue(queue + ".dead")).messageCount);
  if (send) {
    const msg = await ch.get(queue + ".dead");
    if (msg) {
      ch.sendToQueue(queue, msg.content, { persistent: true });
      await ch.waitForConfirms();
      ch.ack(msg);
    }
  }
  await ch.close();
}
