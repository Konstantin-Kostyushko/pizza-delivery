import { MongoClient } from "mongodb";
import { env, tx, insert, Row } from "../db";
export interface LogStore {
  write(entry: Row): Promise<void>;
}
export class SqlStore implements LogStore {
  async write(entry: Row) {
    await tx("notifications", async (q) => {
      await q(
        "INSERT IGNORE INTO logs(id,traceId,payload) values(?,?,?)",
        entry.eventId,
        entry.traceId,
        JSON.stringify(entry),
      );
      await q(
        "delete from logs where createdAt<DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY)",
      );
    });
  }
}
export class MongoStore implements LogStore {
  private db = new MongoClient("mongodb://mongo:27017")
    .db("pizza")
    .collection("logs");
  async write(entry: Row) {
    await this.db.createIndex(
      { timestamp: 1 },
      { expireAfterSeconds: 2592000 },
    );
    await this.db.createIndex({ traceId: 1 });
    await this.db.updateOne(
      { eventId: entry.eventId },
      { $setOnInsert: entry },
      { upsert: true },
    );
  }
}
export const logs = (): LogStore =>
  env.LOG_DRIVER === "mysql" ? new SqlStore() : new MongoStore();
