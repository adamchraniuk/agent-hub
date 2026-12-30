import { createHash } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { createAuth } from "auth-client";
import { startTestAuth, type TestAuth } from "auth-client/testing";
import { type Database, openDatabase } from "database";
import { testDatabase } from "database/testing";
import { GET } from "@/app/api/state/route";
import { latinNames } from "../agent/latin";
import type { ModelCall } from "../agent/model";
import { type Species, speciesOf } from "../garden/catalogue";
import { lookOf } from "../garden/growth";
import { pictureText } from "../garden/picture";
import type { LayoutElement } from "../types";
import { correctStarterSpecies } from "./starterSpecies";
import { fileTitle } from "../sources/pictures";
import { MIGRATIONS, openParcelDatabase, type ProjectStore, projectStore, withCatalogue } from "./store";

const holder = globalThis as Record<string, unknown>;
const people: Record<string, Record<string, string>> = { nobody: {} };
const opened: Database[] = [];
let login: TestAuth;
let url: string;
/** Another program that works in the same database. */
let other: Database;
const open = (db: Database) => { opened.push(db); return db; };

beforeAll(async () => {
  login = await startTestAuth({ serviceKey: "key" });
  holder.parcelAuth = createAuth({ url: login.url, serviceKey: () => "key" });
  url = await testDatabase();
  holder.parcelStore = projectStore(open(openParcelDatabase(url)));
  other = open(openParcelDatabase(url));
  people.guest = login.signIn({ role: "guest", id: "g" });
  people.ola = login.signIn({ role: "user", id: "ola" });
});
afterAll(async () => {
  delete holder.parcelAuth;
  delete holder.parcelStore;
  await Promise.all(opened.map((db) => db.close()));
  await login.stop();
});

const state = (who: string) => GET(new Request("http://127.0.0.1:3020/api/state", { headers: { ...people[who], host: "127.0.0.1:3020" } }));
const speciesFor = async (who: string) => ((await (await state(who)).json()) as { species: Species[] }).species;
const find = (all: Species[], id: string) => all.find((s) => s.id === id)!;

test("a new database gives a guest and a user the 45 starter species, and nobody without a session", async () => {
  const seen = await speciesFor("guest");
  expect(seen).toHaveLength(45);
  expect(new Set(seen.map((s) => s.latin)).size).toBe(45);
  expect(find(seen, "panicle-hydrangea")).toMatchObject({
    id: "panicle-hydrangea", name: { pl: "Hortensja bukietowa", en: "Panicle hydrangea" }, latin: "Hydrangea paniculata", form: "shrub", spread: 1.4, height: 1.8, light: ["sun", "half"],
    evergreen: false, bloom: [7, 9, "#eef0d8"], leaf: "#6f9a50", autumn: "#c8a24c", words: [["hortensj", "bukietow"], ["panicle", "hydrangea"]], hidden: false,
  });
  expect(await speciesFor("ola")).toEqual(seen);
  expect((await state("nobody")).status).toBe(401);
});

test("every starter species has care data with sources, in both languages and without doses, and a description", async () => {
  const seen = await (holder.parcelStore as ProjectStore).species.all();
  const wrong = seen.flatMap(({ id, care, description }) => {
    if (!care || !description) return [`${id}: nothing`];
    const texts = [care.feeding, care.pruning, ...(care.poisonous.note ? [care.poisonous.note] : [])];
    const answers = [care.poisonous.people, care.poisonous.pets];
    return [
      care.sources?.length && care.sources.every(({ title, url }) => title.trim() && URL.parse(url)?.protocol === "https:") ? "" : "sources",
      texts.every((text) => text?.pl.trim() && text.en.trim() && text.pl !== text.en) ? "" : "a language is missing",
      texts.some((text) => /\d/.test(`${text?.pl} ${text?.en}`)) ? "a number, which may be a dose" : "",
      /[ąćęłńóśźż]/i.test(description) ? "the description is not English" : "",
      answers.every((answer) => ["yes", "no", "disputed", "unknown"].includes(answer)) ? "" : "poisonous",
      answers.some((answer) => answer === "yes" || answer === "disputed") && !care.poisonous.note ? "a warning without a note" : "",
    ].filter(Boolean).map((fault) => `${id}: ${fault}`);
  });
  expect(wrong).toEqual([]);
});

