import { cutoff } from "./archive";
test("Minsk calendar month clamps to leap day", () => {
  expect(cutoff(new Date("2024-03-31T00:00:00Z"))).toBe("2024-02-29 00:00:00");
});
