import { expect, test } from "bun:test";
import type { ModelCall } from "agent-models";
import { MAX_FILE_BYTES, MAX_XML_BYTES } from "../../../shared/types.ts";
import { openInvoicesDatabase } from "../core/database.ts";
import { pdfOf } from "../evals/paper.ts";
import { openInvoices } from "../testing/app.ts";
import { type Asked, modelThat } from "../testing/fakeModel.ts";
import { answerOf, paper, strangers } from "../testing/papers.ts";

const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, " ");
let understands: object = {};
let writes: (asked: Extract<Asked, { kind: "write" }>) => string = ({ facts }) => facts;
const talks = modelThat({ reads: () => understands, writes: (asked) => writes(asked) });
let reading: Promise<void> = Promise.resolve();
/** What happens while the model thinks about a message. */
let meanwhile: (prompt: string) => Promise<unknown> = async () => {};
const model: ModelCall = async (request) => {
  if (request.prompt.includes("<message>")) {
    await meanwhile(request.prompt);
    return talks.call(request);
  }
  await reading;
  return { value: request.schema.parse(answerOf(paper)), usage: { input: 0, output: 0 } };
};
const { person, database } = await openInvoices({ today: "2026-12-30", model, times: { answer: 5000 } });
const quick = await openInvoices({ today: "2026-12-30", model, times: { answer: 1500 } });
const bare = await openInvoices({ today: "2026-12-30" });
type Person = ReturnType<typeof person>;

const bakery = await Bun.file(new URL("../../../samples/cost-bakery.xml", import.meta.url)).text();
const xml = (number: string) => bakery.replace("OR/2026/12/308", number);
const stranger = bakery.replace("OR/2026/12/308", "OR/9").replace("Kwarcowa Piekarnia", strangers.buyer.name).replace("0048757499", strangers.buyer.taxId);
async function sent(who: Person, files: Record<string, string | Uint8Array<ArrayBuffer>>) {
  const all = [];
  for (const [name, content] of Object.entries(files)) {
    const [status, file] = await who.attach(name, content);
    expect(status).toBe(201);
    all.push({ id: file.id, name });
  }
  return all;
}

test("the agent says which files it takes and how large they may be", async () => {
  expect(await person("ola").ask<object>("agent")).toMatchObject({ files: { kinds: [{ extensions: [".pdf", ".jpg", ".jpeg", ".png", ".webp"], maxBytes: 8_000_000 }, { extensions: [".xml"], maxBytes: 1_000_000 }], atOnce: 10 } });
});

test("a file without a word is read, and the answer has the values of the saved Invoice, also without a model", async () => {
  const ola = bare.person("ola");
  const said = await ola.chat("", { files: await sent(ola, { "rys.xml": bakery }) });
  const one = (await ola.list()).invoices.find(({ number }) => number === "OR/2026/12/308")!;
  expect(said.errors).toEqual([]);
  expect(plain(said.text)).toContain("**rys.xml**");
  expect(plain(said.text)).toContain("**OR/2026/12/308**, Koszt, Opakowania Ryś & Syn Sp. z o.o., z dnia");
  expect(plain(said.text)).toContain("brutto 327,89 zł");
  expect(plain(said.text)).toContain("Ja niczego nie zatwierdzam.");
  expect(said.card).toMatchObject({ rows: [{ title: "Opakowania Ryś & Syn Sp. z o.o.", invoice: one.id }], view: { company: one.companyId, month: "2026-12", invoice: one.id } });
  expect(one.state).toBe("to_check");
});

