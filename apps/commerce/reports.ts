import { Query, Row, date } from "../db";
export async function reports(q: Query, path: string, query: Row) {
  if (path.endsWith("top-pizzas")) {
    const [year, m] = query.month.split("-").map(Number);
    const boundary = (month: number) => date(Date.UTC(year, month, 1, -3));
    return q(
      `WITH sold AS (
SELECT i.pizzaId,SUM(i.quantity) AS units FROM orders o
JOIN order_items i ON i.orderId=o.id
WHERE o.createdAt>=? AND o.createdAt<? AND o.status<>'CANCELLED'
GROUP BY i.pizzaId)
SELECT p.id,p.name,s.units FROM sold s JOIN pizzas p ON p.id=s.pizzaId
WHERE s.units=(SELECT MAX(units) FROM sold) ORDER BY p.id`,
      boundary(m - 1),
      boundary(m),
    );
  }
  const page = Number(query.page || 1),
    limit = Number(query.limit || 20);
  const sql = `WITH customer AS (
 SELECT userId,COUNT(*) AS orderCount,AVG(totalMinor) AS avgMinor
 FROM orders WHERE status<>'CANCELLED' GROUP BY userId
), benchmark AS (SELECT AVG(avgMinor) AS benchmarkMinor FROM customer)
SELECT customer.*,benchmarkMinor FROM customer CROSS JOIN benchmark
WHERE orderCount>=3 AND avgMinor>=benchmarkMinor`;
  const items = await q(
    sql + " ORDER BY avgMinor DESC,userId LIMIT ? OFFSET ?",
    limit,
    (page - 1) * limit,
  );
  return {
    items,
    page,
    limit,
    total: (await q("SELECT COUNT(*) AS n FROM (" + sql + ") qualifying"))[0].n,
  };
}
