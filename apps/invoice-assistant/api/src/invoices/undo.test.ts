import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { ModelCall } from "agent-models";
import type { Correction, Decided, Invoice, InvoiceState, Undone } from "../../../shared/types.ts";
import { pdfOf } from "../evals/paper.ts";
import { openInvoices } from "../testing/app.ts";
import { answerOf, paper } from "../testing/papers.ts";

const answers = new Map<string, object>();
const model = (async ({ prompt, schema }) => ({ value: schema.parse(answers.get(/note-\S+/.exec(prompt)![0])), usage: { input: 0, output: 0 } })) as ModelCall;
const { person, request, setToday } = await openInvoices({ today: "2026-12-30", model });
type Person = ReturnType<typeof person>;

let notes = 0;
async function added(who: Person, said: object): Promise<string> {
  const note = `note-${notes++}`;
  answers.set(note, said);
  await who.add(`${note}.pdf`, await pdfOf({ ...paper, note }));
  return (await who.settled()).find((file) => file.name === `${note}.pdf`)!.invoices[0]!.id;
}
const decide = async (who: Person, ids: string[], state: string) => (await who.send<Decided>("invoices/decide", { ids, state }))[1];
const undo = (who: Person, ids: string[]) => who.send<Undone>("invoices/undo", { ids });
const one = (who: Person, id: string) => who.ask<Invoice>(`invoices/${id}`);
const inState = async (who: Person, state: InvoiceState) => (await who.list({ state })).invoices;
const clean = async (who: Person) => (await inState(who, "to_check")).filter(({ attention }) => !attention.length).map(({ id }) => id);

const right = answerOf(paper);
const wrong = { ...right, vat: "400.00" };

test("an approval and a rejection can be taken back at any time, and the history says who did what and when", async () => {
  const ola = person("ola");
  const [first, second] = (await clean(ola)) as [string, string];
  const before = await ola.list();
  await decide(ola, [first], "approved");
  await decide(ola, [second], "rejected");
  expect((await ola.list()).sums).not.toEqual(before.sums);
  setToday("2027-08-01");
  expect(await undo(ola, [first, second])).toEqual([201, { changed: [first, second], skipped: [] }]);
  await decide(ola, [first], "rejected");
  expect((await one(ola, first)).decisions).toEqual([
    { before: "to_check", after: "approved", by: "user", at: "2026-12-30T12:00:00.000Z" },
    { before: "approved", after: "to_check", by: "user", at: "2027-08-01T12:00:00.000Z" },
    { before: "to_check", after: "rejected", by: "user", at: "2027-08-01T12:00:00.000Z" },
  ]);
  await undo(ola, [first]);
  setToday("2026-12-30");
  expect((await ola.list()).sums).toEqual(before.sums);
});

test("the Findings of a rejected Invoice come back with it, one closed as fine stays closed, and so does the payment", async () => {
  const jan = person("jan");
  const id = await added(jan, wrong);
  await jan.send(`invoices/${id}/paid`, { paid: true });
  const before = await one(jan, id);
  expect(before.attention).toEqual(["sums"]);
  await decide(jan, [id], "rejected");
  expect((await one(jan, id)).findings).toEqual([]);
  await undo(jan, [id]);
  expect(await one(jan, id)).toEqual({ ...before, decisions: [expect.objectContaining({ after: "rejected" }), expect.objectContaining({ after: "to_check" })] });

  await jan.send(`findings/${before.findings[0]!.id}/close`, { reason: "Dostawca przyśle korektę" });
  await decide(jan, [id], "approved");
  await undo(jan, [id]);
  expect((await one(jan, id)).findings[0]!.closed?.reason).toBe("Dostawca przyśle korektę");
  expect((await decide(jan, [id], "approved")).changed).toEqual([id]);
});

test("many are taken back at once, and those without a decision are named", async () => {
  const eva = person("eva");
  const ids = await clean(eva);
  const [left, ...many] = ids as [string, ...string[]];
  await decide(eva, many, "approved");
  const [status, answer] = await undo(eva, [left, ...many, many[0]!]);
  expect([status, answer.changed]).toEqual([201, many]);
  expect(answer.skipped).toEqual([{ id: left, number: (await one(eva, left)).number, why: "undecided" }]);
  expect(await clean(eva)).toEqual(ids);
  expect((await one(eva, left)).decisions).toEqual([]);
});

test("a decision without an entry can be taken back too, and nobody makes up who made it", async () => {
  const una = person("una");
  const [demo] = (await inState(una, "approved")) as [Invoice];
  expect((await one(una, demo.id)).decisions).toEqual([]);
  await undo(una, [demo.id]);
  expect((await one(una, demo.id)).decisions).toEqual([{ before: "approved", after: "to_check", by: "user", at: "2026-12-30T12:00:00.000Z" }]);
});

