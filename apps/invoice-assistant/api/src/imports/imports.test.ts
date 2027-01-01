import { expect, test } from "bun:test";
import type { Invoice } from "../../../shared/types.ts";
import { openInvoices } from "../testing/app.ts";

const { person, request, setToday } = await openInvoices({ today: "2026-12-30" });
const sample = (name: string) => Bun.file(new URL(`../../../samples/${name}.xml`, import.meta.url)).text();
const [bakery, studio] = [await sample("cost-bakery"), await sample("sales-studio")];
const everything = async (who: ReturnType<typeof person>) => (await who.list()).invoices.map(({ id }) => id).sort();

test("the simulated KSeF brings Invoices that the Office did not have, to be checked", async () => {
  const ola = person("ola");
  const before = await everything(ola);
  const { imports, fresh } = await ola.ksef();
  expect(fresh).toBe(imports.length);
  expect(fresh).toBeGreaterThan(3);

  const done = await ola.settled();
  expect(done.map(({ source, state }) => `${source} ${state}`)).toEqual(imports.map(() => "ksef done"));
  const added = done.flatMap(({ invoices }) => invoices);
  expect(added.filter(({ id }) => before.includes(id))).toEqual([]);
  expect(await everything(ola)).toEqual([...before, ...added.map(({ id }) => id)].sort());
  for (const { id } of added) expect(await ola.ask<Invoice>(`invoices/${id}`)).toMatchObject({ source: "ksef", state: "to_check" });
});

test("an Invoice between two Companies of the Office is a sale of one and a cost of the other", async () => {
  const { companies } = await person("ola").office();
  const both = (await person("ola").settled()).find(({ invoices }) => invoices.length === 2)!;
  const [sale, cost] = await Promise.all(both.invoices.map(({ id }) => person("ola").ask<Invoice>(`invoices/${id}`)));
  expect([sale!.direction, cost!.direction]).toEqual(["sales", "cost"]);
  const nameOf = (id: string) => companies.find((company) => company.id === id)!.name;
  expect([nameOf(sale!.companyId), nameOf(cost!.companyId)]).toEqual([sale!.seller.name, sale!.buyer.name]);
});

test("a file gives the same kind of Invoice as KSeF, with everything that is in it", async () => {
  const piotr = person("piotr");
  await piotr.add("koszt.xml", bakery);
  const [{ invoices, ...one }] = (await piotr.settled()) as [Awaited<ReturnType<typeof piotr.settled>>[number]];
  expect(one).toMatchObject({ source: "file", name: "koszt.xml", state: "done", known: false, error: null });
  const { companies } = await piotr.office();
  expect(await piotr.ask<Invoice>(`invoices/${invoices[0]!.id}`)).toEqual({
    id: invoices[0]!.id,
    companyId: companies.find(({ name }) => name === "Kwarcowa Piekarnia")!.id,
    direction: "cost",
    number: "OR/2026/12/308",
    partner: "Opakowania Ryś & Syn Sp. z o.o.",
    category: "materials",
    state: "to_check",
    source: "file",
    issuedOn: "2026-12-15",
    soldOn: "2026-12-14",
    dueOn: "2026-12-29",
    seller: { name: "Opakowania Ryś & Syn Sp. z o.o.", taxId: "0067633605", address: "ul. Tekturowa 11, 00-013 Warszawa" },
    buyer: { name: "Kwarcowa Piekarnia", taxId: "0048757499", address: "ul. Drożdżowa 5, 00-011 Warszawa" },
    lines: [
      { name: "Torba papierowa z nadrukiem", quantity: 1500, unit: "szt.", unitPrice: 12.17, vatRate: "23", net: 18255, vat: 4199, gross: 22454 },
      { name: "Taśma papierowa", quantity: 2, unit: "szt.", unitPrice: 250, vatRate: "23", net: 500, vat: 115, gross: 615 },
      { name: "Dostawa", quantity: 1.5, unit: "kurs", unitPrice: 6000, vatRate: "8", net: 9000, vat: 720, gross: 9720 },
    ],
    net: 27755,
    vat: 5034,
    gross: 32789,
    original: "koszt.xml",
    pages: 0,
    texts: [],
    byModel: false,
    corrected: false,
    unsure: [],
    paidOn: null,
    currency: "PLN",
    outOfScope: [],
    attention: ["unpaid"],
    findings: [expect.objectContaining({ kind: "unpaid", dueOn: "2026-12-29", gross: 32789 })],
    ifPaid: [expect.any(String)],
    decisions: [],
  });
});

