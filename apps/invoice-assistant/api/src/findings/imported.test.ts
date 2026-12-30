import { expect, test } from "bun:test";
import type { FindingList, Invoice, SumsFinding } from "../../../shared/types.ts";
import { openInvoices } from "../testing/app.ts";

const one = await openInvoices({ today: "2026-12-20" });
const two = await openInvoices({ today: "2026-12-20", database: one.database });
type Person = ReturnType<typeof one.person>;

const bakery = await Bun.file(new URL("../../../samples/cost-bakery.xml", import.meta.url)).text();
const findings = async (who: Person) => (await who.ask<FindingList>("findings")).findings;
const change = (...pairs: [string, string][]) => pairs.reduce((xml, [from, to]) => {
  if (!xml.includes(from)) throw new Error(`Not in the sample: ${from}`);
  return xml.replace(from, to);
}, bakery);
/** The Invoice that a file gives, for a person of its own. */
async function read(name: string, xml: string): Promise<Invoice> {
  const who = one.person(name);
  await who.add(`${name}.xml`, xml);
  const [{ error, invoices }] = (await who.settled()) as [Awaited<ReturnType<Person["settled"]>>[number]];
  if (!invoices.length) throw new Error(`${name}: ${error}`);
  return who.ask<Invoice>(`invoices/${invoices[0]!.id}`);
}

test("the same Invoice from two Sources is one Finding, also when two programs import at once", async () => {
  const people = Array.from({ length: 4 }, (_, at) => `both-${at}`);
  await Promise.all(people.map(async (name) => {
    const [here, there] = [one.person(name), two.person(name)];
    const before = (await findings(here)).length;
    await here.ksef();
    const [cost] = (await here.settled()).flatMap(({ invoices, name: file }) => (file.startsWith("0037983654") ? invoices : []));
    const original = await (await one.request(`invoices/${cost!.id}/original`, here.session)).text();
    await Promise.all([there.add("a.xml", original), here.add("b.xml", `${original}\n`), there.ksef()]);
    await there.settled();
    const all = await findings(there);
    expect(all).toHaveLength(before + 1);
    const added = all.filter((found) => found.kind === "duplicate" && found.invoices.includes(cost!.id));
    expect(added).toEqual([expect.objectContaining({ copies: [expect.objectContaining({ source: "file", gross: 98400 }), expect.objectContaining({ source: "ksef", gross: 98400 })] })]);
    expect(await findings(here)).toEqual(all);
  }));
});

test("a Finding closed as fine comes back when the values it is about change", async () => {
  const ida = one.person("ida");
  const before = (await findings(ida)).find(({ kind }) => kind === "missing")!;
  await ida.send(`findings/${before.id}/close`, { reason: "umowa zakończona" });
  // The Invoice for that month comes, and the next one does not.
  const phone = change(["0067633605", "0009139099"], ["OR/2026/12/308", "TS/2026/11/5588"], ["<P_1>2026-12-15", "<P_1>2026-11-07"], ["<Termin>2026-12-29", "<Termin>2026-12-31"]);
  await ida.add("telefon.xml", phone);
  await ida.settled();
  const [now] = (await findings(ida)).filter(({ kind }) => kind === "missing");
  expect(now).toMatchObject({ month: "2026-12", closed: null });
  expect(now!.id).not.toBe(before.id);
});

test("rounding of VAT by a few grosze is no Finding, and a real difference is, with both numbers", async () => {
  const parts = async (name: string, xml: string) => (await read(name, xml)).findings.flatMap((found) => (found.kind === "sums" ? found.parts : []));
  expect(await parts("exact", bakery)).toEqual([]);
  expect(await parts("rounded", change(["<P_14_1>43.14", "<P_14_1>43.17"], ["<P_15>327.89", "<P_15>327.92"]))).toEqual([]);
  expect(await parts("too much", change(["<P_14_1>43.14", "<P_14_1>43.18"], ["<P_15>327.89", "<P_15>327.93"]))).toEqual([{ part: "vat", stated: 5038, counted: 5034 }]);
  expect(await parts("net", change(["<P_13_1>187.55", "<P_13_1>178.55"], ["<P_15>327.89", "<P_15>318.89"]))).toEqual([{ part: "net", stated: 26855, counted: 27755 }]);
  expect(await parts("gross", change(["<P_15>327.89", "<P_15>372.89"]))).toEqual([{ part: "gross", stated: 37289, counted: 32789 }]);
});