test("dangerous plants warn, and what sources dispute or do not say is not called safe", async () => {
  const seen = await speciesFor("guest");
  const poisonous = (id: string) => { const { people, pets } = find(seen, id).care!.poisonous; return [people, pets]; };
  for (const id of ["yew", "cherry-laurel", "rhododendron", "periwinkle"]) expect([id, ...poisonous(id)]).toEqual([id, "yes", "yes"]);
  expect(poisonous("daylily")).toEqual(["no", "yes"]);
  expect(find(seen, "daylily").care!.poisonous.note!.en).toMatch(/cats/);
  expect(poisonous("fern")[0]).toBe("yes");
  for (const id of ["peony", "sedum", "aster"]) expect([id, poisonous(id)[0]]).toEqual([id, "disputed"]);
  for (const id of ["birch", "heather", "amelanchier"]) expect([id, poisonous(id)[0]]).toEqual([id, "unknown"]);
  expect(poisonous("catmint")[1]).toBe("unknown");
  expect(poisonous("miscanthus")).toEqual(["unknown", "unknown"]);
});

test("a database that already has projects gets the species and keeps the projects", async () => {
  const old = await testDatabase();
  const before = open(openDatabase({ schema: "parcel", migrations: MIGRATIONS.slice(0, 1), url: old }));
  await before.run("INSERT INTO projects VALUES ('ola', 'p', '{\"skillReason\":\"stary\"}', now())");
  const now = projectStore(open(openParcelDatabase(old)));
  expect(await now.species.all()).toHaveLength(45);
  expect((await now.get("ola", "p"))?.skillReason).toBe("stary");
});

test("a change made by another program is in the next answer, without the name of who made it", async () => {
  await other.run("UPDATE species SET spread = 0.95, hidden = true, changed_by = 'admin-7', changed_at = now() WHERE id = 'rose'");
  const answer = await (await state("guest")).text();
  expect(find((JSON.parse(answer) as { species: Species[] }).species, "rose")).toMatchObject({ spread: 0.95, hidden: true });
  expect(answer).not.toContain("admin-7");
  await withCatalogue(async () => expect(speciesOf("Róża okrywowa")?.id).toBe("rose"));
});

const bed: LayoutElement = { id: "b", kind: "bed", label: "B", x: 0, y: 0, width: 3, depth: 3, rotation: 0, plants: [{ name: "Szałwia omszona", count: 3, spread: 0.4, height: 0.5 }] };
const july = { month: 7, hour: 12, years: 5 };

test("requests that run at the same time each keep the list they started with", async () => {
  const change = Promise.withResolvers<void>();
  const read = () => [lookOf("Szałwia omszona", 7, "perennial").fill, /- (Salvia \w+)/.exec(pictureText([bed], july))?.[1]];
  const earlier = withCatalogue(async () => { const first = read(); await change.promise; return [first, read()]; });
  await Bun.sleep(50);
  await other.run("UPDATE species SET latin = 'Salvia pratensis', bloom_colour = '#112233' WHERE id = 'sage'");
  const later = await withCatalogue(async () => read());
  change.resolve();
  expect(later).toEqual(["#112233", "Salvia pratensis"]);
  expect(await earlier).toEqual([["#6750b5", "Salvia nemorosa"], ["#6750b5", "Salvia nemorosa"]]);
});

test("Latin names of known species come from the database, without a model", async () => {
  await other.run("UPDATE species SET latin = 'Hosta plantaginea' WHERE id = 'hosta'");
  const noModel: ModelCall = async () => { throw new Error("The model was asked."); };
  expect(await withCatalogue(() => latinNames(noModel, ["Funkia Siebolda", "Hosta"]))).toEqual(new Map([["Funkia Siebolda", { latin: "Hosta plantaginea", variety: null, english: false }], ["Hosta", { latin: "Hosta plantaginea", variety: null, english: true }]]));
});

test("the database refuses a second species with the same Latin name", async () => {
  await expect(other.run("UPDATE species SET latin = 'betula PENDULA' WHERE id = 'yew'")).rejects.toThrow("species_latin");
});

