import { expect, test } from "bun:test";
import type { Finding, FindingList, Invoice, Source } from "../../../shared/types.ts";
import { openInvoices } from "../testing/app.ts";

const { person, setToday } = await openInvoices({ today: "2026-11-20" });
type Person = ReturnType<typeof person>;

const findings = async (who: Person, filter: Record<string, string> = {}) => (await who.ask<FindingList>(`findings?${new URLSearchParams(filter)}`)).findings;
const kinds = (all: Finding[]) => all.map(({ kind }) => kind).sort();

test("the demo Office has one of each Finding, with its Company, its Invoices and the values it is about", async () => {
  const ola = person("ola");
  const { companies } = await ola.office();
  const { invoices } = await ola.list();
  const idOf = (number: string, source?: string) => invoices.find((one) => one.number === number && (!source || one.source === source))!.id;
  const told = (await findings(ola)).map(({ id, companyId, invoices: at, ...rest }) => ({ company: companies.find((one) => one.id === companyId)!.name, at, ...rest }));
  const copy = (source: Source) => ({ invoiceId: idOf("FV/2026/10/1187", source), source, issuedOn: "2026-10-18", gross: 314880, currency: "PLN", state: "to_check" as const });
  expect(told).toHaveLength(5);
  expect(told).toContainEqual({ company: "Northdesk", at: [copy("file").invoiceId, copy("ksef").invoiceId], month: "2026-10", partner: "Regały Łasica Sp. z o.o.", closed: null, kind: "duplicate", number: "FV/2026/10/1187", copies: [copy("file"), copy("ksef")] });
  expect(told).toContainEqual({ company: "Northdesk", at: [idOf("BK/10/2026/118")], month: "2026-10", partner: "Biurowiec Pod Klonem Sp. z o.o.", closed: null, kind: "unpaid", number: "BK/10/2026/118", dueOn: "2026-10-10", gross: 1008600 });
  expect(told).toContainEqual({ company: "Kwarcowa Piekarnia", at: [idOf("OZ/10/2026/56")], month: "2026-10", partner: "Opakowania Szary Zając Sp. z o.o.", closed: null, kind: "sums", number: "OZ/10/2026/56", parts: [{ part: "vat", stated: 12160, counted: 21160 }] });
  expect(told).toContainEqual({ company: "Studio Trzmiel", at: [idOf("ZD/118/10/2026")], month: "2026-10", partner: "Drukarnia Zielony Dzięcioł", closed: null, kind: "tax_id", number: "ZD/118/10/2026", side: "seller", taxId: "0081452777" });
  expect(told).toContainEqual({
    company: "Kwarcowa Piekarnia", at: [], month: "2026-10", partner: "Telekom Świerszcz Sp. z o.o.", closed: null, kind: "missing",
    earlier: ["09", "08", "07"].map((month) => ({ invoiceId: idOf(`TS/2026/${month}/5588`), number: `TS/2026/${month}/5588`, issuedOn: `2026-${month}-07`, gross: 15867, currency: "PLN" })),
  });
});

test("an Invoice and its row on the list say which Findings are open", async () => {
  const ola = person("ola");
  const { invoices } = await ola.list();
  const marked = invoices.filter(({ attention }) => attention.length).map(({ number, attention }) => `${number} ${attention}`);
  expect(marked.sort()).toEqual(["BK/10/2026/118 unpaid", "FV/2026/10/1187 duplicate", "FV/2026/10/1187 duplicate", "OZ/10/2026/56 sums", "ZD/118/10/2026 tax_id"]);
  const { id } = invoices.find(({ number }) => number === "OZ/10/2026/56")!;
  const all = await findings(ola);
  expect((await ola.ask<Invoice>(`invoices/${id}`)).findings).toEqual(all.filter(({ kind }) => kind === "sums"));
});

