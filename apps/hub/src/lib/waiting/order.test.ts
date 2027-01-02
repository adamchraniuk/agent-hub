import { expect, test } from "bun:test";
import type { WaitingKind, WaitingThing } from "../contract";
import { countOf, deskOf, inOrder, joined, rowsByDay, rowsOf, sorted } from "./order";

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

const rows = (things: WaitingThing[], ...opened: string[]) => rowsOf(things, new Set(opened)).map(({ things, pile }) => (pile ? `${pile}(${ids(things)})` : ids(things)));

test("plots after the third take the place of one row, before the invoices, and a fourth alone stays as it is", () => {
  const plots = (count: number) => Array.from({ length: count }, (_, i) => thing("plot", `p${i + 1}`));
  const around = (count: number) => [thing("finding", "f"), ...plots(count), thing("invoices", "i")];
  expect(rows(around(6))).toEqual(["f", "p1", "p2", "p3", "plots(p4 p5 p6)", "i"]);
  expect(rows(around(6), "plots")).toHaveLength(8);
  for (const few of [0, 3, 4]) expect(rows(around(few))).toHaveLength(few + 2);
});

test("things that are alike are one row from two up, in the place of the first, and open to single ones", () => {
  const alike = (id: string, key: string) => ({ ...thing("finding", id), alike: { key, name: id, title: "Brak faktury", detail: "", opens: { conversation: "c" } } });
  const all = [alike("a", "x"), alike("b", "y"), thing("finding", "old"), alike("c", "x"), alike("d", "x")];
  expect(rows(all)).toEqual(["alike(a c d)", "b", "old"]);
  expect(rows(all, "alike x")).toEqual(["a", "b", "old", "c", "d"]);
  expect(countOf(all)).toBe(3);
  const days: Record<string, string> = { a: "2027-01-02", b: "2027-01-09", old: "2027-01-02", c: "2027-01-02", d: "2027-01-09" };
  expect(rowsByDay(all, ({ id }) => days[id]!).map(({ things }) => ids(things))).toEqual(["a c", "old", "b", "d"]);
});

test("each thing is in one place: for the person, for somebody else or put off, which comes back in the order of the days", () => {
  const answer = { asked: "2026-12-30T10:00:00Z", until: "2027-01-06" };
  const found = sorted([thing("order", "mine"), { ...thing("finding", "asked"), answer }, { ...thing("finding", "both"), answer, later: { until: "2027-02-01" } }, { ...thing("import", "soon"), later: { until: "2027-01-02" } }]);
  expect([ids(found.mine), ids(found.asked), ids(found.later)]).toEqual(["mine", "asked", "soon both"]);
});

test("of the matters of an app only the first has a row, by the order of the app, and every one is in the number once", () => {
  const matter = (kind: WaitingKind, id: string, ...matters: string[]): WaitingThing => ({ ...thing(kind, id), matters });
  const [double, missing, many, draft] = [matter("finding", "double", "i1", "i2"), matter("blocking", "missing", "m"), matter("invoices", "many", "i2", "i3"), thing("message", "draft")];
  const [order, plot] = [thing("order", "order"), matter("plot", "plot", "p")];
  const mine = inOrder([order, double, missing, many, draft, plot]);
  const shown = (apps: Parameters<typeof deskOf>[1], from = mine) => { const { rows, count } = deskOf(from, apps); return [rows.map(({ things, app }) => `${ids(things)}${app ? ` ${app}` : ""}`), count]; };
  expect(shown([{ app: "invoices", things: [double, missing, many, draft] }])).toEqual([["order", "draft", "double invoices", "plot"], 7]);
  expect(shown([{ app: "invoices", things: [double, missing, many, draft] }], mine.filter((one) => one !== double))).toEqual([["order", "missing invoices", "draft", "plot"], 6]);
  expect(deskOf(mine, [{ app: "invoices", things: [double, missing, many, draft] }]).matters).toEqual(new Map([["invoices", 4]]));
  expect(shown([])).toEqual([["order", "missing", "draft", "double", "plot", "many"], 6]);
  expect(shown([{ app: "invoices", things: [draft] }], [draft])).toEqual([["draft"], 1]);
});