test("the care data leave alone a species that an admin changed before, and one changed after them survives a restart", async () => {
  const own = await testDatabase();
  const change = (db: Database, id: string, text: string) => db.run("UPDATE species SET description = $2, changed_by = 'boss', changed_at = now() WHERE id = $1", [id, text]);
  const before = open(openDatabase({ schema: "parcel", url: own, migrations: MIGRATIONS.slice(0, 3) }));
  await change(before, "yew", "Before.");
  const updated = open(openParcelDatabase(own));
  const yew = find(await projectStore(updated).species.all(), "yew");
  expect([yew.description, yew.care]).toEqual(["Before.", undefined]);
  await change(updated, "birch", "After.");
  const all = await projectStore(open(openParcelDatabase(own))).species.all();
  expect(find(all, "birch")).toMatchObject({ description: "After.", care: { poisonous: { people: "unknown" } } });
  expect(find(all, "rose").care?.poisonous).toMatchObject({ people: "no", pets: "no" });
});

test("a later migration corrects a starter species that nobody changed and leaves a changed one alone", async () => {
  const own = await testDatabase();
  const first = open(openParcelDatabase(own));
  await first.run("UPDATE species SET spread = 9, changed_by = 'boss', changed_at = now() WHERE id = 'yew'");
  await first.run("INSERT INTO species (id, position, name_pl, name_en, latin, form, spread, height, light, leaf_colour, words) VALUES ('mine', 1000, 'Moja', 'Mine', 'Mea', 'shrub', 1, 1, '{sun}', '#000000', '[[\"moja\"]]')");
  const values = { name_pl: "Trzmielina 'nowa'", spread: 0.7, light: ["shade" as const], look: { shape: "mound", settings: { density: 2 } }, autumn_colour: null };
  const next = open(openDatabase({ schema: "parcel", url: own, migrations: [...MIGRATIONS, ...["boxwood", "yew", "mine"].map((id) => correctStarterSpecies(id, values))] }));
  const all = await projectStore(next).species.all();
  expect(find(all, "boxwood")).toMatchObject({ name: { pl: "Trzmielina 'nowa'", en: "Boxwood" }, spread: 0.7, height: 0.9, light: ["shade"], look: { shape: "mound", settings: { density: 2 } } });
  expect(find(all, "yew")).toMatchObject({ name: { pl: "Cis pospolity" }, spread: 9 });
  expect(find(all, "mine")).toMatchObject({ name: { pl: "Moja" }, spread: 1 });
  const starter = async (id: string) => (await next.one<{ starter: unknown }>("SELECT starter FROM species WHERE id = $1", [id]))!.starter;
  expect(await starter("boxwood")).toMatchObject({ name_pl: "Trzmielina 'nowa'", spread: 0.7, height: 0.9 });
  expect(await starter("yew")).toMatchObject({ name_pl: "Trzmielina 'nowa'", spread: 0.7, height: 1.8 });
  expect(await starter("mine")).toBeNull();
});

test("the chosen photos come with their author and licence, under the name of the file that the server keeps, and leave an admin's species alone", async () => {
  const own = await testDatabase();
  const before = open(openDatabase({ schema: "parcel", url: own, migrations: MIGRATIONS.slice(0, 7) }));
  await before.run("UPDATE species SET leaf_colour = '#123456', changed_by = 'boss', changed_at = now() WHERE id = 'euonymus'");
  const all = await projectStore(open(openParcelDatabase(own))).species.all();
  expect(find(all, "euonymus")).toMatchObject({ leaf: "#123456" });
  expect(find(all, "euonymus").photo).toBeUndefined();
  for (const id of ["cranesbill", "barberry", "rose", "astilbe"]) expect([id, !!find(all, id).photo]).toEqual([id, true]);
  for (const { id, photo } of all) if (photo) {
    const file = createHash("sha256").update(fileTitle(photo.page)!).digest("hex").slice(0, 24);
    expect([id, photo.path, !!photo.author, /^(CC (BY|0)|Public domain)/.test(photo.license)]).toEqual([id, `chosen-${file}.jpg`, true, true]);
  }
});
