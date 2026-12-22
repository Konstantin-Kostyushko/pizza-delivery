import { quantity, validPromo, totals } from "./cart";
import { next } from "../../packages/contracts";
test("round once", () => {
  for (const [percent, expected] of [
    [0, 3999],
    [10, 3599],
    [100, 0],
  ])
    expect(
      totals([{ priceMinor: 1333, quantity: 3 }], percent).totalMinor,
    ).toBe(expected);
});
test("inclusive start, exclusive end", () => {
  const p = { enabled: true, startsAt: "2", endsAt: "4" };
  for (const [i, result] of [false, false, true, true, false].entries())
    expect(validPromo(p, String(i))).toBe(result);
  expect(validPromo(undefined, "3")).toBe(false);
  expect(validPromo({ ...p, enabled: false }, "3")).toBe(false);
});
test("combine and cap", () => {
  expect(quantity(0, 1, 49)).toBe(1);
  expect(quantity(1, 98, 50)).toBe(99);
  expect(() => quantity(0, 1, 50)).toThrow();
  expect(() => quantity(99, 1, 1)).toThrow();
});
test("status transitions", () => {
  expect(next("PICKUP", "PREPARING")).toEqual(["READY_FOR_PICKUP"]);
  expect(next("DELIVERY", "NEW")).toContain("CANCELLED");
  expect(next("DELIVERY", "COMPLETED")).toEqual([]);
});