test("a sale with an exempt line and a period is read too", async () => {
  const piotr = person("piotr");
  await piotr.add("sprzedaz.xml", studio);
  const { invoices } = (await piotr.settled()).find(({ name }) => name === "sprzedaz.xml")!;
  expect(await piotr.ask<Invoice>(`invoices/${invoices[0]!.id}`)).toMatchObject({
    direction: "sales", partner: "Teatr Papierowy Smok", soldOn: "2026-12-17", net: 320000, vat: 55200, gross: 375200,
    lines: [{ vatRate: "23", vat: 55200 }, { vatRate: "exempt", net: 80000, vat: 0, gross: 80000 }],
  });
});

test("the same import again adds nothing", async () => {
  const roma = person("roma");
  await roma.ksef();
  await roma.add("a.xml", bakery);
  const first = await roma.settled();
  const invoices = await everything(roma);

  setToday("2027-01-04");
  const again = await roma.ksef();
  expect((await roma.add("the same with another name.xml", bakery)).fresh).toBe(0);
  setToday("2026-12-30");
  expect(again.fresh).toBe(0);
  expect(await roma.settled()).toEqual(first);
  expect(await everything(roma)).toEqual(invoices);

  await roma.add("saved again.xml", bakery.replace("09:30:00Z", "11:00:00Z"));
  const [newest] = await roma.settled();
  expect(newest).toMatchObject({ state: "done", known: true, invoices: first.find(({ source }) => source === "file")!.invoices });
  expect(await everything(roma)).toEqual(invoices);
});

test("the same number with other amounts is not taken for the same Invoice", async () => {
  const roma = person("roma");
  const invoices = await everything(roma);
  await roma.add("changed.xml", bakery.replace("<P_15>327.89", "<P_15>427.89"));
  const [newest] = await roma.settled();
  expect(newest).toMatchObject({ state: "failed", error: "Faktura OR/2026/12/308 tego sprzedawcy już jest w biurze, z inną datą albo kwotami." });
  expect(await everything(roma)).toEqual(invoices);
});

test("a sum that disagrees with the lines stays as the document states it", async () => {
  const zofia = person("zofia");
  await zofia.add("sum.xml", bakery.replace("<P_15>327.89", "<P_15>427.89"));
  const [{ invoices }] = (await zofia.settled()) as [Awaited<ReturnType<typeof zofia.settled>>[number]];
  expect(await zofia.ask<Invoice>(`invoices/${invoices[0]!.id}`)).toMatchObject({ net: 27755, vat: 5034, gross: 42789 });
});

