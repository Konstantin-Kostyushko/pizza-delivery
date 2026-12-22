import { Query, Row } from "./db";
import { Failure } from "../packages/contracts";
export async function page(
  q: Query,
  query: Row,
  source: string,
  args: any[] = [],
  columns = "*",
  sort = "createdAt DESC,id DESC",
) {
  const page = Number(query.page || 1),
    limit = Number(query.limit || 20);
  const items = await q(
    "SELECT " +
      columns +
      " FROM " +
      source +
      " ORDER BY " +
      sort +
      " LIMIT ? OFFSET ?",
    ...args,
    limit,
    (page - 1) * limit,
  );
  return {
    items,
    page,
    limit,
    total: (await q("SELECT COUNT(*) AS n FROM " + source, ...args))[0].n,
  };
}
export function dbError(e: any): never {
  if (
    e.code === "ER_DUP_ENTRY" ||
    e.code === "ER_ROW_IS_REFERENCED_2" ||
    e.code === "ER_NO_REFERENCED_ROW_2" ||
    /UNIQUE constraint|FOREIGN KEY/.test(e.message)
  )
    throw new Failure(409, "Запись уже существует или используется");
  throw e;
}
