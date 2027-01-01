import { expect, test } from "bun:test";
import type { WaitingThing } from "../contract";
import { after, polishDay, withLater } from "./later";

const thing = (id: string, many = 1): WaitingThing => ({ id, kind: "invoices", since: null, title: "", company: "", detail: "", amount: "", action: "", many, opens: { conversation: "c" } });
const kept = { kind: "invoices" as const, id: "a", many: 5, until: "2027-03-29" };
const isAway = (many: number, at: string) => !!withLater([thing("a", many)], [kept], polishDay(new Date(at)))[0]!.later;

test("a thing that was put off comes back at midnight in Poland, also over a change of the clocks", () => {
  expect(isAway(5, "2027-03-28T21:59:00Z")).toBe(true);
  expect(isAway(5, "2027-03-28T22:00:00Z")).toBe(false);
  expect(after("2027-03-27", 1)).toBe("2027-03-28");
  expect(after("2027-03-28", 1)).toBe("2027-03-29");
  expect(after("2026-12-31", 7)).toBe("2027-01-07");
  expect(polishDay(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
});

test("a row that stands for more than when it was put off comes back at once, and another thing was never put off", () => {
  const at = "2027-03-20T12:00:00Z";
  expect([4, 5, 6].map((many) => isAway(many, at))).toEqual([true, true, false]);
  expect(withLater([thing("b")], [kept], "2027-03-20")).toEqual([thing("b")]);
  expect(withLater([{ ...thing("a"), kind: "import" }], [kept], "2027-03-20")[0]!.later).toBeUndefined();
});