test("a file that is not a good e-invoice says why, and does not stop the others", async () => {
  const hania = person("hania");
  const bad: [name: string, content: string | Uint8Array<ArrayBuffer>, error: string][] = [
    ["entity", bakery.replace("<Faktura", '<!DOCTYPE Faktura [<!ENTITY secret SYSTEM "file:///etc/passwd">]>\n<Faktura').replace("OR/2026/12/308", "&secret;"), "Plik ma deklarację DOCTYPE. Ze względów bezpieczeństwa takie pliki nie są czytane."],
    ["bomb", `<!DOCTYPE a [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;">]><a>&b;</a>`, "Plik ma deklarację DOCTYPE. Ze względów bezpieczeństwa takie pliki nie są czytane."],
    ["unknown entity", bakery.replace("OR/2026/12/308", "&secret;"), "Plik nie jest poprawnym dokumentem XML."],
    ["cut", bakery.slice(0, 900), "Plik nie jest poprawnym dokumentem XML."],
    ["deep", "<a>".repeat(300_000), "Plik ma zbyt wiele poziomów zagnieżdżenia."],
    ["page", "<html><body>Faktura</body></html>", "To nie jest e-faktura w strukturze FA(3)."],
    ["older", bakery.replace("2025/06/25/13775", "2023/06/29/12648"), "To nie jest e-faktura w strukturze FA(3)."],
    ["encoding", new Uint8Array([...new TextEncoder().encode("<a>"), 0xb1, 0xe6]), "Plik nie jest zapisany w UTF-8."],
    ["no number", bakery.replace(/<P_2>.*<\/P_2>/, ""), "W pliku brakuje pola P_2."],
    ["two totals", bakery.replace("<P_15>", "<P_15>1.00</P_15><P_15>"), "Pole P_15 jest w pliku więcej niż raz."],
    ["amount", bakery.replace("<P_15>327.89", "<P_15>1e9"), "Nieprawidłowa wartość pola P_15."],
    ["day", bakery.replace("<P_1>2026-12-15", "<P_1>2026-02-30"), "Nieprawidłowa wartość pola P_1."],
    ["kind", bakery.replace(">VAT<", ">ABC<"), "Nieprawidłowa wartość pola RodzajFaktury."],
    ["rate", bakery.replace("<P_12>8<", "<P_12>99<"), "Nieprawidłowa wartość pola P_12."],
    ["currency", bakery.replace("PLN", "złote"), "Nieprawidłowa wartość pola KodWaluty."],
  ];
  const before = await everything(hania);
  for (const [name, content] of bad) await hania.add(name, content);
  await hania.add("good", bakery);
  const [good, ...others] = await hania.settled();
  expect(good).toMatchObject({ name: "good", state: "done" });
  expect(others.reverse().map(({ name, state, error, invoices }) => [name, state, error, invoices])).toEqual(bad.map(([name, , error]) => [name, "failed", error, []]));
  expect(await everything(hania)).toHaveLength(before.length + 1);
});

test("a file that is too large or of another kind is refused at once", async () => {
  const hania = person("hania");
  const send = async (content: string | Uint8Array<ArrayBuffer>, language = "pl", name = "a.xml") => {
    const response = await request(`imports/file?name=${name}`, { ...hania.session, "accept-language": language }, "POST", content);
    return [response.status, ((await response.json()) as { error?: string }).error];
  };
  const before = await hania.imports();
  expect(await send(bakery + " ".repeat(1_000_000))).toEqual([413, "Plik XML jest za duży. Limit to 1 MB."]);
  expect(await send(new Uint8Array([0x50, 0x4b, 3, 4]), "en")).toEqual([415, "This is not an XML file, a PDF or a picture in JPEG, PNG or WebP."]);
  expect(await send(new Uint8Array(8_000_001))).toEqual([413, "Plik jest za duży. Limit to 8 MB."]);
  expect(await send(new Uint8Array([0, 0, 0, 24, ...new TextEncoder().encode("ftypheic"), 0, 0]))).toEqual([415, "Zdjęć HEIC nie da się odczytać. Zapisz je jako JPEG."]);
  expect((await send(""))[0]).toBe(415);
  expect((await send(bakery, "pl", ""))[0]).toBe(400);
  expect(await hania.imports()).toEqual(before);
});

test("the reason of a failure is in the language of the reader", async () => {
  const hania = person("hania");
  const response = await request("imports", { ...hania.session, "accept-language": "en" });
  const { imports } = (await response.json()) as { imports: { name: string; error: string }[] };
  expect(imports.find(({ name }) => name === "currency")!.error).toBe("The value of the field KodWaluty is wrong.");
});

test("a failed import can be tried again or removed, and only by its owner", async () => {
  const [hania, igor] = [person("hania"), person("igor")];
  const all = await hania.imports();
  const [bad, good] = [all.find(({ name }) => name === "cut")!, all.find(({ name }) => name === "good")!];
  expect(await igor.imports()).toEqual([]);
  expect([await igor.status(`imports/${bad.id}/retry`, "POST"), await igor.status(`imports/${bad.id}`, "DELETE")]).toEqual([404, 404]);
  expect(await hania.imports()).toEqual(all);

  await hania.ask(`imports/${bad.id}/retry`, "POST");
  expect(await hania.settled()).toEqual(all);
  await hania.ask(`imports/${good.id}/retry`, "POST");
  expect(await hania.settled()).toEqual(all);
  expect(await hania.status(`imports/${good.id}`, "DELETE")).toBe(409);
  await hania.ask(`imports/${bad.id}`, "DELETE");
  expect(await hania.imports()).toEqual(all.filter(({ id }) => id !== bad.id));
});

