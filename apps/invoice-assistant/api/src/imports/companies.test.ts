import { expect, test } from "bun:test";
import type { ModelCall } from "agent-models";
import { type Invoice, type Joined, MAX_COMPANIES, type Office } from "../../../shared/types.ts";
import { pdfOf } from "../evals/paper.ts";
import { openInvoices } from "../testing/app.ts";
import { modelThat } from "../testing/fakeModel.ts";
import { answerOf, paper } from "../testing/papers.ts";

let read = 0;
const answers = new Map<string, object>();
const model = (async ({ prompt, schema }) => {
  read++;
  return { value: schema.parse(answers.get(/note-\S+/.exec(prompt)![0])), usage: { input: 0, output: 0 } };
}) as ModelCall;
const { person, request } = await openInvoices({ today: "2026-12-30", model });
type Person = ReturnType<typeof person>;
const asking = await openInvoices({ today: "2026-12-30", model: modelThat({ reads: ({ message }) => ({ wants: message, company: "Pracownia Cicha Sowa", month: "2026-12" }) }).call });

const bakery = await Bun.file(new URL("../../../samples/cost-bakery.xml", import.meta.url)).text();
const [OWL, OAK] = [{ name: "Pracownia Cicha Sowa", taxId: "0051203316", address: "ul. Drożdżowa 5, 00-011 Warszawa" }, { name: "Tartak Stary Dąb", taxId: "0051282505", address: "ul. Leśna 2, 00-031 Warszawa" }];
const xml = ({ number = "OR/2026/12/308", name = OWL.name, taxId = OWL.taxId } = {}) => bakery.replace("OR/2026/12/308", number).replace("Kwarcowa Piekarnia", name).replace("0048757499", taxId);

const added = async (who: Person, name: string, content: string | Uint8Array<ArrayBuffer>) => {
  await who.add(name, content);
  return (await who.settled()).find((file) => file.name === name)!;
};
let notes = 0;
async function readByModel(who: Person, said: object) {
  const note = `note-${notes++}`;
  answers.set(note, { ...answerOf({ ...paper, seller: OAK, buyer: OWL }), ...said });
  return added(who, `${note}.pdf`, await pdfOf({ ...paper, note }));
}
const join = (who: Person, id: string, sent: object) => who.send<Joined>(`imports/${id}/company`, { side: "buyer", name: OWL.name, taxId: OWL.taxId, ...sent });
const names = async (who: Person) => (await who.office()).companies.map(({ name }) => name);
const DEMO = ["Northdesk", "Kwarcowa Piekarnia", "Studio Trzmiel"];

test("an Invoice of nobody in the Office stops with both its sides, and nothing is added", async () => {
  const ola = person("ola");
  const before = await ola.list();
  const file = await added(ola, "sowa.xml", xml());
  expect(file).toMatchObject({
    state: "no_company", error: null, invoices: [],
    sides: {
      number: "OR/2026/12/308",
      seller: { name: "Opakowania Ryś & Syn Sp. z o.o.", taxId: "0067633605", address: "ul. Tekturowa 11, 00-013 Warszawa", canBeAdded: true },
      buyer: { ...OWL, canBeAdded: true },
    },
  });
  expect(await ola.list()).toEqual(before);
});

test("a person adds one of the sides as a Company, and the Invoice comes in without a second reading", async () => {
  const ola = person("ola");
  const { id } = (await ola.imports())[0]!;
  const [status, { company, isNew, imports }] = await join(ola, id, {});
  expect([status, isNew, company]).toEqual([201, true, { id: expect.any(String), ...OWL }]);
  expect(imports).toMatchObject([{ id, state: "done", known: false, sides: null }]);
  expect((await ola.office()).companies.at(-1)).toEqual(company);
  expect(await ola.ask<Invoice>(`invoices/${imports[0]!.invoices[0]!.id}`)).toMatchObject({ companyId: company.id, direction: "cost", partner: "Opakowania Ryś & Syn Sp. z o.o.", gross: 32789, state: "to_check", original: "sowa.xml" });
  expect(await added(ola, "next.xml", xml({ number: "OR/2027/1/1" }))).toMatchObject({ state: "done", invoices: [{ companyId: company.id }] });
});