test("Findings are filtered by Company and month, and are for their owner only", async () => {
  const ola = person("ola");
  const [northdesk] = (await ola.office()).companies;
  expect(kinds(await findings(ola, { company: northdesk!.id }))).toEqual(["duplicate", "unpaid"]);
  expect(await findings(ola, { month: "2026-11" })).toEqual([]);
  expect(await findings(ola, { company: northdesk!.id, month: "2026-10" })).toHaveLength(2);
  expect(await findings(person("igor"), { company: northdesk!.id })).toEqual([]);
  expect(await ola.status("findings?month=never")).toBe(400);
});

test("an Office made on any day has one of each Finding, and no false one", async () => {
  for (const day of ["2026-11-01", "2026-11-02", "2026-11-09", "2026-11-30", "2026-12-31", "2027-01-01", "2027-03-01", "2027-03-29", "2028-02-29"]) {
    setToday(day);
    expect([day, kinds(await findings(person(`day-${day}`)))]).toEqual([day, ["duplicate", "missing", "sums", "tax_id", "unpaid"]]);
  }
  setToday("2026-11-20");
});

test("a monthly Invoice is missing only after the usual day of its supplier, with three days to spare", async () => {
  const wanda = person("wanda");
  const { companies } = await wanda.office();
  const studio = companies.find(({ name }) => name === "Studio Trzmiel")!.id;
  const missing = async (day: string) => {
    setToday(day);
    const all = await findings(wanda, { company: studio, month: "2026-12" });
    setToday("2026-11-20");
    return all.flatMap(({ kind, partner }) => (kind === "missing" ? [partner] : []));
  };
  expect(await missing("2026-12-05")).toEqual([]);
  expect(await missing("2026-12-06")).toEqual(["Biurowiec Pod Klonem Sp. z o.o."]);
  expect(await missing("2026-12-10")).toEqual(["Biurowiec Pod Klonem Sp. z o.o."]);
  expect(await missing("2026-12-11")).toEqual(["Biurowiec Pod Klonem Sp. z o.o.", "Telekom Świerszcz Sp. z o.o."]);
});

test("closing a Finding as fine needs a reason, and it stays closed with it", async () => {
  const zenon = person("zenon");
  const [late] = (await findings(zenon)).filter(({ kind }) => kind === "unpaid");
  for (const body of [{}, { reason: "" }, { reason: "   " }, { reason: "x".repeat(501) }, null]) expect((await zenon.send(`findings/${late!.id}/close`, body))[0]).toBe(400);
  expect(await findings(zenon)).toContainEqual(late!);

  const [status, closed] = await zenon.send<Finding>(`findings/${late!.id}/close`, { reason: "  Zapłacone gotówką. " });
  expect([status, closed]).toEqual([201, { ...late!, closed: { reason: "Zapłacone gotówką.", at: "2026-11-20T12:00:00.000Z" } }]);
  expect(await findings(zenon)).toContainEqual(closed);
  const at = await zenon.ask<Invoice>(`invoices/${late!.invoices[0]}`);
  expect([at.attention, at.findings]).toEqual([[], [closed]]);
  setToday("2026-11-22");
  expect(await findings(zenon)).toContainEqual(closed);
  setToday("2026-11-20");

  expect(await zenon.ask<Finding>(`findings/${late!.id}/reopen`, "POST")).toEqual(late!);
  expect(await findings(zenon)).toContainEqual(late!);
});

test("only the owner closes a Finding, and restoring the data opens it again", async () => {
  const [zenon, igor] = [person("zenon"), person("igor")];
  const [missing] = (await findings(zenon)).filter(({ kind }) => kind === "missing");
  expect(await igor.send(`findings/${missing!.id}/close`, { reason: "umowa" })).toEqual([404, { error: "Tej uwagi już nie ma. Dane mogły się zmienić." }]);
  expect((await zenon.send(`findings/${missing!.id}/close`, { reason: "umowa zakończona" }))[0]).toBe(201);
  await zenon.ask("office/restore", "POST");
  expect(await findings(zenon)).toContainEqual(missing!);
});