test("VAT that a line states is compared with its rate, also when the total is right, and a line that states none is not", async () => {
  const stating = (vat: string) => bakery.replace(/(<P_11>90.00<\/P_11>)/, `$1<P_11Vat>${vat}</P_11Vat>`);
  const parts = async (name: string, xml: string) => (await read(name, xml)).findings.flatMap((found) => (found.kind === "sums" ? found.parts : []));
  expect(stating("7.20")).not.toBe(bakery);
  expect(await parts("line right", stating("7.20"))).toEqual([]);
  expect(await parts("line rounded", stating("7.21"))).toEqual([]);
  expect(await parts("line wrong", stating("2.70"))).toEqual([{ part: "vat", stated: 270, counted: 720, line: { at: expect.any(Number), name: expect.any(String) } }]);
});

test("quantity times price is compared with the net amount of each line, with room for a rounded price and with the discount that the document states", async () => {
  /** One line, whose sums agree with whatever net amount it states. */
  const parts = async (name: string, quantity: string, price: string, net: string, discount = "") => {
    const vat = (Math.round(Number(net) * 23) / 100).toFixed(2);
    const line = `<FaWiersz><NrWierszaFa>1</NrWierszaFa><P_7>Towar</P_7><P_8A>szt.</P_8A><P_8B>${quantity}</P_8B><P_9A>${price}</P_9A>${discount && `<P_10>${discount}</P_10>`}<P_11>${net}</P_11><P_12>23</P_12></FaWiersz>`;
    const xml = bakery.replace(/<P_13_1>[\s\S]*?<\/P_15>/, `<P_13_1>${net}</P_13_1><P_14_1>${vat}</P_14_1><P_15>${(Number(net) + Number(vat)).toFixed(2)}</P_15>`).replace(/<FaWiersz>[\s\S]*<\/FaWiersz>/, line);
    const { findings } = await read(name, xml);
    return findings.flatMap((found) => (found.kind === "sums" ? found.parts : []));
  };
  const net = (stated: number, counted: number, discount?: number): SumsFinding["parts"] => [{ part: "net", stated, counted, line: { at: 1, name: "Towar", ...(discount && { discount }) } }];
  expect(await parts("q-exact", "40", "50.00", "2000.00")).toEqual([]);
  expect(await parts("q-higher", "40", "50.00", "2100.00")).toEqual(net(210000, 200000));
  expect(await parts("q-lower", "40", "50.00", "1900.00")).toEqual(net(190000, 200000));
  // A third of a zloty printed as 0.33: half a grosz for each of 300, and one more.
  expect(await parts("q-rounded", "300", "0.33", "100.00")).toEqual([]);
  expect(await parts("q-too-much", "300", "0.33", "100.52")).toEqual(net(10052, 9900));
  // Four decimals leave no such room.
  expect(await parts("q-decimals", "1500", "0.1217", "182.55")).toEqual([]);
  expect(await parts("q-decimals-off", "1500", "0.1217", "183.55")).toEqual(net(18355, 18255));
  expect(await parts("q-part", "1234.567", "0.6543", "807.78")).toEqual([]);
  expect(await parts("q-negative", "-3", "19.99", "-59.97")).toEqual([]);
  expect(await parts("q-negative-off", "-3", "19.99", "59.97")).toEqual(net(5997, -5997));
  expect(await parts("q-discount", "40", "50.00", "1800.00", "200.00")).toEqual([]);
  expect(await parts("q-discount-off", "40", "50.00", "2000.00", "200.00")).toEqual(net(200000, 180000, 20000));
  expect(await parts("q-discount-back", "-40", "50.00", "-1800.00", "200.00")).toEqual([]);
});

test("a line says its discount only when the document states one, and the same Invoice again is still the same", async () => {
  const xml = change(["<P_9A>2.50</P_9A>", "<P_9A>2.50</P_9A><P_10>1.00</P_10>"], ["<P_9A>60.00</P_9A>", "<P_9A>60.00</P_9A><P_10>0</P_10>"]);
  const { lines } = await read("off", xml);
  expect(lines.map(({ name, discount }) => [name, discount])).toEqual([["Torba papierowa z nadrukiem", undefined], ["Taśma papierowa", 100], ["Dostawa", undefined]]);
  expect(lines.map((line) => "discount" in line)).toEqual([false, true, false]);
  const who = one.person("off");
  await who.add("again.xml", `${xml}\n`);
  expect((await who.settled()).find(({ name }) => name === "again.xml")).toMatchObject({ state: "done", known: true });
});

