import nodemailer from "nodemailer";
import { tx, date, Row, env } from "../db";
const smtp = nodemailer.createTransport({
  host: "mailpit",
  port: 1025,
  ignoreTLS: true,
});
export async function notify(e: Row) {
  const critical = e.type === "system.critical.v1";
  if (!critical && Date.now() - Date.parse(e.occurredAt) > 600000) return;
  const text = critical
    ? "Сбой сервиса Pizza Delivery · " + e.traceId
    : e.type.includes("welcome")
      ? "Добро пожаловать в Корочку!"
      : "Ваш аккаунт удалён.";
  const recipientId = e.payload.userId || "operator";
  for (const channel of critical && env.TELEGRAM_TOKEN && env.TELEGRAM_CHAT
    ? ["email", "telegram"]
    : ["email"]) {
    const args = [e.eventId, channel, recipientId];
    const skip = await tx("notifications", async (q) => {
      await q(
        "INSERT IGNORE INTO deliveries(eventId,channel,recipientId,status) values(?,?,?,'PENDING')",
        ...args,
      );
      const [row] = await q(
        "select status from deliveries where eventId=? and channel=? and recipientId=? FOR UPDATE",
        ...args,
      );
      if (row.status === "SENT") return true;
      await q(
        "update deliveries set attempts=attempts+1 where eventId=? and channel=? and recipientId=?",
        ...args,
      );
    });
    if (skip) continue;
    if (channel === "email")
      await smtp.sendMail({
        from: "demo@pizza.test",
        to: critical ? "operator@pizza.test" : e.payload.email,
        subject: "Корочка",
        text,
      });
    else {
      const response = await fetch(
        "https://api.telegram.org/bot" + env.TELEGRAM_TOKEN + "/sendMessage",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT, text }),
          signal: AbortSignal.timeout(5000),
        },
      );
      if (!response.ok) throw Error("delivery");
    }
    await tx("notifications", (q) =>
      q(
        "update deliveries set status='SENT',sentAt=? where eventId=? and channel=? and recipientId=?",
        date(),
        ...args,
      ),
    );
  }
}