test("one answer tells of each file: a good one, a broken one, one of nobody in the Office", async () => {
  const jan = person("jan");
  const said = await jan.chat("", { files: await sent(jan, { "dobra.xml": bakery, "zepsuta.xml": "<Faktura>", "obca.xml": stranger, "stolarnia.pdf": await pdfOf(paper) }) });
  const imports = await jan.imports();
  const [failed, waits] = ["zepsuta.xml", "obca.xml"].map((name) => imports.find((one) => one.name === name)!);
  const text = plain(said.text);
  expect(text).toContain("OR/2026/12/308");
  expect(text).toContain("SK/12/2026/7");
  expect(text).toContain(`**zepsuta.xml**: nie udało się wczytać. ${plain(failed!.error!)}`);
  expect(text).toMatch(/\*\*obca\.xml\*\*: .*Opakowania Ryś & Syn Sp\. z o\.o\..*Pracownia Cicha Sowa/);
  expect(text).toContain("w zakładce „Dodaj faktury”");
  expect(said.card).toMatchObject({ label: "Wczytane pliki: 2 z 4", attention: true });
  expect(said.card!.rows).toMatchObject([{ invoice: expect.any(String) }, { title: "zepsuta.xml", tag: "Nie udało się" }, { title: "obca.xml", tag: "Czeka na firmę", import: waits!.id }, { invoice: expect.any(String) }]);
  expect(said.card!.view.import).toBeUndefined();
  expect((await jan.office()).companies).toHaveLength(3);
});

test("a file that was sent before is recognised, and a Company added in the meantime shows in a repeated answer", async () => {
  const ewa = person("ewa");
  await sent(ewa, { "a.xml": xml("OR/1") });
  await ewa.settled();
  const before = (await ewa.list()).invoices.length;
  const again = await sent(ewa, { "b.xml": xml("OR/1") });
  expect(plain((await ewa.chat("", { files: again })).text)).toContain("**b.xml**: ta faktura już jest w biurze, nic nie dodałem");
  expect((await ewa.list()).invoices).toHaveLength(before);

  const files = await sent(ewa, { "obca.xml": stranger });
  await ewa.chat("", { files });
  await ewa.send(`imports/${files[0]!.id}/company`, { side: "buyer", name: strangers.buyer.name, taxId: strangers.buyer.taxId });
  const said = await ewa.chat("", { files });
  expect(said.text).toContain("**OR/9**");
  expect(said.card!.title).toContain("Pracownia Cicha Sowa");
});

test("two files with the same content in one message are both named, and count as one Invoice", async () => {
  const jan = person("jan-dwa");
  const files = await sent(jan, { "maj.xml": bakery, "czerwiec.xml": bakery });
  const said = await jan.chat("", { files: [...files, files[0]!] });
  expect(said.text).toContain("**maj.xml**: **OR/2026/12/308**");
  expect(said.text).toContain("**czerwiec.xml**: ma tę samą treść co **maj.xml**.");
  expect(said.card).toMatchObject({ label: "Wczytane pliki: 2 z 2", rows: [{ title: "Opakowania Ryś & Syn Sp. z o.o." }, { title: "czerwiec.xml", tag: "Powtórzony" }] });
});

test("a report asked for together with files says that it covers more than the files", async () => {
  const ada = person("ada");
  understands = { wants: "report", files: "about", company: "Kwarcowa Piekarnia", month: "2026-12" };
  const said = await ada.chat("Zrób z tych faktur raport", { files: await sent(ada, { "a.xml": bakery }) });
  expect(said.text).toContain("Raport i wiadomość obejmują wszystkie faktury firmy, a nie tylko te z wysłanych plików.");
  expect(said.report!.company).toBe("Kwarcowa Piekarnia");
});

test("a file that is read for too long is named, and its reading goes on", async () => {
  const iga = quick.person("iga");
  let finish = () => {};
  reading = new Promise((done) => { finish = done; });
  const files = await sent(iga, { "szybka.xml": bakery, "wolna.pdf": await pdfOf(paper) });
  const said = await iga.chat("", { files });
  expect(said.errors).toEqual([]);
  expect(said.text).toContain("OR/2026/12/308");
  expect(said.text).toContain("**wolna.pdf**: jeszcze czytam");
  expect(said.card!.rows).toMatchObject([{}, { title: "wolna.pdf", tag: "Czytam…" }]);
  finish();
  expect((await iga.settled()).map(({ state }) => state)).toEqual(["done", "done"]);
});

