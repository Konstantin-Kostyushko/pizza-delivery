import { lookup } from "node:dns/promises";
import Redis from "ioredis";
import { tx, local, Query, Row, hash } from "../db";
let available = false,
  cache: Redis | undefined;
async function elastic(path: string, body?: Row, method = "POST") {
  const res = await fetch("http://elastic:9200/" + path, {
    method,
    signal: AbortSignal.timeout(1800),
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok && !(method === "DELETE" && res.status === 404))
    throw Error("search unavailable");
  return res.json() as Promise<any>;
}
export async function refresh(q: Query, e: Row) {
  if (!available) return;
  const pizza = e.type.startsWith("catalog"),
    table = pizza ? "pizzas" : "locations";
  const [item] = await q(
    "select * from " + table + " where id=?",
    e.payload.id,
  );
  if (!item) return;
  const path =
    table +
    "/_doc/" +
    item.id +
    "?version=" +
    item.version +
    "&version_type=external_gte&refresh=true";
  if (pizza ? item.state === "ACTIVE" : item.active)
    await elastic(
      path,
      { name: item.name, description: item.description },
      "PUT",
    );
  else await elastic(path, undefined, "DELETE");
}
export async function reindex() {
  available = true;
  for (const table of ["pizzas", "locations"]) {
    const ids = await tx("commerce", (q) => q("select id from " + table));
    for (const row of ids)
      await tx("commerce", (q) =>
        refresh(q, {
          type: table === "pizzas" ? "catalog" : "location",
          payload: row,
        }),
      );
  }
}
export async function connect() {
  if (local) return;
  try {
    await lookup("elastic");
  } catch {
    return;
  }
  cache = new Redis({
    host: "redis",
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
    commandTimeout: 150,
  });
  cache.on("error", () => {});
  for (let i = 0; i < 20; i++) {
    try {
      await reindex();
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  console.error("reindex required");
}
export async function search(table: string, text: string) {
  if (available)
    try {
      const result = await elastic(table + "/_search", {
        size: 10000,
        _source: false,
        query: {
          multi_match: {
            query: text,
            fields: ["name", "description"],
            type: "phrase_prefix",
          },
        },
      });
      if (result.hits.total.value < 10000)
        return result.hits.hits.map((h: Row) => h._id) as string[];
    } catch {}
  return null;
}
export async function cached<T>(
  key: string,
  load: () => Promise<T>,
): Promise<T> {
  if (!cache) return load();
  const k = "pizza:" + hash(key);
  const value = await cache.get(k).catch(() => null);
  if (value) return JSON.parse(value) as T;
  const data = await load();
  await cache.set(k, JSON.stringify(data), "EX", 20).catch(() => {});
  return data;
}
