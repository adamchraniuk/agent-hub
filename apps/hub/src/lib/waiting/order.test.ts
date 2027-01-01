import { expect, test } from "bun:test";
import type { WaitingKind, WaitingThing } from "../contract";
import { folded, inOrder, joined } from "./order";

const thing = (kind: WaitingKind, id: string, since: string | null = null): WaitingThing => ({ id, kind, since, title: "", company: "", detail: "", amount: "", action: "", many: 1, opens: { conversation: "c" } });
const ids = (things: WaitingThing[]) => things.map(({ id }) => id).join(" ");

test("the kind decides first, then the age, and one without a known age comes last", () => {
  const mixed = [
    thing("invoices", "invoices", "2026-01-01"), thing("plot", "plot", "2026-01-02"), thing("finding", "finding", "2026-02-01"), thing("import", "import"), thing("message", "message", "2026-12-01T10:00:00.000Z"),
    thing("blocking", "unknown"), thing("blocking", "new", "2026-12-20"), thing("blocking", "old", "2026-11-20"), thing("order", "order", "2026-12-31T10:00:00.000Z"),
  ];
  expect(ids(inOrder(mixed))).toBe("order old new unknown message import finding plot invoices");
  expect(ids(mixed)).toStartWith("invoices");
});

test("a day and a moment are compared as times", () => {
  expect(ids(inOrder([thing("message", "noon", "2026-12-20T12:00:00.000Z"), thing("message", "day", "2026-12-20"), thing("message", "earlier", "2026-12-19T23:00:00.000Z")]))).toBe("earlier day noon");
});

test("the list is complete only when every source has answered, also when a third one joins", () => {
  const hub = { things: [thing("order", "a")], silent: false };
  const invoices = { things: [thing("message", "b")], silent: false };
  const other = { things: [], silent: false };
  expect(joined([hub, invoices, other])).toMatchObject({ complete: true, asking: false });
  expect(joined([hub, invoices, { things: null, silent: false }])).toMatchObject({ complete: false, asking: true });
  const lost = joined([hub, { ...invoices, silent: true }, other]);
  expect(lost).toMatchObject({ complete: false, asking: false });
  expect(ids(lost.things)).toBe("a b");
  expect(joined([{ things: null, silent: true }, other])).toMatchObject({ things: [], complete: false, asking: false });
});

test("plots after the third take the place of one row, before the invoices, and a fourth alone stays as it is", () => {
  const plots = (count: number) => Array.from({ length: count }, (_, i) => thing("plot", `p${i + 1}`));
  const around = (count: number) => [thing("finding", "f"), ...plots(count), thing("invoices", "i")];
  const many = folded(around(30));
  expect(ids(many.rows)).toBe("f p1 p2 p3 p4 i");
  expect(many.rest).toHaveLength(27);
  expect(many.rest[0]).toBe(many.rows[4]!);
  for (const few of [0, 3, 4]) expect(folded(around(few))).toEqual({ rows: around(few), rest: [] });
  expect(folded(around(5)).rest).toHaveLength(2);
});