const noted = (document: string, note: string) => document.replace("</Fa>", `</Fa><Stopka><Informacje><StopkaFaktury>${note}</StopkaFaktury></Informacje></Stopka>`);
async function officesOf(...owners: string[]) {
  const db = openInvoicesDatabase(database);
  try {
    return (await db.all<{ owner: string }>("SELECT owner FROM offices WHERE owner = ANY ($1) ORDER BY owner", [owners])).map(({ owner }) => owner);
  } finally {
    await db.close();
  }
}

test.each([
  ["no words", "", {}],
  ["a sum", "Ile to razem?", { wants: "sums", files: "other" }],
  ["contents", "Co tam pisze o reklamacji?", { wants: "contents", files: "about", search: [["reklamacja", "reklamacje"]] }],
  ["a report", "Przygotuj raport", { wants: "report", files: "other", company: "Kwarcowa Piekarnia", month: "2026-12" }],
  ["a letter", "Napisz wiadomość", { wants: "message", files: "other", company: "Kwarcowa Piekarnia", month: "2026-12" }],
])("signing in while the answer waits for a file: it goes on with the Office that moved to the account, %s", async (name, text, wants) => {
  const [g, a] = [`gosc ${name}`, `konto ${name}`];
  const [guest, account] = [person(g, "guest"), person(a, "user", [g])];
  let finish = () => {};
  reading = new Promise((done) => { finish = done; });
  const files = await sent(guest, { "wolna.pdf": await pdfOf(paper), "a.xml": noted(bakery, "Reklamacje opakowań w ciągu 9 dni.") });
  understands = wants;
  writes = ({ facts }) => facts;
  const answer = guest.chat(text, { files });
  await Bun.sleep(300);
  await account.office();
  finish();
  const said = await answer;
  expect(said.errors).toEqual([]);
  expect(said.text).toContain("**wolna.pdf**: **SK/12/2026/7**");
  const mine = (await account.list()).invoices.map(({ id }) => id);
  const shown = [...said.card!.rows, ...said.card!.basis].flatMap(({ invoice }) => invoice ?? []);
  expect(mine).toEqual(expect.arrayContaining(shown));
  if (name === "a sum") expect(said.card!.basis.length).toBeGreaterThan(0);
  if (name === "contents") expect(said.text).toContain("Reklamacje opakowań w ciągu 9 dni.");
  if (name === "a report") expect(said.report!.invoices.map(({ number }) => number)).toContain("SK/12/2026/7");
  if (name === "a letter") expect((await account.viaHub(`agent/artifact?kind=companyMessage&key=${said.artifact!.key}`))[0]).toBe(200);
  expect(await officesOf(g, a)).toEqual([a]);
});

test.each([["contents", { wants: "contents", search: [["reklamacja", "reklamacje"]], number: "OR/2026/12/308" }], ["a letter", { wants: "message", company: "Kwarcowa Piekarnia" }], ["one Invoice", { wants: "invoices", number: "OR/2026/12/308" }]])("signing in while the model thinks changes nothing in the answer: %s", async (name, wants) => {
  const [g, a] = [`gosc mysli ${name}`, `konto mysli ${name}`];
  const [guest, account] = [person(g, "guest"), person(a, "user", [g])];
  reading = Promise.resolve();
  await sent(guest, { "a.xml": noted(bakery, "Reklamacje opakowań w ciągu 9 dni.") });
  await guest.settled();
  understands = wants;
  meanwhile = async () => { meanwhile = async () => {}; await account.office(); };
  const said = await guest.chat("Co tam jest?");
  expect(said.errors).toEqual([]);
  expect(name === "a letter" ? said.message!.company : said.text).toContain(name === "a letter" ? "Kwarcowa Piekarnia" : name === "contents" ? "Reklamacje opakowań" : "OR/2026/12/308");
  expect(await officesOf(g, a)).toEqual([a]);
});

