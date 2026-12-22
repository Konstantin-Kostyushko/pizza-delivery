import mysql from "mysql2/promise";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdirSync } from "node:fs";
import { randomUUID, createHash } from "node:crypto";
export const env = process.env,
  local = process.argv[2] === "local",
  id = randomUUID,
  hash = (s: string) => createHash("sha256").update(s).digest("hex"),
  date = (ms = Date.now()) =>
    new Date(ms).toISOString().slice(0, 19).replace("T", " ");
export const root = process.argv[1]?.endsWith("verify.ts")
  ? ".local/test-" + id()
  : env.PIZZA_TEST === "1"
    ? ".local/e2e"
    : ".local";
export const media = local ? root + "/images" : "/media";
export type Row = Record<string, any>;
export type Query = (sql: string, ...args: any[]) => Promise<Row[]>;
const pools = new Map<string, mysql.Pool>();
let pending = Promise.resolve();
export async function tx<T>(
  db: string,
  work: (q: Query) => Promise<T>,
): Promise<T> {
  if (local) {
    const run = pending.then(async () => {
      mkdirSync(root, { recursive: true });
      const c = new DatabaseSync(root + "/" + db + ".sqlite");
      try {
        c.function("fold", (v) => String(v).toLowerCase());
        c.exec("BEGIN IMMEDIATE");
        const result = await work(async (sql, ...args) =>
          c
            .prepare(
              sql
                .replace(
                  /(name|description|firstName|lastName) like \?/gi,
                  "instr(fold($1),fold(trim(?,'%')))>0",
                )
                .replace(/ FOR UPDATE/gi, "")
                .replace(/INSERT IGNORE/gi, "INSERT OR IGNORE")
                .replace(/ ON UPDATE CURRENT_TIMESTAMP/gi, ""),
            )
            .all(...args),
        );
        c.exec("COMMIT");
        return result;
      } finally {
        c.close();
      }
    });
    pending = run.then(
      () => {},
      () => {},
    );
    return run;
  }
  if (!pools.has(db))
    pools.set(
      db,
      mysql.createPool({
        socketPath: "/var/run/mysqld/mysqld.sock",
        user: db,
        password: env.DB_PASSWORD,
        database: db,
        timezone: "Z",
        dateStrings: true,
        decimalNumbers: true,
      }),
    );
  const c = await pools.get(db)!.getConnection();
  try {
    await c.beginTransaction();
    const result = await work(
      async (sql, ...args) => (await c.query(sql, args))[0] as Row[],
    );
    await c.commit();
    return result;
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
}
export async function migrate() {
  for (const db of ["identity", "commerce", "notifications"])
    await tx(db, async (q) => {
      for (const sql of readFileSync("infra/" + db + ".sql", "utf8")
        .split(";")
        .filter((x) => x.trim()))
        try {
          await q(sql);
        } catch (e: any) {
          if (
            e.code !== "ER_DUP_KEYNAME" &&
            !e.message.includes("already exists")
          )
            throw e;
        }
    });
}
export async function insert(q: Query, table: string, row: Row) {
  await q(
    "INSERT INTO " +
      table +
      " (" +
      Object.keys(row).join(",") +
      ") VALUES (" +
      Object.keys(row)
        .map(() => "?")
        .join(",") +
      ")",
    ...Object.values(row),
  );
}
export async function event(
  q: Query,
  type: string,
  payload: Row,
  traceId: string,
) {
  if (local && type.startsWith("private.")) return;
  const eventId = id();
  await insert(q, "outbox", {
    eventId,
    type,
    payload: JSON.stringify({
      eventId,
      type,
      version: 1,
      occurredAt: new Date(),
      traceId,
      payload,
    }),
  });
}