test("a discount of a line is still known after the Invoice waited for its Company", async () => {
  const iga = person("iga");
  const stated = xml().replace("<P_9A>2.50</P_9A>", "<P_9A>2.50</P_9A><P_10>1.00</P_10>");
  await join(iga, (await added(iga, "rabat.xml", stated)).id, {});
  const { invoices } = await iga.list();
  const id = invoices.find(({ number }) => number === "OR/2026/12/308")!.id;
  const { lines, findings } = await iga.ask<Invoice>(`invoices/${id}`);
  expect(lines[1]!.discount).toBe(100);
  expect(findings.filter(({ kind }) => kind === "sums")).toMatchObject([{ kind: "sums", parts: [{ part: "net", stated: 500, counted: 400, line: { at: 2, discount: 100 } }] }]);
});

test("the seller becomes a Company with a sale", async () => {
  const jan = person("jan");
  const file = await readByModel(jan, {});
  const calls = read;
  const [, { company, imports }] = await join(jan, file.id, { side: "seller", name: OAK.name, taxId: OAK.taxId });
  expect(read).toBe(calls);
  expect(await jan.ask<Invoice>(`invoices/${imports[0]!.invoices[0]!.id}`)).toMatchObject({ companyId: company.id, direction: "sales", partner: OWL.name, byModel: true, unsure: [], pages: 1 });
});

test("other imports that wait for the same Company come in with it, and the rest go on waiting", async () => {
  const ewa = person("ewa");
  const first = await added(ewa, "a.xml", xml());
  await added(ewa, "b.xml", xml({ number: "OR/2" }));
  await added(ewa, "again.xml", `${xml()}\n`);
  await added(ewa, "changed.xml", xml().replace("<P_15>327.89", "<P_15>427.89"));
  await readByModel(ewa, { number: "OR/3", buyer: { ...OWL, taxId: null } });
  await added(ewa, "other.xml", xml({ name: OAK.name, taxId: OAK.taxId }));
  const [, { imports }] = await join(ewa, first.id, {});
  const after = new Map((await ewa.imports()).map((one) => [one.name, one]));
  expect(imports.map(({ name }) => name).sort()).toEqual([...after.keys()].filter((name) => name !== "other.xml").sort());
  expect(["a.xml", "b.xml", "again.xml", "changed.xml", "other.xml"].map((name) => [after.get(name)!.state, after.get(name)!.known])).toEqual([["done", false], ["done", false], ["done", true], ["failed", false], ["no_company", false]]);
  const byName = [...after.values()].find(({ name }) => name.startsWith("note-"))!;
  expect(await ewa.ask<Invoice>(`invoices/${byName.invoices[0]!.id}`)).toMatchObject({ number: "OR/3", unsure: ["buyerTaxId"] });
});

test("documents with the same wrong tax number come in together, and those that nobody corrected keep it, with its Finding", async () => {
  const ida = person("ida");
  const wrong = "0051203361";
  const first = await added(ida, "a.xml", xml({ taxId: wrong }));
  await added(ida, "b.xml", xml({ number: "OR/2", taxId: wrong }));
  await added(ida, "inna-nazwa.xml", xml({ number: "OR/3", name: "Zupełnie Inna Firma", taxId: wrong }));
  await added(ida, "inny-numer.xml", xml({ number: "OR/4", taxId: "0051203317" }));
  const [, { company, imports }] = await join(ida, first.id, {});
  expect(imports.map(({ name }) => name).sort()).toEqual(["a.xml", "b.xml"]);
  const { invoices } = await ida.list({ company: company.id });
  expect(invoices.map(({ number, attention }) => [number, attention.includes("tax_id")]).sort()).toEqual([["OR/2", true], ["OR/2026/12/308", true]]);
  expect((await ida.ask<Invoice>(`invoices/${invoices[0]!.id}`)).buyer.taxId).toBe(wrong);
  expect((await ida.imports()).filter(({ state }) => state === "no_company").map(({ name }) => name).sort()).toEqual(["inna-nazwa.xml", "inny-numer.xml"]);
});

