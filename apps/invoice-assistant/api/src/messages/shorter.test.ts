import { expect, test } from "bun:test";
import type { CompanyMessage, Finding, OpenMessage } from "../../../shared/types.ts";
import { openInvoices } from "../testing/app.ts";
import { type Asked, type Letter, modelThat } from "../testing/fakeModel.ts";

type Draft = Extract<Asked, { kind: "draft" }>;
type Writes = (asked: Draft) => Letter & { asks?: string };
const OCTOBER = { wants: "message", company: "Kwarcowa Piekarnia", month: "2026-10" };
const NORTHDESK = { ...OCTOBER, company: "Northdesk" };
let understands: object = OCTOBER;
let writes: Writes[] = [];
const model = modelThat({ reads: () => understands, drafts: (asked) => (writes.length > 1 ? writes.shift()! : writes[0]!)(asked) });
const { person } = await openInvoices({ today: "2026-11-20", model: model.call });
type Person = ReturnType<typeof person>;

const letter = (text: string): Writes => () => ({ subject: "Sprawy z października 2026", body: `Dzień dobry,\n\n${text}\n\nPozdrawiamy,\nBiuro rachunkowe` });
const LONG = `przy sprawdzaniu faktur za październik 2026 znaleźliśmy dwie sprawy, w których potrzebujemy Państwa pomocy.

- Opakowania Szary Zając Sp. z o.o., faktura OZ/10/2026/56: kwota VAT na fakturze to 121,60 zł, a z pozostałych wartości wychodzi 211,60 zł. Prosimy o wyjaśnienie tego z wystawcą i przesłanie poprawionej faktury.
- Telekom Świerszcz Sp. z o.o.: nie mamy faktury za październik 2026, a przychodziła co miesiąc. Prosimy o jej przesłanie.`;
const SHORT = `prosimy o dwie rzeczy:

- Opakowania Szary Zając Sp. z o.o., faktura OZ/10/2026/56: poprawiona faktura, VAT powinien wynosić 211,60 zł.
- Telekom Świerszcz Sp. z o.o.: faktura za październik 2026.`;
const HARDLY = LONG.replace(", w których potrzebujemy Państwa pomocy", "");
const OWN = "Wracamy do wtorkowej rozmowy o 15 paletach.";
const DENIED = "denied";

const drafts = () => model.asked.filter((one): one is Draft => one.kind === "draft");
const open = (who: Person, key: string) => who.ask<OpenMessage>(`messages/${key}`);
async function first(who: Person, asked: object = OCTOBER, text = LONG, words = "Napisz do Kwarcowej Piekarni wiadomość o uwagach z października") {
  understands = asked;
  writes = [letter(text)];
  const said = await who.chat(words);
  expect(said.steps.filter(({ tone }) => tone)).toEqual([]);
  return { message: said.message!, key: said.artifact!.key };
}
async function edit(who: Person, key: string, change: (body: string) => string) {
  const { content: { subject, body }, revision } = await open(who, key);
  const [status, after] = await who.send<OpenMessage>(`messages/${key}/edit`, { subject, body: change(body), revision });
  expect(status).toBe(201);
  return after.content as CompanyMessage;
}
async function shorten(who: Person, { message, key }: { message: CompanyMessage; key?: string }, ...then: Writes[]) {
  const before = drafts().length;
  writes = then;
  const said = await who.chat("Skróć ją", { last: message, ...(key && { artifact: key }) });
  expect(said.errors).toEqual([]);
  return { ...said, asked: drafts().slice(before), reasons: said.steps.flatMap(({ reason }) => reason ?? []) };
}

test("a letter that is hardly shorter goes back once with the target, and then the short one is used", async () => {
  const ala = person("ala");
  const long = await first(ala);
  const said = await shorten(ala, long, letter(HARDLY), letter(SHORT));
  expect(said.asked).toHaveLength(2);
  expect(said.asked[0]!.prompt).toMatch(/<length>\nThe earlier letter has \d+ words\. A shorter one has at most \d+\.\n<\/length>/);
  expect(said.asked[1]!.prompt).toMatch(/<refused>\nIt has \d+ words, and at most \d+ are allowed\.\n<\/refused>/);
  expect(said.message!.body).toContain("prosimy o dwie rzeczy");
  expect([said.reasons, said.artifact!.key]).toEqual([[], long.key]);
  expect(said.text).not.toMatch(/Nie udało się|tylko z/);
  const ola = person("ola");
  expect((await shorten(ola, await first(ola), letter(SHORT))).asked).toHaveLength(1);
});

