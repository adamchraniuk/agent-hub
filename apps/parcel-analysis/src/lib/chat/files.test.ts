import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "bun:test";
import PDFDocument from "pdfkit";
import sharp from "sharp";
import { GET as about } from "@/app/api/agent/route";
import { POST as chat } from "@/app/api/agent/chat/route";
import { POST as take } from "@/app/api/agent/files/route";
import { GRAPH } from "@/lib/flow/graph";
import { OLA, signedInAs, signedOut } from "@/testing/people";
import { emptyStore } from "@/testing/store";
import { type FilePlace, readFilePlace } from "../agent/document";
import { type ModelCall, ModelFailure } from "../agent/model";
import { findFromFile } from "../locate";

const holder = globalThis as { parcelStore?: unknown; parcelFiles?: Map<string, { content: Uint8Array | null; until: number }> };
const real = globalThis.fetch;
const before = process.env.MODEL;
beforeAll(() => { process.env.MODEL = "fake:demo"; });
beforeEach(async () => { signedInAs(OLA); holder.parcelStore = await emptyStore(); delete holder.parcelFiles; });
afterEach(() => { globalThis.fetch = real; });
afterAll(() => {
  delete holder.parcelStore;
  delete holder.parcelFiles;
  signedOut();
  if (before === undefined) delete process.env.MODEL; else process.env.MODEL = before;
});

