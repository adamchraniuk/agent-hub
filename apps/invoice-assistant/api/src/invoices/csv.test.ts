import { expect, test } from "bun:test";
import type { Decided } from "../../../shared/types.ts";
import { openInvoices } from "../testing/app.ts";

const { person, request } = await openInvoices({ today: "2026-12-20" });
type Person = ReturnType<typeof person>;
const bakery = await Bun.file(new URL("../../../samples/cost-bakery.xml", import.meta.url)).text();

async function csv(who: Person, query = "", language = "pl") {
  const response = await request(`invoices/csv${query}`, { ...who.session, "accept-language": language });
  const bytes = new Uint8Array(await response.arrayBuffer());
  const rows = new TextDecoder().decode(bytes).split("\r\n");
  return { response, bytes, rows };
}
const add = async (who: Person, name: string, xml: string) => {
  await who.add(name, xml);
  const { invoices, error } = (await who.settled()).find((one) => one.name === name)!;
  if (!invoices.length) throw new Error(`${name}: ${error}`);
  return invoices[0]!.id;
};

test("the CSV has the approved Invoices of the filters and no others, ready for a Polish spreadsheet", async () => {
  const ola = person("ola");
  const { response, bytes, rows } = await csv(ola, "?month=2026-11");
  expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
  expect(response.headers.get("content-disposition")).toBe('attachment; filename=faktury-2026-11.csv');
  expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const approved = (await ola.list({ month: "2026-11", state: "approved" })).invoices;
  expect(rows[0]).toBe("Firma;Rodzaj;Numer;Wystawiona;Sprzedaż;Termin płatności;Zapłacona;Sprzedawca;NIP sprzedawcy;Nabywca;NIP nabywcy;Netto;VAT;Brutto;Waluta;Źródło;Poza zakresem");
  expect(rows.at(-1)).toBe("");
  expect(rows.slice(1, -1).map((row) => row.split(";")[2]!)).toEqual(approved.map(({ number }) => number));
  expect(rows).toContain("Kwarcowa Piekarnia;Koszt;MS 11/2026/215;2026-11-04;2026-11-04;2026-11-18;2026-11-18;Młyn Bystra Sarna;005-597-97-17;Kwarcowa Piekarnia;004-875-74-99;2506,25;125,31;2631,56;PLN;Plik;");
  expect(approved.length).toBeLessThan((await ola.list({ month: "2026-11" })).invoices.length);
  expect((await csv(ola, `?month=2026-11&company=${approved[0]!.companyId}&source=file`)).rows.length).toBeLessThan(rows.length);
  expect((await csv(ola, "?month=2030-01")).rows).toHaveLength(2);
  expect((await csv(ola, "?month=never")).response.status).toBe(400);
});

test("no value of an Invoice can become a formula or another cell", async () => {
  const eva = person("eva");
  const cell = (text: string) => bakery.replace("Opakowania Ryś &amp; Syn Sp. z o.o.", text.replaceAll("&", "&amp;")).replace("OR/2026/12/308", `X${Bun.hash(text)}`);
  const names = ['=HYPERLINK("https://example.com";"x")', "+48 500", "-1+1", "@SUM(1)", "＝1+1", 'Firma "A"; B'];
  const ids = await Promise.all(names.map((name, at) => add(eva, `${at}.xml`, cell(name))));
  for (const { invoices } of await eva.settled()) await eva.send<Decided>("invoices/decide", { ids: invoices.map(({ id }) => id), state: "approved" });
  expect(ids).toHaveLength(names.length);
  const { rows } = await csv(eva, "?month=2026-12&source=file");
  const written = rows.join("\n");
  for (const safe of [`"'=HYPERLINK(""https://example.com"";""x"")"`, "'+48 500", "'-1+1", "'@SUM(1)", "'＝1+1", '"Firma ""A""; B"']) expect(written).toContain(`;${safe};`);
});

test("an amount below zero stays a number, and a document out of scope says so with its currency", async () => {
  const jan = person("jan");
  const id = await add(jan, "a.xml", bakery.replace("PLN", "EUR").replace(">VAT<", ">KOR<").replace("<P_15>327.89", "<P_15>-327.89"));
  await jan.send("invoices/decide", { ids: [id], state: "approved" });
  const { response, rows } = await csv(jan, "?month=2026-12&source=file", "en");
  expect(response.headers.get("content-disposition")).toBe('attachment; filename=invoices-2026-12.csv');
  expect(rows.find((row) => row.includes("OR/2026/12/308"))).toEndWith(";277,55;50,34;-327,89;EUR;File;currency, correction");
});

test("the CSV is for the owner only", async () => {
  expect((await request("invoices/csv")).status).toBe(401);
  const [ola, igor] = [person("ola"), person("igor")];
  const { companyId } = (await ola.list()).invoices[0]!;
  expect((await csv(igor, `?company=${companyId}`)).rows).toHaveLength(2);
});
