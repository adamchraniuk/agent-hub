/**
 * Records answers of running agents for the tests. Start `pc-builder` and `parcel-analysis` with MODEL=fake:demo and an
 * empty DATABASE_URL, `writing-assistant` with any model and `invoice-assistant/api/src/testing/server.ts`, set their addresses
 * as in .env.example and RECORD_COOKIE to the cookie of a session, then run this file.
 */
import { config } from "../src/lib/config";

type Chunk = { type: string; data?: unknown };
const signedIn = { cookie: process.env.RECORD_COOKIE ?? "" };
const json = async (url: string) => (await fetch(url, { headers: signedIn })).json();
async function ask(base: string, text: string, last: unknown = null, selected?: unknown, files?: object[]): Promise<Chunk[]> {
  const response = await fetch(`${base}/api/agent/chat`, { method: "POST", headers: { ...signedIn, "Content-Type": "application/json" }, body: JSON.stringify({ text, last, selected, files }) });
  if (!response.ok) throw new Error(`${base}: ${response.status} ${await response.text()}`);
  return (await response.text()).split("\n\n").filter((line) => line.startsWith("data: {")).map((line) => JSON.parse(line.slice(6)));
}
const card = (chunks: Chunk[], type: string) => chunks.findLast((c) => c.type === type)!.data;
const save = (name: string, data: object) => Bun.write(new URL(`../src/testing/recorded/${name}.json`, import.meta.url), `${JSON.stringify(data)}\n`);

const pc = config.pcBuilder();
const builds = await ask(pc, "Komputer do gier w 1440p do 9000 zł");
const last = card(builds, "data-pcBuilds");
const budgets = await Promise.all((last as { cards: { name: string }[] }).cards.map(async ({ name }) => (await fetch(`${pc}/api/agent/budgets`, { method: "POST", headers: { ...signedIn, "Content-Type": "application/json" }, body: JSON.stringify({ last, name }) })).json()));
await save("pc", {
  about: await json(`${pc}/api/agent`), quality: (await json(`${pc}/api/state`)).quality,
  builds, budgets, noBudget: await ask(pc, "Komputer do gier"), shortage: await ask(pc, "Komputer do gier za 1500 zł"), change: await ask(pc, "Zrób to ciszej", last), question: await ask(pc, "Dlaczego ta karta?", last),
});

const parcel = config.parcel();
const id = "326201_1.4119.16/9";
const which = await ask(parcel, "Pokaż moją działkę");
const show = await ask(parcel, `Pokaż działkę ${id}`);
const plot = card(show, "data-parcel");
const zoning = await ask(parcel, "Chcę dom wolnostojący z tarasem", plot);
const unconfirmed = await ask(parcel, "Ułóż warianty", plot);
const { project } = await json(`${parcel}/api/parcel?id=${id}`);
await fetch(`${parcel}/api/project`, { method: "PUT", headers: { ...signedIn, "Content-Type": "application/json" }, body: JSON.stringify({ id, patch: { zoning: { ...project.zoning, values: { ...project.zoning.values, parkingPerDwelling: 1 }, confirmed: true } } }) });
await save("parcel", { about: await json(`${parcel}/api/agent`), which, show, zoning, unconfirmed, layouts: await ask(parcel, "Ułóż warianty", plot), replace: await ask(parcel, "Zaprojektuj ogród", plot), change: await ask(parcel, "Dodaj drzewo przy tarasie", plot, 1) });

const writing = config.writing();
await save("writing", { about: await json(`${writing}/api/agent`), translate: await ask(writing, "Przetłumacz na angielski: Spotkanie 5 stycznia o 10:00 w sali 12."), correct: await ask(writing, "Popraw: Wczoraj poszłem do sklepu po 2 chleby i masło") });

const invoices = config.invoices();
const findings = await ask(invoices, "Czego brakuje w Kwarcowej Piekarni w zeszłym miesiącu?");
const sample = await Bun.file(new URL("../../invoice-assistant/samples/cost-bakery.xml", import.meta.url)).text();
const files = await Promise.all(Object.entries({ "faktura.xml": sample, "zepsuta.xml": "<Faktura>", "obca.xml": sample.replace("OR/2026/12/308", "OR/9").replace("Kwarcowa Piekarnia", "Pracownia Cicha Sowa").replace("0048757499", "0051203316") }).map(async ([name, body]) => {
  const { id } = (await (await fetch(`${invoices}/api/agent/files?name=${name}`, { method: "POST", headers: { ...signedIn, "Content-Type": "application/octet-stream" }, body })).json()) as { id: string };
  return { id, name };
}));
await save("invoices", { about: await json(`${invoices}/api/agent`), findings, sums: await ask(invoices, "Jakie koszty według kategorii?", card(findings, "data-invoices")), report: await ask(invoices, "Przygotuj raport Kwarcowej Piekarni za zeszły miesiąc"), message: await ask(invoices, "Napisz do Kwarcowej Piekarni wiadomość o uwagach z zeszłego miesiąca"), files: await ask(invoices, "", null, undefined, files) });
