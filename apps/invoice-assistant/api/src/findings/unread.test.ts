import { expect, test } from "bun:test";
import type { ModelCall } from "agent-models";
import type { FindingList, Invoice } from "../../../shared/types.ts";
import { type Paper, pdfOf } from "../evals/paper.ts";
import { openInvoices } from "../testing/app.ts";
import { answerOf, paper } from "../testing/papers.ts";

/** What the model finds in a PDF. */
let reading: object = {};
const model = (async ({ schema }) => ({ value: schema.parse(reading), usage: { input: 0, output: 0 } })) as ModelCall;
const { person } = await openInvoices({ today: "2026-11-20", model });
type Person = ReturnType<typeof person>;

/** The bill for October that the demo Office lacks, on a paper. */
const phone: Paper = { ...paper, number: "TS/2026/10/5588", issuedOn: "2026-10-07", soldOn: "2026-10-07", dueOn: "2026-12-24", seller: { ...paper.seller, name: "Telekom Świerszcz Sp. z o.o.", taxId: "0009139099" } };
async function bring(who: Person, missing: object, of = phone): Promise<string> {
  reading = { ...answerOf(of), ...missing };
  await who.add("telefon.pdf", await pdfOf(of));
  return (await who.settled())[0]!.invoices[0]!.id;
}
const isMissing = async (who: Person) => (await who.ask<FindingList>("findings?month=2026-10")).findings.some(({ kind, partner }) => kind === "missing" && partner.startsWith("Telekom"));

test("an Invoice is not missing while one of the same supplier without a read date waits, and a person's date decides", async () => {
  for (const [name, date, after] of [["olga", "2026-10-07", false], ["marek", "2026-09-28", true]] as const) {
    const who = person(name);
    expect(await isMissing(who)).toBe(true);
    const id = await bring(who, { issuedOn: null });
    expect(await isMissing(who)).toBe(false);
    const { number, soldOn, dueOn, seller, buyer, currency, lines, net, vat, gross } = await who.ask<Invoice>(`invoices/${id}`);
    expect((await who.send(`invoices/${id}/correct`, { number, issuedOn: date, soldOn, dueOn, seller, buyer, currency, outOfScope: [], net, vat, gross, lines: lines.map(({ gross: _, ...line }) => line) }))[0]).toBe(201);
    expect(await isMissing(who)).toBe(after);
  }
});

test("the supplier may be the same also when its tax number or its name was not read", async () => {
  const { name, taxId } = phone.seller;
  const cases: [string, object, boolean][] = [
    ["only the name", { issuedOn: null, seller: { ...phone.seller, taxId: null } }, false],
    ["only the number", { issuedOn: null, seller: { ...phone.seller, name: null } }, false],
    ["neither", { issuedOn: null, seller: { name: null, taxId: null, address: null } }, false],
    ["the date, but no number", { seller: { ...phone.seller, taxId: null } }, false],
    ["another supplier", { issuedOn: null, seller: paper.seller }, true],
    ["another month", { issuedOn: "2026-09-28", seller: { name, taxId, address: null } }, true],
  ];
  for (const [what, missing, expected] of cases) {
    const who = person(what);
    await bring(who, missing);
    expect([what, await isMissing(who)]).toEqual([what, expected]);
  }
});

test("a rejected Invoice without a read date does not stand for the missing one", async () => {
  const who = person("rena");
  const id = await bring(who, { issuedOn: null });
  await who.send("invoices/decide", { ids: [id], state: "rejected" });
  expect(await isMissing(who)).toBe(true);
});