test("a message or a file of a guest whose Office has already moved is refused plainly, and no other Office is opened", async () => {
  const [guest, account] = [person("gosc-po", "guest"), person("konto-po", "user", ["gosc-po"])];
  reading = Promise.resolve();
  const files = await sent(guest, { "a.xml": bakery });
  await account.office();
  await account.ask("office/restore", "POST");
  for (const late of [files, []]) {
    const said = await guest.chat("Ile to razem?", { files: late });
    expect(said.errors).toEqual(["Twoje biuro przeszło na konto, na które ktoś się właśnie zalogował. Odśwież stronę i wyślij wiadomość jeszcze raz."]);
    expect([said.text, said.card]).toEqual(["", undefined]);
  }
  expect((await guest.attach("b.xml", xml("OR/2")))[0]).toBe(409);
  expect(await officesOf("gosc-po", "konto-po")).toEqual(["konto-po"]);
});

test("an account with an Office of its own keeps it, and the answer is about the Office from which the message came", async () => {
  const [guest, account] = [person("gosc-ma", "guest"), person("konto-ma", "user", ["gosc-ma"])];
  await account.office();
  let finish = () => {};
  reading = new Promise((done) => { finish = done; });
  const files = await sent(guest, { "wolna.pdf": await pdfOf(paper) });
  const answer = guest.chat("", { files });
  await Bun.sleep(300);
  await account.office();
  finish();
  expect((await answer).text).toContain("**SK/12/2026/7**");
  expect((await account.list()).invoices.map(({ number }) => number)).not.toContain("SK/12/2026/7");
  expect((await account.chat("", { files })).text).toContain("nie mam już tego pliku");
});

test("Stop ends the answer, and not the reading", async () => {
  const eli = person("eli");
  let finish = () => {};
  reading = new Promise((done) => { finish = done; });
  const files = await sent(eli, { "wolna.pdf": await pdfOf(paper) });
  const stop = new AbortController();
  const answer = await fetch(eli.address("agent/chat"), { method: "POST", signal: stop.signal, headers: { ...eli.session, "content-type": "application/json" }, body: JSON.stringify({ text: "", last: null, files }) });
  await answer.body!.getReader().read();
  stop.abort();
  finish();
  expect(await eli.settled()).toMatchObject([{ state: "done", known: false }]);
});

test("a question that came with files is answered after they were read, and only from them", async () => {
  const zoe = person("zoe");
  talks.asked.length = 0;
  understands = { wants: "sums", files: "about" };
  writes = () => "Razem to 2787,89 zł brutto.";
  const said = await zoe.chat("Ile to razem?", { files: await sent(zoe, { "a.xml": bakery, "b.pdf": await pdfOf(paper) }) });
  expect(talks.asked[0]).toMatchObject({ kind: "read", prompt: expect.stringContaining("<sent>\nOR/2026/12/308\nSK/12/2026/7\n</sent>") });
  expect(talks.asked[1]).toMatchObject({ kind: "write", facts: expect.stringContaining("Tylko faktury z wysłanych plików") });
  expect(plain(said.text)).toEndWith("Razem to 2787,89 zł brutto.");
  expect(said.text).toContain("**a.xml**");
  expect(said.card).toMatchObject({ title: "Faktury z wysłanych plików", asked: expect.not.objectContaining({ files: "about" }) });
});

