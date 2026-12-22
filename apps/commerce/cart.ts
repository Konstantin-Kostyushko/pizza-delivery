import { check } from "../../packages/contracts";
import { Row } from "../db";
export function totals(items: Row[], percent: number) {
  const subtotalMinor = items.reduce(
    (sum, p) => sum + p.priceMinor * p.quantity,
    0,
  );
  const discountMinor = Math.floor((subtotalMinor * percent + 50) / 100);
  return {
    subtotalMinor,
    discountMinor,
    totalMinor: subtotalMinor - discountMinor,
  };
}
export function validPromo(p: Row | undefined, now: string) {
  return !!(p?.enabled && p.startsAt <= now && now < p.endsAt);
}
export function quantity(previous: number, delta: number, size: number) {
  check(previous || size < 50, 422, "До 50 разных пицц");
  check(previous + delta <= 99, 422, "До 99 пицц одного вида");
  return previous + delta;
}
