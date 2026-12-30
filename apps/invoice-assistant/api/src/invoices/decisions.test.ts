import { expect, test } from "bun:test";
import type { Decided, Finding, FindingList, Invoice } from "../../../shared/types.ts";
import { openInvoices } from "../testing/app.ts";

const { person, request, setToday } = await openInvoices({ today: "2026-11-20" });
type Person = ReturnType<typeof person>;

const findings = async (who: Person) => (await who.ask<FindingList>("findings")).findings;
const find = async (who: Person, number: string, source?: string) => (await who.list()).invoices.find((one) => one.number === number && (!source || one.source === source))!;
const decide = (who: Person, ids: string[], state: string) => who.send<Decided>("invoices/decide", { ids, state });

test("many Invoices are approved or rejected at once, and a decided one does not change", async () => {
  const ola = person("ola");
  const waiting = (await ola.list({ state: "to_check" })).invoices.filter(({ attention }) => !attention.length);
  const [first, ...others] = waiting.map(({ id }) => id) as [string, ...string[]];
  expect(others.length).toBeGreaterThan(5);
  expect(await decide(ola, others, "approved")).toEqual([201, { changed: others, skipped: [] }]);
  expect(await decide(ola, [first], "rejected")).toEqual([201, { changed: [first], skipped: [] }]);
  expect((await ola.list()).invoices.filter(({ id }) => others.includes(id)).every(({ state }) => state === "approved")).toBe(true);

  for (const [id, now, wanted] of [[first, "rejected", "approved"], [others[0]!, "approved", "rejected"], [others[0]!, "approved", "approved"]] as const) {
    const [status, answer] = await decide(ola, [id], wanted);
    expect([status, answer.changed, answer.skipped.map(({ why }) => why)]).toEqual([201, [], ["decided"]]);
    expect((await ola.ask<Invoice>(`invoices/${id}`)).state).toBe(now);
  }
});

test("only approved and rejected can be decided, for known Invoices of the person", async () => {
  const [ola, igor] = [person("ola"), person("igor")];
  const { id } = await find(igor, "FV/2026/10/1187");
  for (const body of [{ ids: [id], state: "to_check" }, { ids: [id], state: "reading" }, { ids: [], state: "approved" }, { ids: ["x"], state: "approved" }, { ids: Array(501).fill(id), state: "approved" }, {}]) {
    expect((await igor.send("invoices/decide", body))[0]).toBe(400);
  }
  const clean = (await ola.list({ state: "to_check" })).invoices[0]!;
  expect((await decide(ola, [clean.id, id], "rejected"))[0]).toBe(404);
  expect((await find(ola, clean.number)).state).toBe("to_check");
  expect((await find(igor, "FV/2026/10/1187")).state).toBe("to_check");
});

test("an Invoice with an open Finding about itself is not approved, and the others of the same click are", async () => {
  const jan = person("jan");
  const [wrong, clean] = [await find(jan, "OZ/10/2026/56"), (await jan.list({ state: "to_check" })).invoices.find(({ attention }) => !attention.length)!];
  expect(await decide(jan, [wrong.id, clean.id], "approved")).toEqual([201, { changed: [clean.id], skipped: [{ id: wrong.id, number: "OZ/10/2026/56", why: "findings" }] }]);
  const [finding] = (await jan.ask<Invoice>(`invoices/${wrong.id}`)).findings;
  await jan.send(`findings/${finding!.id}/close`, { reason: "Dostawca przysłał korektę" });
  expect((await decide(jan, [wrong.id], "approved"))[1].changed).toEqual([wrong.id]);
});

test("rejecting one of two copies ends their Finding and takes it out of the sums", async () => {
  const ewa = person("ewa");
  const [kept, copy] = [await find(ewa, "FV/2026/10/1187", "ksef"), await find(ewa, "FV/2026/10/1187", "file")];
  expect((await decide(ewa, [kept.id, copy.id], "approved"))[1].changed).toEqual([]);
  const before = (await ewa.list()).sums.cost.gross;
  await decide(ewa, [copy.id], "rejected");
  expect((await findings(ewa)).filter(({ kind }) => kind === "duplicate")).toEqual([]);
  expect((await ewa.list()).sums.cost.gross).toBe(before - 314880);
  expect((await decide(ewa, [kept.id], "approved"))[1].changed).toEqual([kept.id]);
});

test("clicks at the same time decide an Invoice once", async () => {
  const kot = person("kot");
  const { id } = (await kot.list({ state: "to_check" })).invoices.find(({ attention }) => !attention.length)!;
  const answers = await Promise.all(["approved", "rejected", "approved", "rejected"].map((state) => decide(kot, [id], state)));
  expect(answers.flatMap(([, { changed }]) => changed)).toEqual([id]);
});

test("a person says that a cost Invoice is paid, and can take it back", async () => {
  const una = person("una");
  const rent = await find(una, "BK/10/2026/118");
  const paid = (value: unknown, id = rent.id) => una.send<Invoice>(`invoices/${id}/paid`, { paid: value });
  const unpaid = async () => (await findings(una)).filter(({ kind }) => kind === "unpaid").map((one) => (one as Finding & { number: string }).number);
  expect((await paid(true))[1]).toMatchObject({ paidOn: "2026-11-20", attention: [], findings: [], state: "approved" });
  expect(await unpaid()).toEqual([]);
  expect((await paid(false))[1]).toMatchObject({ paidOn: null, attention: ["unpaid"] });
  expect(await unpaid()).toEqual(["BK/10/2026/118"]);

  const sale = (await una.list()).invoices.find(({ direction }) => direction === "sales")!;
  const rejected = (await una.list({ state: "rejected" })).invoices[0]!;
  expect([(await paid("yes"))[0], (await paid(true, sale.id))[0], (await paid(true, rejected.id))[0]]).toEqual([400, 409, 409]);
  expect((await person("igor").send(`invoices/${rent.id}/paid`, { paid: true }))[0]).toBe(404);
});

test("a cost Invoice is late from the day after its date", async () => {
  const lew = person("lew");
  const { id, dueOn } = await find(lew, "RL-11-2026-1174");
  expect(dueOn).toBe("2026-11-26");
  const attention = async (day: string) => { setToday(day); return (await lew.ask<Invoice>(`invoices/${id}`)).attention; };
  expect([await attention("2026-11-26"), await attention("2026-11-27")]).toEqual([[], ["unpaid"]]);
  setToday("2026-11-20");
});

test("decisions need a session, and a guest has one", async () => {
  for (const path of ["invoices/decide", "invoices/x/paid", "findings/x/close", "findings/x/reopen"]) {
    expect([path, (await request(path, {}, "POST")).status]).toEqual([path, 401]);
    expect([401, 403]).not.toContain((await person("gosia", "guest").send(path, {}))[0]);
  }
});