test("a letter that gets only a little shorter is used, and the person reads by how much", async () => {
  const iga = person("iga");
  const said = await shorten(iga, await first(iga), letter(HARDLY));
  expect(said.asked).toHaveLength(2);
  expect(said.message!.body).toContain(HARDLY);
  expect(said.text).toContain("Udało się ją skrócić tylko z 65 do 60 słów");
});

test("a letter that cannot be shortened stays as it was, and the person reads that", async () => {
  const ida = person("ida");
  const long = await first(ida);
  for (const [text, reason] of [
    [LONG, "not shorter"],
    [SHORT.split("\n").slice(0, -1).join("\n"), "matter left out: Telekom Świerszcz Sp. z o.o."],
    [SHORT.replace(", VAT powinien wynosić 211,60 zł", ""), "amount left out: 211.60"],
  ] as const) {
    const said = await shorten(ida, long, letter(text));
    expect([said.asked.length, said.reasons, said.message!.body, said.artifact!.key]).toEqual([2, [reason], long.message.body, long.key]);
    expect(said.text).toContain("Nie udało się jej skrócić, więc zostaje bez zmian.");
  }
});

test("only a request for a shorter letter has a target and another try", async () => {
  const ewa = person("ewa");
  const long = await first(ewa);
  const changed = await shorten(ewa, long, () => ({ ...letter(LONG.replace("Prosimy o jej przesłanie", "Uprzejmie prosimy o jej przesłanie"))({} as Draft), asks: "changed" }));
  expect([changed.asked.length, changed.reasons]).toEqual([1, []]);
  expect(changed.message!.body).toContain("Uprzejmie prosimy");
});

test("one invoice may be named in a letter about an Invoice that came twice", async () => {
  const ula = person("ula");
  const text = "prosimy o krótką odpowiedź:\n\n- Regały Łasica Sp. z o.o., faktura FV/2026/10/1187: czy to jedna faktura, wysłana 2 razy?\n- Biurowiec Pod Klonem Sp. z o.o., faktura BK/10/2026/118 na 10 086,00 zł: czy została zapłacona?";
  expect((await first(ula, NORTHDESK, text)).message.body).toContain("czy to jedna faktura");
});

test("a shorter letter starts from the draft that the person edited, keeps their sentences with their numbers, and leaves that draft as it is", async () => {
  const kim = person("kim");
  const { message, key } = await first(kim);
  const edited = await edit(kim, key, (body) => body.replace("przy sprawdzaniu", `${OWN} przy sprawdzaniu`).replace("Prosimy o jej przesłanie.", "Prosimy o nią najpóźniej do piątku."));
  const kept = SHORT.replace("prosimy", `${OWN} Prosimy`).replace("faktura za październik 2026.", "faktura za październik 2026. Prosimy o nią najpóźniej do piątku.");
  // The hub sends the card as it was in the chat, before the edit.
  const said = await shorten(kim, { message, key }, letter(kept));
  expect(said.asked[0]!.earlier).toContain(OWN);
  expect(said.asked[0]!.prompt).toMatch(new RegExp(`<own ([\\w-]{36})>\\n- ${OWN}\\n- Prosimy o nią najpóźniej do piątku\\.\\n</own \\1>`));
  expect([said.reasons, said.message!.body.includes(OWN), said.message!.edited]).toEqual([[], true, false]);
  expect(said.artifact!.key).not.toBe(key);
  expect((await open(kim, key)).content).toEqual(edited);
  expect(said.text).toContain("Twoje zdania zostały w nim bez zmian. Liczb w nich nie porównałem z fakturami.");
  expect(said.text).toContain("Twojej poprawionej wiadomości nie zmieniłem");

  const again = await shorten(kim, { message: said.message!, key: said.artifact!.key }, letter(SHORT));
  expect(again.reasons).toEqual([`own words left out: ${OWN}`]);
  expect(again.message!.body).toBe(said.message!.body);
});

test("the app's own screen names the draft in its card, and an edit is seen from there too", async () => {
  const pola = person("pola");
  const { message, key } = await first(pola);
  await edit(pola, key, (body) => body.replace("przy sprawdzaniu", `${OWN} przy sprawdzaniu`));
  expect((await shorten(pola, { message }, letter(`${OWN} ${SHORT}`))).asked[0]!.earlier).toContain(OWN);
});

test("a number of the person excuses nobody else: anywhere but in their sentence it is still strange", async () => {
  const zoe = person("zoe");
  const { message, key } = await first(zoe);
  const edited = await edit(zoe, key, (body) => body.replace("przy sprawdzaniu", `${OWN} przy sprawdzaniu`));
  const said = await shorten(zoe, { message, key }, letter(`${OWN} ${SHORT.replace("dwie rzeczy", "15 rzeczy")}`));
  expect(said.reasons).toEqual(["strange words: 15"]);
  expect([said.message, said.artifact!.key]).toEqual([edited, key]);
  const list = await zoe.ask<{ messages: unknown[] }>("messages");
  expect(list.messages).toHaveLength(1);
});