test("a tax number with a wrong check digit, or one that was not read, has to be corrected first", async () => {
  const igor = person("igor");
  const file = await readByModel(igor, { buyer: { name: "Pracownia Cicha Sowo", taxId: null, address: null } });
  expect(file.sides!.buyer).toMatchObject({ taxId: "", canBeAdded: true });
  for (const taxId of ["", "0051203317", "123", "DE001203316", "005120331A"]) {
    expect([taxId, ...(await join(igor, file.id, { taxId }))]).toEqual([taxId, 400, { error: "Ten NIP jest nieprawidłowy. Sprawdź go na dokumencie i popraw." }] as never);
  }
  expect((await join(igor, file.id, { name: "  " }))[0]).toBe(400);
  expect((await igor.imports())[0]).toEqual(file);
  const [, { company, imports }] = await join(igor, file.id, { taxId: "PL 005-120-33-16" });
  expect(company).toMatchObject({ name: OWL.name, taxId: OWL.taxId });
  // The person has just read them from the document, so nothing is left to fill in.
  expect(await igor.ask<Invoice>(`invoices/${imports[0]!.invoices[0]!.id}`)).toMatchObject({ buyer: { name: OWL.name, taxId: OWL.taxId }, unsure: [], attention: ["unpaid"] });
  expect(await added(igor, "good.xml", xml({ number: paper.number }).replaceAll("0067633605", OAK.taxId))).toMatchObject({ state: "failed" });
});

test("what an e-invoice says about a side stays, also when the person gives the Company another number", async () => {
  const lena = person("lena");
  const file = await added(lena, "a.xml", xml({ taxId: "0051203317" }));
  const [, { company, imports }] = await join(lena, file.id, {});
  expect(await lena.ask<Invoice>(`invoices/${imports[0]!.invoices[0]!.id}`)).toMatchObject({ companyId: company.id, buyer: { taxId: "0051203317" }, attention: ["tax_id", "unpaid"] });
});

test("a right tax number of an e-invoice cannot be typed over with another one", async () => {
  const nela = person("nela");
  const { id } = await added(nela, "a.xml", xml());
  expect(await join(nela, id, { taxId: OAK.taxId })).toEqual([409, { error: "Na e-fakturze jest inny, poprawny NIP tej firmy: 0051203316. Firma musi mieć ten sam." }] as never);
  expect(await names(nela)).toEqual(DEMO);
  expect((await join(nela, id, {}))[0]).toBe(201);
});

test("a side that has no Polish tax number cannot be added", async () => {
  const roma = person("roma");
  const nobody = await added(roma, "none.xml", xml().replace("<NIP>0051203316</NIP>", "<BrakID>1</BrakID>"));
  expect(nobody.sides!.buyer).toMatchObject({ taxId: "", canBeAdded: false });
  const foreign = await readByModel(roma, { buyer: { ...OWL, taxId: "DE001234567" } });
  expect(foreign.sides).toMatchObject({ buyer: { canBeAdded: false }, seller: { canBeAdded: true } });
  for (const { id } of [nobody, foreign]) expect((await join(roma, id, {}))[0]).toBe(409);
  expect(await names(roma)).toEqual(DEMO);
});