test("the Invoices of another person are not touched, and wrong data is refused", async () => {
  const [igor, iza] = [person("igor"), person("iza")];
  const [his, hers] = [(await clean(igor))[0]!, (await clean(iza))[0]!];
  await decide(igor, [his], "approved");
  await decide(iza, [hers], "approved");
  expect((await undo(iza, [hers, his]))[0]).toBe(404);
  expect([(await one(igor, his)).state, (await one(iza, hers)).state]).toEqual(["approved", "approved"]);
  for (const body of [{}, { ids: [] }, { ids: ["x"] }, { ids: Array(501).fill(hers) }]) expect((await iza.send("invoices/undo", body))[0]).toBe(400);
  expect((await request("invoices/undo", {}, "POST")).status).toBe(401);
});

test("a rejected Invoice does not come back beside another one with the same number, until that one is rejected", async () => {
  const kim = person("kim");
  const first = await added(kim, wrong);
  await decide(kim, [first], "rejected");
  const second = await added(kim, right);
  const taken = { changed: [], skipped: [{ id: first, number: paper.number, why: "taken", other: second }] };
  expect(await undo(kim, [first])).toEqual([201, taken] as never);
  expect([(await one(kim, first)).state, (await one(kim, first)).decisions.length]).toEqual(["rejected", 1]);
  await decide(kim, [second], "rejected");
  const [, both] = await undo(kim, [second, first]);
  expect(both).toEqual({ changed: [second], skipped: [{ id: first, number: paper.number, why: "taken", other: second }] });
});

test("the number counts as it is after a correction, on either side", async () => {
  const lea = person("lea");
  const correct = async (id: string, number: string) => {
    const { lines, ...rest } = await one(lea, id);
    const correction = { ...rest, number, lines: lines.map(({ gross: _, ...line }) => line) } as Correction;
    expect((await lea.send(`invoices/${id}/correct`, correction))[0]).toBe(201);
  };
  const misread = await added(lea, { ...right, number: "SK/12/2026/77" });
  await correct(misread, paper.number);
  await decide(lea, [misread], "rejected");
  const live = await added(lea, wrong);
  expect((await undo(lea, [misread]))[1].skipped).toMatchObject([{ why: "taken", other: live }]);

  await correct(live, "SK/12/2026/78");
  await decide(lea, [live], "rejected");
  expect((await undo(lea, [misread]))[1].changed).toEqual([misread]);
  expect((await undo(lea, [live]))[1].changed).toEqual([live]);
});

test("clicks at the same time take a decision back once", async () => {
  const kot = person("kot");
  const id = (await clean(kot))[0]!;
  await decide(kot, [id], "approved");
  const answers = await Promise.all(Array.from({ length: 4 }, () => undo(kot, [id])));
  expect(answers.flatMap(([, { changed }]) => changed)).toEqual([id]);
  expect((await one(kot, id)).decisions).toHaveLength(2);
});

test("the history goes with the Office of a guest to the account, and a restore ends it", async () => {
  const guest = person("gosc-1", "guest");
  const id = (await clean(guest))[0]!;
  await decide(guest, [id], "approved");
  const account = person("hela", "user", ["gosc-1"]);
  expect((await one(account, id)).decisions).toMatchObject([{ after: "approved", by: null }]);
  await undo(account, [id]);
  expect((await one(account, id)).decisions).toMatchObject([{ after: "approved", by: null }, { after: "to_check", by: "user" }]);
  await account.ask("office/restore", "POST");
  expect(await one(account, id)).toMatchObject({ state: "to_check", decisions: [] });
});

test("the discount of a line, and that it is known, stay after both decisions are taken back", async () => {
  const rena = person("rena");
  const xml = readFileSync(new URL("../../../samples/cost-bakery.xml", import.meta.url), "utf8").replace("<P_9A>2.50</P_9A>", "<P_9A>2.50</P_9A><P_10>1.00</P_10>");
  await rena.add("rabat.xml", xml);
  const id = (await rena.settled())[0]!.invoices[0]!.id;
  const before = await one(rena, id);
  expect(before.lines[1]!.discount).toBe(100);
  const sums = before.findings.filter(({ kind }) => kind === "sums");
  expect(sums).toMatchObject([{ kind: "sums", parts: [{ part: "net", stated: 500, counted: 400, line: { at: 2, discount: 100 } }] }]);
  await decide(rena, [id], "rejected");
  await undo(rena, [id]);
  expect(await one(rena, id)).toEqual({ ...before, decisions: expect.any(Array) });
  await rena.send(`findings/${sums[0]!.id}/close`, { reason: "Rabat z umowy" });
  expect((await decide(rena, [id], "approved")).changed).toEqual([id]);
  await undo(rena, [id]);
  const after = await one(rena, id);
  expect([after.state, after.lines, after.attention]).toEqual(["to_check", before.lines, ["unpaid"]]);
  expect(after.findings.find(({ kind }) => kind === "sums")!.closed?.reason).toBe("Rabat z umowy");
});