test("the greeting and the signature of the person stay", async () => {
  const tom = person("tom");
  const { message, key } = await first(tom);
  await edit(tom, key, (body) => body.replace("Dzień dobry,", "Pani Haniu,").replace("Biuro rachunkowe", "Marta z biura"));
  const { message: after, reasons } = await shorten(tom, { message, key }, letter(SHORT));
  expect(reasons).toEqual([]);
  expect(after!.body).toBe(`Pani Haniu,\n\n${SHORT}\n\nPozdrawiamy,\nMarta z biura`);
});

test("a sentence of the person about a matter that was closed since then does not come back", async () => {
  const leo = person("leo");
  const { message, key } = await first(leo);
  await edit(leo, key, (body) => body.replace("- Telekom Świerszcz Sp. z o.o.: nie mamy", `${OWN}\n- Telekom Świerszcz Sp. z o.o.: naprawdę nie mamy`));
  const { findings } = await leo.ask<{ findings: Finding[] }>("findings");
  await leo.send(`findings/${findings.find(({ kind }) => kind === "missing")!.id}/close`, { reason: "umowa zakończona" });
  const said = await shorten(leo, { message, key }, letter(`${OWN}\n\n- Opakowania Szary Zając Sp. z o.o., faktura OZ/10/2026/56: VAT powinien wynosić 211,60 zł. Prosimy o poprawioną fakturę.`));
  expect(said.reasons).toEqual([]);
  expect(said.message!.body).not.toContain("Telekom");
  expect(said.text).toContain("Pominąłem Twoje zdanie o sprawie, która już nie czeka.");
});

test("only a draft of the same Office and Company is read by its key", async () => {
  const [max, spy] = [person("max"), person("spy")];
  const { message, key } = await first(max);
  await edit(max, key, (body) => body.replace("przy sprawdzaniu", "Tajne słowa. przy sprawdzaniu"));
  await spy.office();
  const stolen = await shorten(spy, { message, key }, letter(SHORT));
  expect(JSON.stringify([stolen.asked, stolen.text, stolen.message])).not.toContain("Tajne");
  understands = NORTHDESK;
  const other = await shorten(max, { message, key }, letter(SHORT));
  expect(JSON.stringify(other.asked)).not.toContain("Tajne");
  for (const strange of ["x", "../messages", `${key}/2026-10`]) {
    understands = OCTOBER;
    expect((await shorten(max, { message, key: strange }, letter(SHORT))).asked[0]!.earlier).not.toContain("Tajne");
  }
});

const ENGLISH = "Hello,\n\npiszemy w sprawie jednej faktury od drukarni.\n\nDrukarnia Zielony Dzięcioł, invoice ZD/118/10/2026: the seller's tax number 0081452777 looks wrong. Please check it with the issuer and send us a corrected invoice.\n\nKind regards,\nYour accounting office";
test("a letter with one sentence in another language is not used, and only the Polish instructions speak of a small letter", async () => {
  const una = person("una");
  understands = { ...OCTOBER, company: "Studio Trzmiel" };
  const ask = async (body: string, text = "Please draft a note to Studio Trzmiel about the wrong tax number") => {
    writes = [() => ({ subject: body.startsWith("Hello") ? "A tax number to correct" : "NIP do poprawy", body })];
    return una.chat(text);
  };
  const said = await ask(ENGLISH);
  expect(said.steps.flatMap(({ reason }) => reason ?? [])).toEqual(["another language: piszemy w sprawie jednej faktury od drukarni."]);
  expect(said.message!.body).not.toContain("piszemy");
  expect(drafts().at(-1)!.system).not.toMatch(/small letter|Polish/);
  const good = ENGLISH.replace("piszemy w sprawie jednej faktury od drukarni.", "We are writing about one invoice from your printer.");
  expect((await ask(good)).message!.body).toBe(good);
  const polish = "Dzień dobry,\n\nplease check the invoice with the issuer.\n\nNa fakturze ZD/118/10/2026 od Drukarnia Zielony Dzięcioł NIP sprzedawcy 0081452777 wygląda na błędny.\n\nPozdrawiamy,\nBiuro rachunkowe";
  expect((await ask(polish, "Napisz do studia o błędnym numerze")).steps.flatMap(({ reason }) => reason ?? [])).toEqual(["another language: please check the invoice with the issuer."]);
  expect(drafts().at(-1)!.system).toContain("small letter");
});