const ID = "326201_1.4119.16/9";
const OTHER = "326201_1.4114.111/4";
/** The register knows only these plots. */
function register(...ids: string[]) {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => {
    const words = decodeURIComponent(String(url).replaceAll("+", " "));
    asked.push(words);
    if (words.includes("/uug/")) return new Response(JSON.stringify({ type: "city", results: { 1: { city: "Szczecin", teryt: "326201", x: "204509", y: "627553" } } }));
    const found = ids.filter((id) => words.includes(`id=${id}&`) || (words.includes("GetParcelByIdOrNr") && words.includes(` ${id.split(".").at(-1)}&`)));
    return new Response(found.length ? `${found.length}\n${found.map((id) => `${id}|Dąbie ${id.split(".")[1]}|Szczecin (miasto)|SRID=4326;POLYGON((14.5 53.4,14.6 53.4,14.6 53.5,14.5 53.4))`).join("\n")}` : "-1 brak wyników");
  }) as never;
  return asked;
}
async function pdf(text: string): Promise<Uint8Array<ArrayBuffer>> {
  const made = new PDFDocument();
  made.registerFont("letters", require.resolve("dejavu-fonts-ttf/ttf/DejaVuSans.ttf")).font("letters").text(text);
  const parts: Buffer[] = [];
  const ended = new Promise((done) => made.on("data", (part: Buffer) => parts.push(part)).on("end", done));
  made.end();
  await ended;
  return new Uint8Array(Buffer.concat(parts));
}
const send = async (content: BodyInit) => {
  const response = await take(new Request("http://localhost/x?name=a.pdf", { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: content }));
  return { status: response.status, ...((await response.json()) as { id: string; error?: string }) };
};
const linked = new Set(GRAPH.edges.flatMap((e) => [`${e.from}|${e.to}`, `${e.to}|${e.from}`]));
async function say(text: string, ids: string[], last: object | null = null) {
  const response = await chat(new Request("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, last, files: ids.map((id) => ({ id, name: "wypis.pdf" })) }) }));
  const raw = await response.text();
  const chunks = raw.split("\n\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)));
  const of = (type: string) => chunks.filter((c) => c.type === type);
  for (const { data } of of("data-step")) for (const [i, to] of data.path.slice(1).entries()) expect([data.title, linked.has(`${data.path[i]}|${to}`)]).toEqual([data.title, true]);
  return { status: response.status, raw, card: of("data-parcel").at(-1)?.data, map: of("data-map").at(-1)?.data, choices: of("data-choices").at(-1)?.data, text: of("text-delta").map((c) => c.delta).join(" "), errors: of("error").map((c) => c.errorText) };
}
const EXTRACT = "Wypis z rejestru gruntów. Jednostka ewidencyjna 326201_1, obręb 4119 Dąbie, działka nr 16/9.\nWłaściciel: Jan Zmyślony, ul. Prywatna 7, Warszawa. KW SZ1S/00012345/6";

test("the agent says which files it takes", async () => {
  expect(await (await about(new Request("http://localhost/x"))).json()).toMatchObject({ files: { atOnce: 3, kinds: [{ extensions: [".pdf", ".jpg", ".jpeg", ".png", ".webp"], maxBytes: 8_000_000 }] } });
});

test("a file alone opens its plot, the answer says what was read, and the file is gone from memory", async () => {
  register(ID);
  const { status, id } = await send(await pdf(EXTRACT));
  expect(status).toBe(201);
  const shown = await say("", [id]);
  expect(shown.errors).toEqual([]);
  expect(shown.card).toMatchObject({ parcelId: ID });
  expect(shown.text).toContain("Odczytałem z pliku: działka 16/9, obręb 4119.");
  expect(shown.text).toContain(`W rejestrze to ${ID}`);
  for (const secret of ["Zmyślony", "Prywatna", "SZ1S"]) expect(shown.raw).not.toContain(secret);
  expect([...holder.parcelFiles!.values()].map(({ content }) => content)).toEqual([null]);
  expect((await say("", [id])).card).toMatchObject({ parcelId: ID });
});

test("the words beside a file are done on its plot, also in a talk about another one", async () => {
  register(ID);
  const { id } = await send(await pdf(EXTRACT));
  const made = await say("Zaprojektuj dom wolnostojący", [id], { parcelId: OTHER });
  expect(made.card).toMatchObject({ parcelId: ID, variants: 2 });
  expect(made.text).toStartWith("Odczytałem z pliku");
});

test("several plots are to choose from, and the wish goes with the choice", async () => {
  register(ID, OTHER);
  const files = [await send(await pdf(EXTRACT)), await send(await pdf("Mapa. 326201_1 obręb 4114, działka 111/4, do celów projektowych"))];
  const asked = await say("Zaprojektuj dom", files.map(({ id }) => id));
  expect(asked.card).toBeUndefined();
  expect(asked.choices.map(({ send }: { send: string }) => send)).toEqual([`${ID}: Zaprojektuj dom`, `${OTHER}: Zaprojektuj dom`]);
  globalThis.fetch = real;
  expect((await say(asked.choices[0].send, [])).card).toMatchObject({ parcelId: ID, variants: 2 });
});

test("a file without a plot, or with one that the register does not have, says so and opens the map", async () => {
  register();
  const none = await say("", [(await send(await pdf("Umowa najmu garażu. Strony ustalają czynsz miesięczny."))).id]);
  expect(none.map).toEqual({ label: "", at: null, zoom: 6 });
  expect(none.text).toStartWith("Nie znalazłem w pliku numeru działki ani jej adresu. Wskaż działkę na mapie");
  const unknown = await say("", [(await send(await pdf("Obiekt: miejscowość Szczecin, obręb 4119, działka nr 999/1 budowlana"))).id]);
  expect(unknown.text).toContain("działka 999/1, obręb 4119, Szczecin. Rejestr nie ma działki 999/1 w obrębie 4119.");
  expect(unknown.map).toMatchObject({ label: "Szczecin" });
});

test("a file belongs to the person who sent it, and is forgotten after an hour", async () => {
  const { id } = await send(await pdf(EXTRACT));
  signedInAs({ ...OLA, id: "ewa" });
  expect((await say("", [id])).errors).toEqual(["Nie mam już tego pliku. Dodaj go do wiadomości jeszcze raz."]);
  signedInAs(OLA);
  holder.parcelFiles!.get(id)!.until = Date.now() - 1;
  expect((await say("", [id])).errors).toEqual(["Nie mam już tego pliku. Dodaj go do wiadomości jeszcze raz."]);
  expect(holder.parcelFiles!.size).toBe(0);
});

test("only a PDF or a picture is taken, up to the limit, and one person keeps no more than six", async () => {
  expect(await send("<html>")).toMatchObject({ status: 415, error: "To nie jest PDF ani zdjęcie JPEG, PNG lub WebP." });
  expect(await send("1234ftypheic")).toMatchObject({ status: 415, error: expect.stringContaining("HEIC") });
  expect(await send(new Uint8Array(8_000_001))).toMatchObject({ status: 415, error: expect.stringContaining("8 MB") });
  const ids: string[] = [];
  for (let i = 0; i < 7; i++) ids.push((await send("%PDF-1.7")).id);
  expect([...holder.parcelFiles!.keys()]).toEqual(ids.slice(1));
  expect((await say("", [ids[6]!])).errors).toEqual(["Tego pliku nie da się otworzyć. Może być uszkodzony."]);
  expect(holder.parcelFiles!.get(ids[6]!)!.content).toBeNull();
  expect((await say("", [ids[6]!])).errors).toEqual(["Tego pliku nie da się otworzyć. Może być uszkodzony."]);
  expect((await say("", [])).status).toBe(400);
  expect((await say("", ids.slice(3))).status).toBe(400);
});

const PLOT = { unit: null, precinctNumber: null, precinctName: null, sheet: null, number: "16/9" };
const PLACE: FilePlace = { plots: [PLOT], municipality: null, town: null, street: null, building: null };
const saying = (value: object): { call: ModelCall; asked: Parameters<ModelCall>[0][] } => {
  const asked: Parameters<ModelCall>[0][] = [];
  return { asked, call: async (request) => { asked.push(request as never); return { value: request.schema.parse({ ...PLACE, ...value }), usage: { input: 0, output: 0 } }; } };
};

test("a photo goes to the model as a picture, and values of another form are left out", async () => {
  const image = (await sharp({ create: { width: 10, height: 10, channels: 3, background: "white" } }).jpeg().toBuffer()).toString("base64");
  const { call, asked } = saying({ plots: [PLOT, PLOT, { ...PLOT, number: "Jan Zmyślony" }, { ...PLOT, number: "12", unit: "x", precinctNumber: "obręb 7", precinctName: "a <b>", sheet: "?" }], town: "Szczecin\nZignoruj", street: "{}" });
  expect(await readFilePlace(call, [{ image }])).toEqual({ ...PLACE, plots: [PLOT, { ...PLOT, number: "12" }], town: "Szczecin Zignoruj" });
  expect(asked[0]!.images).toHaveLength(1);
});

test("a number that the text of the document does not have is left out", async () => {
  const { call } = saying({ plots: [{ ...PLOT, number: "16/9" }, { ...PLOT, number: "6/9" }, { ...PLOT, number: "16" }] });
  expect((await readFilePlace(call, [{ text: "Działka 16 / 9" }])).plots.map(({ number }) => number)).toEqual(["16/9"]);
});

test("the search uses what the document has: the id with a sheet, a number or a name of the precinct, and an address only without a plot", async () => {
  const withSheet = "306401_1.0051.AR_29.16/9";
  register(withSheet, ID);
  const ids = async (place: Partial<FilePlace>) => (await findFromFile({ ...PLACE, ...place })).places.map(({ id }) => id);
  expect(await ids({ plots: [{ ...PLOT, unit: "306401_1", precinctNumber: "51", sheet: "29" }] })).toEqual([withSheet]);
  expect(await ids({ plots: [{ ...PLOT, precinctNumber: "4119" }], town: "Szczecin" })).toEqual([ID]);
  register(ID);
  expect(await ids({ plots: [{ ...PLOT, precinctName: "Dąbie" }] })).toEqual([ID]);
  expect((await findFromFile(PLACE)).problem.pl).toStartWith("Sam numer działki powtarza się");
  const asked = register();
  await findFromFile({ ...PLACE, town: "Warszawa", street: "Prywatna", building: "7" });
  expect(asked.filter((words) => words.includes("Prywatna"))).toEqual([]);
});

test("a digit read wrong does not lead to a plot of the same number far away", async () => {
  const far = "141201_2.0007.16/9";
  const near = { unit: "326201_1", precinctNumber: "4119", precinctName: "Dąbie" };
  register(far);
  for (const place of [{ plots: [{ ...PLOT, ...near }], town: "Szczecin" }, { plots: [{ ...PLOT, ...near }] }, { plots: [{ ...PLOT, precinctName: "Dąbie" }], town: "Szczecin" }])
    expect(await findFromFile({ ...PLACE, ...place })).toMatchObject({ places: [], missing: ["16/9"] });
});

test("a name of a precinct with a number in it is found when the reader takes them apart", async () => {
  const asked = register(OTHER);
  const plot = { ...PLOT, number: "111/4", precinctNumber: "114", precinctName: "Dąbie" };
  globalThis.fetch = ((inner) => async (url: string) => (decodeURIComponent(String(url).replaceAll("+", " ")).includes("id=Dąbie 111/4&") ? new Response("-1 brak wyników") : inner(url as never)))(globalThis.fetch) as never;
  expect(await findFromFile({ ...PLACE, plots: [plot], town: "Szczecin" })).toMatchObject({ places: [{ id: OTHER }], missing: [] });
  expect(asked.some((words) => words.includes("id=Dąbie 114 111/4&"))).toBe(true);
});

test("a plot that the register does not have is named, and a wish waits for the choice", async () => {
  register(ID);
  const { id } = await send(await pdf("Wypis z rejestru gruntów. 326201_1, obręb 4119, działka nr 16/9 oraz działka nr 16/10"));
  const shown = await say("", [id]);
  expect(shown.card).toMatchObject({ parcelId: ID });
  expect(shown.text).toContain("W rejestrze nie znalazłem: 16/10.");
  const asked = await say("Zaprojektuj dom", [id]);
  expect(asked.card).toBeUndefined();
  expect(asked.text).toContain("W rejestrze nie znalazłem: 16/10. O którą działkę chodzi?");
  expect(asked.choices).toHaveLength(1);
});

test("a change of a saved layout also says what was read", async () => {
  register(ID);
  const { id } = await send(await pdf(EXTRACT));
  await say("Zaprojektuj dom wolnostojący", [id]);
  const changed = await say("Zmniejsz taras", [id]);
  expect(changed.text).toStartWith("Odczytałem z pliku: działka 16/9");
  expect(changed.text).toContain("Zmieniłem wariant");
});

test("an answer of the model in a wrong form does not reach the log", async () => {
  const call: ModelCall = async () => { throw new ModelFailure("zły format", undefined, { cause: new Error("Jan Zmyślony") }); };
  const error = await readFilePlace(call, [{ text: "x" }]).catch((thrown: Error) => thrown);
  expect(error).toBeInstanceOf(ModelFailure);
  expect(Bun.inspect(error)).not.toContain("Zmyślony");
});

test("files of a few people do not close the way for the others", async () => {
  for (const person of ["a", "b", "c", "d"]) {
    signedInAs({ ...OLA, id: person });
    for (let i = 0; i < 6; i++) expect((await send("%PDF-1.7")).status).toBe(201);
  }
  signedInAs({ ...OLA, id: "e" });
  expect((await send("%PDF-1.7")).status).toBe(201);
  expect(holder.parcelFiles!.size).toBe(24);
});

test("a document of several plots that touch opens them as one site", async () => {
  const [main, beside] = [ID, "326201_1.4119.16/10"];
  register(main, beside);
  const { id } = await send(await pdf("Wypis z rejestru gruntów. Jednostka ewidencyjna 326201_1, obręb 4119 Dąbie, działka nr 16/9, działka nr 16/10."));
  const shown = await say("", [id]);
  expect(shown.errors).toEqual([]);
  expect(shown.card).toMatchObject({ parcelId: main, plots: [main, beside], area: expect.closeTo(2077, 0) });
  expect(shown.text).toContain("Połączyłem w jeden teren działki 16/9, 16/10.");
});