test("the simulated KSeF and the samples bring no Finding about sums", async () => {
  const sums = async (who: Person) => (await findings(who)).filter(({ kind }) => kind === "sums");
  const who = one.person("all");
  const before = await sums(who);
  await who.ksef();
  for (const name of ["cost-bakery", "sales-studio"]) await who.add(`${name}.xml`, await Bun.file(new URL(`../../../samples/${name}.xml`, import.meta.url)).text());
  const brought = await who.settled();
  expect(brought.length).toBeGreaterThanOrEqual(10);
  expect(brought.filter(({ state }) => state !== "done")).toEqual([]);
  expect(await sums(who)).toEqual(before);
});

test("a tax number is wrong when its check digit is, and a foreign or missing one is not checked", async () => {
  const wrong = async (name: string, xml: string) => (await read(name, xml)).findings.flatMap((found) => (found.kind === "tax_id" ? [[found.side, found.taxId]] : []));
  const sale = (await Bun.file(new URL("../../../samples/sales-studio.xml", import.meta.url)).text());
  const buyer = /(<Podmiot2>[\s\S]*?)<NIP>\d+<\/NIP>/;
  expect(await wrong("good", bakery)).toEqual([]);
  expect(await wrong("swapped", change(["0067633605", "0067636305"]))).toEqual([["seller", "0067636305"]]);
  expect(await wrong("buyer", sale.replace(buyer, "$1<NIP>0012345678</NIP>"))).toEqual([["buyer", "0012345678"]]);
  expect(await wrong("nobody", sale.replace(buyer, "$1<BrakID>1</BrakID>"))).toEqual([]);
  expect(await wrong("union", sale.replace(buyer, "$1<KodUE>DE</KodUE><NrVatUE>123456789</NrVatUE>"))).toEqual([]);
  expect(await wrong("elsewhere", sale.replace(buyer, "$1<KodKraju>US</KodKraju><NrID>1234567890</NrID>"))).toEqual([]);
});

test("a payment is read from the document, and a part of it is not a payment", async () => {
  const paid = async (name: string, inside: string) => (await read(name, change(["<Platnosc>", `<Platnosc>${inside}`]))).paidOn;
  expect(await paid("whole", "<Zaplacono>1</Zaplacono><DataZaplaty>2026-12-16</DataZaplaty>")).toBe("2026-12-16");
  const part = (day: string) => `<ZaplataCzesciowa><KwotaZaplatyCzesciowej>100</KwotaZaplatyCzesciowej><DataZaplatyCzesciowej>${day}</DataZaplatyCzesciowej></ZaplataCzesciowa>`;
  expect(await paid("part", `<ZnacznikZaplatyCzesciowej>1</ZnacznikZaplatyCzesciowej>${part("2026-12-16")}`)).toBeNull();
  expect(await paid("in parts", `<ZnacznikZaplatyCzesciowej>2</ZnacznikZaplatyCzesciowej>${part("2026-12-17")}${part("2026-12-16")}`)).toBe("2026-12-17");
});

test("a document out of scope is on the list and marked, and only its lines stay in the original", async () => {
  const cases: [name: string, xml: string, outOfScope: string[]][] = [
    ["euro", change(["PLN", "EUR"]), ["currency"]],
    ["correction", change([">VAT<", ">KOR<"], ["<P_15>327.89", "<P_15>-327.89"]), ["correction"]],
    ["advance", change([">VAT<", ">ZAL<"]).replace(/<FaWiersz>[\s\S]*<\/FaWiersz>/, ""), ["advance"]],
    ["settlement", change([">VAT<", ">ROZ<"]), ["advance"]],
    ["simplified", change([">VAT<", ">UPR<"]), ["simplified"]],
    ["both", change(["PLN", "EUR"], [">VAT<", ">KOR_ZAL<"]), ["currency", "correction"]],
    ["reverse", change(["<P_12>8<", "<P_12>oo<"]), ["rate"]],
    ["margin", change(["<P_15>", "<P_13_11>10.00</P_13_11><P_15>"]), ["procedure"]],
    ["gross prices", change(["<P_9A>60.00</P_9A>", "<P_9B>64.80</P_9B>"], ["<P_11>90.00</P_11>", "<P_11A>97.20</P_11A>"]), ["gross_prices"]],
  ];
  for (const [name, xml, outOfScope] of cases) {
    const who = one.person(name);
    const before = (await who.list()).sums;
    expect([name, await read(name, xml)]).toMatchObject([name, { number: "OR/2026/12/308", outOfScope, lines: [], findings: [], currency: xml.includes("EUR") ? "EUR" : "PLN" }]);
    expect([name, (await who.list()).sums]).toEqual([name, before]);
  }
});
