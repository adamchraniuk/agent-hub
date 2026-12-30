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
import { MIGRATIONS, openParcelDatabase, projectStore, withSpecies } from "./store";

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
  const { look, ...known } = find(seen, "panicle-hydrangea")!;
  expect(look?.shape).toBe("cone-heads");
  expect(known).toEqual({
    id: "panicle-hydrangea", name: { pl: "Hortensja bukietowa", en: "Panicle hydrangea" }, latin: "Hydrangea paniculata", form: "shrub", spread: 1.4, height: 1.8, light: ["sun", "half"],
    evergreen: false, bloom: [7, 9, "#eef0d8"], leaf: "#6f9a50", autumn: "#c8a24c", words: [["hortensj", "bukietow"], ["panicle", "hydrangea"]], hidden: false,
  });
  expect(await speciesFor("ola")).toEqual(seen);
  expect((await state("nobody")).status).toBe(401);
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
  await other.run("UPDATE species SET spread = 0.95, hidden = true, changed_by = 'boss', changed_at = now() WHERE id = 'rose'");
  const answer = await (await state("guest")).text();
  expect(find((JSON.parse(answer) as { species: Species[] }).species, "rose")).toMatchObject({ spread: 0.95, hidden: true });
  expect(answer).not.toContain("boss");
  await withSpecies(async () => expect(speciesOf("Róża okrywowa")?.id).toBe("rose"));
});

const bed: LayoutElement = { id: "b", kind: "bed", label: "B", x: 0, y: 0, width: 3, depth: 3, rotation: 0, plants: [{ name: "Szałwia omszona", count: 3, spread: 0.4, height: 0.5 }] };
const july = { month: 7, hour: 12, years: 5 };

test("requests that run at the same time each keep the list they started with", async () => {
  const change = Promise.withResolvers<void>();
  const read = () => [lookOf("Szałwia omszona", 7, "perennial").fill, /- (Salvia \w+)/.exec(pictureText([bed], july))?.[1]];
  const earlier = withSpecies(async () => { const first = read(); await change.promise; return [first, read()]; });
  await Bun.sleep(50);
  await other.run("UPDATE species SET latin = 'Salvia pratensis', bloom_colour = '#112233' WHERE id = 'sage'");
  const later = await withSpecies(async () => read());
  change.resolve();
  expect(later).toEqual(["#112233", "Salvia pratensis"]);
  expect(await earlier).toEqual([["#6750b5", "Salvia nemorosa"], ["#6750b5", "Salvia nemorosa"]]);
});

test("Latin names of known species come from the database, without a model", async () => {
  await other.run("UPDATE species SET latin = 'Hosta plantaginea' WHERE id = 'hosta'");
  const noModel: ModelCall = async () => { throw new Error("The model was asked."); };
  expect(await withSpecies(() => latinNames(noModel, ["Funkia Siebolda", "Hosta"]))).toEqual(new Map([["Funkia Siebolda", { latin: "Hosta plantaginea", variety: null, english: false }], ["Hosta", { latin: "Hosta plantaginea", variety: null, english: true }]]));
});

test("the database refuses a second species with the same Latin name", async () => {
  await expect(other.run("UPDATE species SET latin = 'betula PENDULA' WHERE id = 'yew'")).rejects.toThrow("species_latin");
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