test("a known tax number leads to the Company that has it, and does not make another one", async () => {
  const adam = person("adam");
  const file = await readByModel(adam, { buyer: { name: "Kwarc", taxId: "0048757490", address: null } });
  const [status, { company, isNew, imports }] = await join(adam, file.id, { name: "Kwarc", taxId: "0048757499" });
  expect([status, isNew, company.name]).toEqual([201, false, "Kwarcowa Piekarnia"]);
  expect(imports).toMatchObject([{ state: "done", invoices: [{ companyId: company.id }] }]);
  expect(await names(adam)).toEqual(DEMO);
});

test("two Companies cannot have the same name, because a question names them", async () => {
  const basia = person("basia");
  const { id } = await added(basia, "a.xml", xml());
  expect(await join(basia, id, { name: "kwarcowa  piekarnia" })).toEqual([409, { error: "W biurze jest już firma o tej nazwie, z innym NIP. Dopisz do nazwy coś, co je odróżni." }] as never);
  expect((await join(basia, id, { name: "Kwarcowa Piekarnia 2" }))[0]).toBe(201);
});

test("an Office has a limit of Companies", async () => {
  const celina = person("celina");
  const WEIGHTS = [6, 5, 7, 2, 3, 4, 5, 6, 7];
  const numbers = Array.from({ length: 60 }, (_, at) => `0070${String(at).padStart(5, "0")}`).map((start) => [start, [...start].reduce((sum, digit, at) => sum + WEIGHTS[at]! * Number(digit), 0) % 11] as const).flatMap(([start, check]) => (check < 10 ? [`${start}${check}`] : []));
  const wanted = numbers.slice(0, MAX_COMPANIES - DEMO.length + 1);
  for (const [at, taxId] of wanted.entries()) await celina.add(`${at}.xml`, xml({ number: `N/${at}`, name: `Firma nr ${at}`, taxId }));
  const waiting = (await celina.settled()).reverse();
  const answers = await Promise.all(waiting.map(({ id, sides }) => join(celina, id, { name: sides!.buyer.name, taxId: sides!.buyer.taxId })));
  expect(answers.map(([status]) => status).sort()).toEqual([...wanted.slice(1).map(() => 201), 409]);
  expect(answers.find(([status]) => status === 409)![1].error).toBe(`Biuro może mieć najwyżej ${MAX_COMPANIES} firm. Przywrócenie danych usuwa dodane.`);
  expect(await names(celina)).toHaveLength(MAX_COMPANIES);
  expect((await celina.imports()).filter(({ state }) => state === "no_company")).toHaveLength(1);
});

test("another person's import looks like one that does not exist, and one that no longer waits is left alone", async () => {
  const [darek, piotr] = [person("darek"), person("piotr")];
  const { id } = await added(darek, "a.xml", xml());
  expect(await join(piotr, id, {})).toEqual([404, { error: "Nie ma takiego importu." }] as never);
  expect((await request(`imports/${id}/company`, {}, "POST")).status).toBe(401);
  expect(await names(piotr)).toEqual(DEMO);
  await join(darek, id, {});
  expect((await join(darek, id, { side: "seller", name: OAK.name, taxId: OAK.taxId }))[0]).toBe(409);
  expect(await names(darek)).toEqual([...DEMO, OWL.name]);
});

test("parallel clicks make one Company and one Invoice", async () => {
  const filip = person("filip");
  const before = (await filip.list()).invoices.length;
  const { id } = await added(filip, "a.xml", xml());
  const all = await Promise.all(Array.from({ length: 5 }, () => join(filip, id, {})));
  expect(all.map(([status]) => status)).toEqual([201, 201, 201, 201, 201]);
  expect(all.filter(([, { isNew }]) => isNew)).toHaveLength(1);
  expect(new Set(all.map(([, { company }]) => company.id)).size).toBe(1);
  expect(await names(filip)).toEqual([...DEMO, OWL.name]);
  expect((await filip.list()).invoices).toHaveLength(before + 1);
});

