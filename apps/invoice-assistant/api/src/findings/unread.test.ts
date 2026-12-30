import { expect, test } from "bun:test";
import type { ModelCall } from "agent-models";
import type { FindingList, Invoice, Made, MonthReport } from "../../../shared/types.ts";
import { type Paper, pdfOf } from "../evals/paper.ts";
import { openInvoices } from "../testing/app.ts";
import { modelThat } from "../testing/fakeModel.ts";
import { answerOf, paper } from "../testing/papers.ts";

/** What the model finds in a PDF. */
let reading: object = {};
/** What it understands of a question. */
let understands: object = {};
const answering = modelThat({ reads: () => understands });
const model = (async (request) => request.prompt.includes("<message>") ? answering.call(request) : { value: request.schema.parse(reading), usage: { input: 0, output: 0 } }) as ModelCall;
const { person } = await openInvoices({ today: "2026-11-20", model });
type Person = ReturnType<typeof person>;

/** The Invoice for October that the demo Office lacks, on a paper. */
const phone: Paper = { ...paper, number: "TS/2026/10/5588", issuedOn: "2026-10-07", soldOn: "2026-10-07", dueOn: "2026-12-24", seller: { ...paper.seller, name: "Telekom Świerszcz Sp. z o.o.", taxId: "0009139099" } };
async function bring(who: Person, missing: object, of = phone): Promise<string> {
  reading = { ...answerOf(of), ...missing };
  await who.add("telefon.pdf", await pdfOf(of));
  return (await who.settled())[0]!.invoices[0]!.id;
}
const dated = async (who: Person, id: string, issuedOn: string) => {
  const { number, soldOn, dueOn, seller, buyer, currency, lines, net, vat, gross } = await who.ask<Invoice>(`invoices/${id}`);
  expect((await who.send(`invoices/${id}/correct`, { number, issuedOn, soldOn, dueOn, seller, buyer, currency, outOfScope: [], net, vat, gross, lines: lines.map(({ gross: _, ...line }) => line) }))[0]).toBe(201);
};
const isMissing = async (who: Person) => (await who.ask<FindingList>("findings?month=2026-10")).findings.some(({ kind, partner }) => kind === "missing" && partner.startsWith("Telekom"));

test("an Invoice is not missing while one of the same supplier without a read date waits, and a person's date decides", async () => {
  for (const [name, date, after] of [["olga", "2026-10-07", false], ["marek", "2026-09-28", true]] as const) {
    const who = person(name);
    expect(await isMissing(who)).toBe(true);
    const id = await bring(who, { issuedOn: null });
    expect(await isMissing(who)).toBe(false);
    await dated(who, id, date);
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

test("a Finding about an Invoice without a read date is of no month until a person fills the date in, and stays closed", async () => {
  const who = person("tola");
  const id = await bring(who, { issuedOn: null }, { ...phone, dueOn: "2026-11-02" });
  const late = async (month?: string) => (await who.ask<FindingList>(`findings${month ? `?month=${month}` : ""}`)).findings.filter(({ kind, invoices }) => kind === "unpaid" && invoices.includes(id));
  const { companies, months } = await who.office();
  const company = companies.find(({ name }) => name === "Kwarcowa Piekarnia")!.id;
  for (const month of months) expect(await late(month)).toEqual([]);
  const [found] = await late();
  expect(found).toMatchObject({ month: null, closed: null });
  expect((await who.ask<Made<MonthReport>>(`reports?company=${company}&month=2026-11`)).content.findings.map(({ invoice }) => invoice)).not.toContain(id);

  const about = async (asked: object) => {
    understands = { wants: "findings", company: "Kwarcowa Piekarnia", ...asked };
    return (await who.chat("Co jest do wyjaśnienia?")).card!.rows.find(({ invoice }) => invoice === id);
  };
  expect(await about({ month: "2026-11" })).toBeUndefined();
  expect((await about({}))!.detail).toContain("data wystawienia: nie odczytano");
  understands = { wants: "message", company: "Kwarcowa Piekarnia", month: "2026-11" };
  expect((await who.chat("Napisz do Kwarcowej Piekarni wiadomość o listopadzie")).message?.about.map(({ invoice }) => invoice) ?? []).not.toContain(id);

  understands = { wants: "message", company: "Kwarcowa Piekarnia" };
  const { message } = await who.chat("Napisz do Kwarcowej Piekarni wiadomość o wszystkich uwagach");
  expect(message!.about.find(({ invoice }) => invoice === id)!.said).toMatchObject({ pl: { detail: expect.stringContaining("data wystawienia: nie odczytano") }, en: { detail: expect.stringContaining("date of issue: not read") } });
  expect(message!.body).toMatch(/TS\/2026\/10\/5588.*2 listopada 2026/);

  await who.send(`findings/${found!.id}/close`, { reason: "Płatność kartą" });
  expect(await late()).toMatchObject([{ id: found!.id, month: null, closed: { reason: "Płatność kartą" } }]);
  await dated(who, id, "2026-10-07");
  expect(await late("2026-10")).toMatchObject([{ id: found!.id, month: "2026-10", closed: { reason: "Płatność kartą" } }]);
});
