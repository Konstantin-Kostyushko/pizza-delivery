import amqp from "amqplib";
import { env, id } from "./db";
import { Failure, RequestData } from "../packages/contracts";
export type Handler = (r: RequestData) => Promise<any>;
export async function broker() {
  const conn = await amqp.connect({
    hostname: "rabbit",
    username: "pizza",
    password: env.MQ_PASSWORD,
  });
  conn.on("close", () => process.exit(1));
  const ch = await conn.createConfirmChannel();
  await ch.assertExchange("pizza.events", "topic", { durable: true });
  return ch;
}
export async function serve(name: string, handler: Handler) {
  const ch = await broker();
  await ch.assertQueue(name, { durable: false, autoDelete: true });
  await ch.prefetch(12);
  await ch.consume(name, async (m) => {
    if (!m) return;
    const { replyTo, correlationId } = m.properties;
    const { deadline, data } = JSON.parse(m.content.toString());
    let response;
    try {
      if (deadline < Date.now())
        throw new Failure(504, "Время ожидания истекло");
      response = { result: await handler(data) };
    } catch (e: any) {
      if (!(e instanceof Failure)) {
        const critical = {
          eventId: id(),
          type: "system.critical.v1",
          version: 1,
          occurredAt: new Date(),
          traceId: data.traceId,
          payload: { service: name },
        };
        ch.publish(
          "pizza.events",
          critical.type,
          Buffer.from(JSON.stringify(critical)),
          { persistent: true },
        );
      }
      response = {
        error:
          e instanceof Failure
            ? { status: e.status, message: e.message, code: e.code }
            : { status: 500, message: "Ошибка сервиса" },
      };
    }
    ch.sendToQueue(replyTo, Buffer.from(JSON.stringify(response)), {
      correlationId,
    });
    ch.ack(m);
  });
}
export async function client() {
  const ch = await broker(),
    pending = new Map<string, (r: any) => void>();
  const { queue } = await ch.assertQueue("", { exclusive: true });
  await ch.consume(
    queue,
    (m) => {
      if (m)
        pending.get(m.properties.correlationId)?.(
          JSON.parse(m.content.toString()),
        );
    },
    { noAck: true },
  );
  ch.on("return", (m) =>
    pending.get(m.properties.correlationId)?.({
      error: { status: 503, message: "Сервис недоступен" },
    }),
  );
  return (name: string, data: RequestData) =>
    new Promise<any>((resolve, reject) => {
      const correlationId = id();
      const timer = setTimeout(() => {
        pending.delete(correlationId);
        reject(new Failure(504, "Время ожидания истекло"));
      }, 5000);
      pending.set(correlationId, ({ error, result }) => {
        clearTimeout(timer);
        pending.delete(correlationId);
        error
          ? reject(new Failure(error.status, error.message, error.code))
          : resolve(result);
      });
      ch.sendToQueue(
        name,
        Buffer.from(JSON.stringify({ data, deadline: Date.now() + 5000 })),
        { mandatory: true, replyTo: queue, correlationId, expiration: 5000 },
      );
    });
}