test("an import that waits goes to the account at sign-in, and the account adds the Company", async () => {
  const { id } = await added(person("gosc-1", "guest"), "a.xml", xml());
  const hela = person("hela", "user", ["gosc-1"]);
  expect((await join(hela, id, {}))[0]).toBe(201);
  expect(await names(hela)).toEqual([...DEMO, OWL.name]);
  expect((await join(person("gosc-1", "guest"), id, {}))[0]).toBe(404);
});

test("an import that waits can be removed, and the same file again changes nothing", async () => {
  const zofia = person("zofia");
  const { id } = await added(zofia, "a.xml", xml());
  expect((await zofia.add("b.xml", xml())).fresh).toBe(0);
  expect(await zofia.settled()).toMatchObject([{ id, state: "no_company" }]);
  await zofia.ask(`imports/${id}`, "DELETE");
  expect(await zofia.imports()).toEqual([]);
});

test("restoring the data removes the added Companies with everything of theirs", async () => {
  const wera = person("wera");
  const before = await wera.office();
  const all = (await wera.list()).invoices.length;
  await join(wera, (await added(wera, "a.xml", xml())).id, {});
  expect(await wera.ask<Office>("office/restore", "POST")).toEqual(before);
  expect((await wera.list()).invoices).toHaveLength(all);
  expect(await added(wera, "a.xml", xml())).toMatchObject({ state: "no_company" });
});

test("questions, Findings, the Month Report and a message work for an added Company", async () => {
  const ula = asking.person("ula");
  const [, { company }] = await join(ula, (await added(ula, "a.xml", xml())).id, {});
  expect((await ula.chat("sums")).text).toContain("327,89");
  expect((await ula.chat("findings")).card!.rows).toHaveLength(1);
  expect((await ula.chat("report")).report).toMatchObject({ company: OWL.name, view: { company: company.id } });
  expect((await ula.chat("message")).message).toMatchObject({ company: OWL.name, to: "pracownia-cicha-sowa@example.com" });
});

test("what the Office already has with the new Company comes to it too, to be checked", async () => {
  const unai = person("unai");
  const bakeryCost = (number: string) => bakery.replace("OR/2026/12/308", number).replace("Opakowania Ryś &amp; Syn Sp. z o.o.", OWL.name).replace("0067633605", OWL.taxId).replace("<P_9A>2.50</P_9A>", "<P_9A>3.00</P_9A><P_10>1.00</P_10>");
  await added(unai, "earlier.xml", bakeryCost("CS/1"));
  await added(unai, "rejected.xml", bakeryCost("CS/2"));
  const { invoices } = await unai.list();
  const idOf = (number: string) => invoices.find((one) => one.number === number)!.id;
  await unai.send("invoices/decide", { ids: [idOf("CS/1")], state: "approved" });
  await unai.send("invoices/decide", { ids: [idOf("CS/2")], state: "rejected" });

  const waiting = await added(unai, "waits.xml", xml({ number: "OR/9" }));
  const [status, { company }] = await join(unai, waiting.id, {});
  expect(status).toBe(201);
  const all = (await unai.list()).invoices;
  expect(all.filter(({ companyId }) => companyId === company.id).map(({ number, direction, state }) => `${number} ${direction} ${state}`).sort()).toEqual(["CS/1 sales to_check", "OR/9 cost to_check"]);

  const file = (await unai.imports()).find(({ name }) => name === "earlier.xml")!;
  expect(file.invoices).toHaveLength(2);
  const [sale, cost] = await Promise.all(file.invoices.map(({ id }) => unai.ask<Invoice>(`invoices/${id}`)));
  expect(cost).toMatchObject({ id: idOf("CS/1"), state: "approved", direction: "cost" });
  expect(cost!.lines[1]!.discount).toBe(100);
  expect(sale).toMatchObject({ companyId: company.id, lines: cost!.lines, texts: cost!.texts, seller: cost!.seller, buyer: cost!.buyer, gross: cost!.gross, original: "earlier.xml" });
  expect(await added(unai, "again.xml", `${bakeryCost("CS/1")}\n`)).toMatchObject({ state: "done", known: true });
});