test("the original of an Invoice is kept as it came, for its owner", async () => {
  const [piotr, igor] = [person("piotr"), person("igor")];
  const { invoices } = (await piotr.settled()).find(({ name }) => name === "koszt.xml")!;
  const path = `invoices/${invoices[0]!.id}/original`;
  const response = await request(path, piotr.session);
  expect(await response.text()).toBe(bakery);
  expect(response.headers.get("content-disposition")).toStartWith("attachment");
  expect(response.headers.get("content-disposition")).toContain("koszt.xml");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(await igor.status(path)).toBe(404);
  const fromDemo = (await piotr.list({ company: (await piotr.office()).companies[0]!.id })).invoices[0]!;
  expect(await piotr.status(`invoices/${fromDemo.id}/original`)).toBe(404);
});

test("imports need a session and a known Source", async () => {
  for (const [method, path] of [["GET", "imports"], ["POST", "imports/ksef"], ["POST", "imports/northdesk"], ["POST", "imports/file?name=a"], ["POST", "imports/x/retry"], ["DELETE", "imports/x"]] as const) {
    expect([path, (await request(path, {}, method)).status]).toEqual([path, 401]);
  }
  expect(await person("gosia", "guest").status("imports/ksef", "POST")).toBe(201);
  expect(await person("ola").status("imports/post", "POST")).toBe(400);
});

test("an Office has a limit of imports, and restoring the data clears them", async () => {
  const lena = person("lena");
  const before = await everything(lena);
  await Promise.all(Array.from({ length: 200 }, (_, at) => lena.add(`${at}.xml`, `<a>${at}</a>`)));
  expect(await lena.status("imports/ksef", "POST")).toBe(409);
  expect((await lena.settled())).toHaveLength(200);
  await lena.ask("office/restore", "POST");
  expect(await lena.imports()).toEqual([]);
  expect((await lena.ksef()).fresh).toBeGreaterThan(0);
  await lena.settled();
  await lena.ask("office/restore", "POST");
  expect(await everything(lena)).toEqual(before);
});

test("an e-invoice with more than 500 lines is refused, and one with 500 comes in", async () => {
  const iga = person("iga");
  const row = /<FaWiersz>[\s\S]*?<\/FaWiersz>/.exec(bakery)![0];
  const others = bakery.match(/<FaWiersz>/g)!.length;
  const withLines = (number: string, many: number) => bakery.replace("OR/2026/12/308", number).replace(row, row.repeat(many - others + 1));
  await iga.add("500.xml", withLines("L/500", 500));
  await iga.add("501.xml", withLines("L/501", 501));
  const files = await iga.settled();
  expect(files.find(({ name }) => name === "500.xml")).toMatchObject({ state: "done" });
  expect(files.find(({ name }) => name === "501.xml")).toMatchObject({ state: "failed", error: "Faktura ma 501 pozycji. Najwięcej może być 500." });
});

test("the same number with other spaces in a second file gives a duplicate, which stops the approval", async () => {
  const nina = person("nina");
  await nina.add("a.xml", bakery);
  await nina.add("b.xml", bakery.replace("OR/2026/12/308", "OR / 2026/12/308"));
  await nina.settled();
  const both = (await nina.list()).invoices.filter(({ number }) => number.startsWith("OR"));
  expect(both.map(({ attention }) => attention)).toEqual([["duplicate", "unpaid"], ["duplicate", "unpaid"]]);
  const [, decided] = await nina.send<{ changed: string[] }>("invoices/decide", { ids: both.map(({ id }) => id), state: "approved" });
  expect(decided.changed).toEqual([]);
  await nina.send("invoices/decide", { ids: [both[1]!.id], state: "rejected" });
  expect((await nina.list()).invoices.find(({ id }) => id === both[0]!.id)!.attention).toEqual(["unpaid"]);
});