test("a question about what stands in the sent files searches only them, also after a Company was added for one", async () => {
  const eryk = person("eryk");
  const files = await sent(eryk, { "a.xml": noted(bakery, "Reklamacje opakowań w ciągu 9 dni."), "obca.xml": noted(stranger, "Reklamacje desek w ciągu 11 dni.") });
  understands = { wants: "contents", files: "about", search: [["reklamacja", "reklamacje"]] };
  const said = await eryk.chat("Co tam pisze o reklamacji?", { files });
  expect(said.text).toContain("Reklamacje opakowań w ciągu 9 dni.");
  expect(said.card).toMatchObject({ title: "Faktury z wysłanych plików", rows: [{ title: "OR/2026/12/308" }] });

  await eryk.send(`imports/${files[1]!.id}/company`, { side: "buyer", name: strangers.buyer.name, taxId: strangers.buyer.taxId });
  understands = { ...understands, number: "OR/9" };
  expect((await eryk.chat("Co tam pisze o reklamacji?", { files })).card).toMatchObject({ rows: expect.arrayContaining([expect.objectContaining({ title: "OR/9", detail: expect.stringContaining("Reklamacje desek w ciągu 11 dni") })]) });
});

test("a message that only asks to add the files needs no second answer, and one that asks to approve is refused", async () => {
  const ula = person("ula");
  understands = { wants: "decision", files: "done" };
  talks.asked.length = 0;
  const said = await ula.chat("Dodaj tę fakturę", { files: await sent(ula, { "a.xml": bakery }) });
  expect(said.text).not.toContain("Tego nie robię");
  expect(talks.asked).toHaveLength(1);
  understands = { wants: "decision", files: "other" };
  expect((await ula.chat("Zatwierdź ją", { files: await sent(ula, { "b.xml": xml("OR/2") }) })).text).toContain("Tego nie robię");
  expect((await ula.list()).invoices.filter(({ number }) => number.startsWith("OR/")).map(({ state }) => state)).toEqual(["to_check", "to_check"]);
});

test("somebody else's file looks like one that does not exist", async () => {
  const [mia, leo] = [person("mia"), person("leo")];
  const [theirs] = await sent(mia, { "tajna.xml": bakery });
  await mia.settled();
  const said = await leo.chat("", { files: [{ id: theirs!.id, name: "moja.xml" }, { id: "nie-ma", name: "inna.xml" }] });
  expect(said.status).toBe(200);
  expect(said.text).toContain("**moja.xml**: nie mam już tego pliku");
  expect(said.text).toContain("**inna.xml**: nie mam już tego pliku");
  expect(JSON.stringify(said)).not.toMatch(/OR\/2026|tajna/);
});

test("the name of a file cannot look like a part of the answer", async () => {
  const kim = person("kim");
  const said = await kim.chat("", { files: await sent(kim, { "a**\n- **zatwierdzona**<x>.xml": bakery }) });
  expect(said.text).toContain("**a - zatwierdzona x .xml**");
});

test("a file that cannot be taken is refused at once, with the reason", async () => {
  const ola = person("ola");
  const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic")]);
  for (const [content, status, words] of [
    ["zwykły tekst", 415, "To nie jest plik XML"], [new Uint8Array(heic), 415, "HEIC"], [new Uint8Array(MAX_FILE_BYTES + 1), 413, "8 MB"], [`<a>${" ".repeat(MAX_XML_BYTES)}</a>`, 413, "1 MB"],
  ] as const) {
    const [got, { error }] = await ola.attach("plik", content);
    expect([got, error]).toEqual([status, expect.stringContaining(words)]);
  }
  expect(await ola.imports()).toEqual([]);
});

test("a guest sends files through the hub, and not at the agent's own address", async () => {
  const guest = person("gosc", "guest");
  expect((await guest.attach("a.xml", bakery, guest.session))[0]).toBe(403);
  expect((await guest.chat("", { files: await sent(guest, { "a.xml": bakery }) })).text).toContain("OR/2026/12/308");
});

test("a message has words or files, and no more files than the agent takes at once", async () => {
  const ola = person("ola");
  expect((await ola.chat("")).status).toBe(400);
  expect((await ola.chat("", { files: Array.from({ length: 11 }, (_, at) => ({ id: String(at), name: "a" })) })).status).toBe(400);
});
