import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { createAuth } from "auth-client";
import { startTestAuth, type TestAuth } from "auth-client/testing";
import { type Database } from "database";
import { testDatabase } from "database/testing";
import type { Species } from "../garden/catalogue";
import { draftOf, type SpeciesDraft } from "../garden/speciesDraft";
import type { ManagedSpecies } from "./manageSpecies";
import { openParcelDatabase, projectStore } from "./store";

const holder = globalThis as Record<string, unknown>;
const people: Record<string, Record<string, string>> = { nobody: {} };
let login: TestAuth;
let db: Database;

beforeAll(async () => {
  login = await startTestAuth({ serviceKey: "key" });
  holder.parcelAuth = createAuth({ url: login.url, serviceKey: () => "key" });
  people.guest = login.signIn({ role: "guest", id: "g" });
  people.ola = login.signIn({ role: "user", id: "ola", name: "Ola" });
  people.ewa = login.signIn({ role: "admin", id: "a1", name: "Ewa" });
  people.jan = login.signIn({ role: "admin", id: "a2", name: "Jan" });
});
beforeEach(async () => {
  await db?.close();
  db = openParcelDatabase(await testDatabase());
  holder.parcelStore = projectStore(db);
});
afterAll(async () => {
  delete holder.parcelAuth;
  delete holder.parcelStore;
  await db.close();
  await login.stop();
});

type Answer = ManagedSpecies & { error?: string; fields?: Record<string, string>; species: Species };
async function call<T = Answer>(who: string, method: string, path: string, body?: unknown, language = "pl"): Promise<{ status: number; data: T }> {
  const [name, query = ""] = path.split("?");
  const route = (await import(`../../app/api/${name}/route.ts`)) as Record<string, (request: Request) => Promise<Response>>;
  const response = await route[method]!(new Request(`http://127.0.0.1:3020/api/${name}?${query}`, { method, headers: { ...people[who], host: "127.0.0.1:3020", "accept-language": language, ...(body !== undefined && { "content-type": "application/json" }) }, ...(body !== undefined && { body: JSON.stringify(body) }) }));
  return { status: response.status, data: (await response.json()) as T };
}
const list = async () => (await call<{ species: ManagedSpecies[] }>("ewa", "GET", "species/manage")).data.species;
const one = async (id: string) => (await list()).find((s) => s.species.id === id)!;
const offered = async (who = "guest") => (await call<{ species: Species[] }>(who, "GET", "species")).data.species;
const LOOK = { shape: "leafy-bush", settings: { leaves: 40, leafSize: 0.2, flowers: 10, flowerSize: 0.05, hips: false } };
const ROSE = async (change: Partial<SpeciesDraft> = {}) => { const { species, version } = await one("rose"); return { id: "rose", version, draft: { ...draftOf(species), look: LOOK, ...change } }; };
const NEW: SpeciesDraft = { ...draftOf(null), name: { pl: "Klon jawor", en: "Sycamore" }, latin: "Acer pseudoplatanus", form: "tree", spread: 10, height: 20, light: ["sun", "half"], leaf: "#4f7f3f", look: LOOK };

test("only an admin manages species, and everybody else reads them without the sources of care data", async () => {
  for (const [method, path, body] of [["GET", "species/manage"], ["POST", "species/manage", { draft: NEW }], ["PUT", "species/manage", await ROSE()], ["POST", "species/hide", { id: "rose", version: "x", hidden: true }], ["POST", "species/restore", { id: "rose", version: "x" }], ["GET", "species/photos?latin=Rosa"]] as const)
    for (const [who, status] of [["nobody", 401], ["guest", 403], ["ola", 403]] as const) expect([method, path, who, (await call(who, method, path, body)).status]).toEqual([method, path, who, status]);
  expect((await one("rose")).species.care!.sources!.length).toBeGreaterThan(0);
  const seen = await offered();
  expect(seen).toHaveLength(45);
  expect(seen.find((s) => s.id === "yew")!.care).toMatchObject({ poisonous: { people: "yes", pets: "yes" } });
  for (const path of ["species", "state"]) expect(JSON.stringify((await call("ola", "GET", path)).data)).not.toContain('"sources"');
});

test("an edit is seen by everybody, and the list says who made it and when", async () => {
  expect((await one("rose")).changed).toBeNull();
  const start = Date.now();
  const { status, data } = await call("ewa", "PUT", "species/manage", await ROSE({ spread: 1.1, name: { pl: "Róża  parkowa ", en: "Park rose" }, bloom: { from: 5, to: 8, colour: "#aa2244" } }));
  expect(status).toBe(200);
  expect(data.changed!.by).toBe("Ewa");
  expect(Math.abs(Date.parse(data.changed!.at) - start)).toBeLessThan(10_000);
  expect((await offered()).find((s) => s.id === "rose")).toMatchObject({ name: { pl: "Róża parkowa", en: "Park rose" }, spread: 1.1, bloom: [5, 8, "#aa2244"], look: LOOK });
  expect(JSON.stringify(await offered())).not.toContain("Ewa");
});

test("a plant of an old garden keeps its species when an admin gives it another name", async () => {
  await call("ewa", "PUT", "species/manage", await ROSE({ name: { pl: "Szypszyna", en: "Briar" }, words: [["szypszyn"], ["briar"]] }));
  const { withCatalogue } = await import("./store");
  const { speciesOf } = await import("../garden/catalogue");
  await withCatalogue(async () => { for (const name of ["Szypszyna", "Briar", "Róża okrywowa"]) expect([name, speciesOf(name)?.id]).toEqual([name, "rose"]); });
});

test("of two admins who edit one species at once the second is told, and nothing is overwritten", async () => {
  const [mine, theirs] = [await ROSE({ spread: 1.1 }), await ROSE({ spread: 1.3 })];
  const answers = await Promise.all([call("ewa", "PUT", "species/manage", mine), call("jan", "PUT", "species/manage", theirs)]);
  expect(answers.map((a) => a.status).toSorted()).toEqual([200, 412]);
  const won = answers.find((a) => a.status === 200)!.data;
  expect((await one("rose")).species.spread).toBe(won.species.spread);
  expect(answers.find((a) => a.status === 412)!.data.error).toContain(won.changed!.by);
  expect((await call("jan", "POST", "species/hide", { id: "rose", version: mine.version, hidden: true })).status).toBe(412);
  expect((await call("jan", "POST", "species/restore", { id: "rose", version: mine.version })).status).toBe(412);
});

test("each missing field has its message, in the language of the admin", async () => {
  const empty = await call("ewa", "POST", "species/manage", { draft: draftOf(null) });
  expect(empty.status).toBe(400);
  expect(Object.keys(empty.data.fields!).toSorted()).toEqual(["form", "height", "latin", "leaf", "light", "look", "name.en", "name.pl", "spread"]);
  expect(empty.data.fields!["name.pl"]).toBe("Podaj polską nazwę.");
  expect((await call("ewa", "POST", "species/manage", { draft: draftOf(null) }, "en")).data.fields!["name.pl"]).toBe("Give the Polish name.");
});

test("values that the database or the 3D view would refuse are refused with a message at their field", async () => {
  const care = { ...draftOf(null).care, sources: [{ title: "x", url: "https://example.org/" }] };
  const cases: [string, Partial<SpeciesDraft>][] = [
    ["spread", { spread: 0 }], ["height", { height: 500 }], ["light", { light: [] }], ["leaf", { leaf: "red" }], ["autumn", { autumn: "#12" }],
    ["bloom", { bloom: { from: 5, to: null, colour: "" } }], ["bloom", { bloom: { from: 9, to: 5, colour: "#ffffff" } }], ["bloom", { bloom: { from: 0, to: 13, colour: "#ffffff" } }],
    ["look", { look: { shape: "constructor", settings: {} } }], ["look.leaves", { look: { ...LOOK, settings: { ...LOOK.settings, leaves: 5000 } } }],
    ["name.pl", { name: { pl: "\u0000 ", en: "Rose" } }], ["name.en", { name: { pl: "Róża", en: "<b>" } }], ["latin", { latin: "x".repeat(81) }],
    ["care.sources", { care: { ...care, sources: [{ title: "x", url: "javascript:alert(1)" }] } }], ["care.sources", { care: { ...care, sources: [{ title: "", url: "https://example.org/" }] } }],
    ["care.sources", { care: { ...care, soil: ["sand"], sources: [] } }], ["care.feeding", { care: { ...care, feeding: { pl: "Kompost.", en: "" } } }], ["care.hardiness", { care: { ...care, hardiness: -900 } }],
    ["words", { words: [["a"]] }],
  ];
  for (const [field, change] of cases) {
    const { status, data } = await call("ewa", "PUT", "species/manage", await ROSE(change));
    expect([field, status, Object.keys(data.fields ?? {})]).toEqual([field, 400, [field]]);
  }
  const leaf = await call("ewa", "PUT", "species/manage", await ROSE({ look: { ...LOOK, settings: { ...LOOK.settings, leaf: "square" } } }));
  expect([leaf.status, leaf.data.fields]).toEqual([400, { "look.leaf": "Wybierz jedną z możliwości." }]);
  expect((await call("ewa", "PUT", "species/manage", { ...(await ROSE()), draft: { spread: "wide" } })).status).toBe(400);
  expect((await one("rose")).changed).toBeNull();
});

test("a Latin name repeats in no letter case, and a name that leads to another species is refused", async () => {
  const same = await call("ewa", "POST", "species/manage", { draft: { ...NEW, latin: "betula  PENDULA" } });
  expect([same.status, same.data.fields!.latin]).toEqual([409, expect.stringContaining("Brzoza brodawkowata")]);
  const taken = await call("ewa", "POST", "species/manage", { draft: { ...NEW, name: { pl: "Brzoza brodawkowata", en: "Weeping birch" } } });
  expect([taken.status, taken.data.fields!["name.pl"]]).toEqual([409, expect.stringContaining("Brzoza brodawkowata")]);
  expect(await list()).toHaveLength(45);
});

test("a new species is found by its own name, also when a broader one was there first or a narrower one", async () => {
  const { withCatalogue } = await import("./store");
  const { speciesOf } = await import("../garden/catalogue");
  const add = async (change: Partial<SpeciesDraft>) => { const { status, data } = await call("ewa", "POST", "species/manage", { draft: { ...NEW, ...change } }); expect([data.error, status]).toEqual([undefined, 200]); return data.species.id; };
  const plain = await add({});
  const narrow = await add({ name: { pl: "Brzoza pożyteczna", en: "Himalayan birch" }, latin: "Betula utilis" });
  const narrower = await add({ name: { pl: "Brzoza pożyteczna biała", en: "White Himalayan birch" }, latin: "Betula utilis jacquemontii" });
  await withCatalogue(async () => {
    for (const [name, id] of [["Klon jawor", plain], ["Klon polny", "maple"], ["Brzoza pożyteczna", narrow], ["Himalayan birch", narrow], ["White Himalayan birch", narrower], ["Brzoza", "birch"], ["Silver birch", "birch"]] as const) expect([name, speciesOf(name)?.id]).toEqual([name, id]);
  });
  const added = await one(plain);
  expect([added.starter, added.changed!.by]).toEqual([false, "Ewa"]);
  expect((await call("ewa", "POST", "species/restore", { id: plain, version: added.version })).status).toBe(409);
});

test("a hidden species stays in the list for old gardens and can be offered again", async () => {
  const hidden = await call("ewa", "POST", "species/hide", { id: "rose", version: (await one("rose")).version, hidden: true });
  expect([hidden.status, hidden.data.changed!.by]).toEqual([200, "Ewa"]);
  expect((await offered()).find((s) => s.id === "rose")!.hidden).toBe(true);
  await call("jan", "POST", "species/hide", { id: "rose", version: hidden.data.version, hidden: false });
  expect((await offered()).find((s) => s.id === "rose")!.hidden).toBe(false);
});

test("restoring gives back the starter settings and forgets the change, so later corrections reach the species again", async () => {
  const before = await one("rose");
  const edited = await call("ewa", "PUT", "species/manage", await ROSE({ spread: 2, latin: "Rosa canina", description: "Other." }));
  const hidden = await call("ewa", "POST", "species/hide", { id: "rose", version: edited.data.version, hidden: true });
  const { status, data } = await call("jan", "POST", "species/restore", { id: "rose", version: hidden.data.version });
  expect(status).toBe(200);
  expect(data).toEqual(before);
  const again = await call("ewa", "PUT", "species/manage", await ROSE({ latin: "Rosa canina" }));
  expect((await call("ewa", "POST", "species/manage", { draft: { ...NEW, latin: before.species.latin } })).status).toBe(200);
  const taken = await call("ewa", "POST", "species/restore", { id: "rose", version: again.data.version });
  expect([taken.status, taken.data.error]).toEqual([409, expect.stringContaining("Klon jawor")]);
});

test("an unknown species is not found", async () => {
  expect((await call("ewa", "PUT", "species/manage", { ...(await ROSE()), id: "nobody" })).status).toBe(404);
});

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const PAGE = "https://commons.wikimedia.org/wiki/File:Rosa_test_photo.jpg";
/** Commons as it answers, and the login service of the test for real. */
function commons() {
  const real = globalThis.fetch;
  const asked: string[] = [];
  const spy = spyOn(globalThis, "fetch").mockImplementation((async (input: unknown, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (!url.hostname.endsWith("wikimedia.org") && !url.hostname.endsWith("wikipedia.org")) return real(input as string, init);
    asked.push(url.href);
    if (url.hostname === "upload.wikimedia.org") return new Response(JPEG);
    const file = (title: string, page: string, license: string, thumburl = "https://upload.wikimedia.org/x.jpg") => ({ title, index: 1, imageinfo: [{ mime: "image/jpeg", thumburl, descriptionurl: page, extmetadata: { Artist: { value: "<b>Jan</b>" }, LicenseShortName: { value: license } } }] });
    if (url.searchParams.has("gsrsearch")) return Response.json({ query: { pages: [file("File:Rosa test photo.jpg", PAGE, "CC0"), file("File:No.jpg", "https://commons.wikimedia.org/wiki/File:No.jpg", ""), file("File:Far.jpg", "https://commons.wikimedia.org/wiki/File:Far.jpg", "CC0", "https://evil.example/x.jpg")] } });
    return Response.json({ query: { pages: url.searchParams.get("titles") === "File:Rosa test photo.jpg" ? [file("File:Rosa test photo.jpg", PAGE, "CC0")] : [] } });
  }) as unknown as typeof fetch);
  return { asked, done: () => spy.mockRestore() };
}

test("an admin chooses a free photo from Wikimedia, whose author and licence come from there and not from the browser", async () => {
  const net = commons();
  const photo = "plant-pictures";
  let path = "";
  try {
    const found = await call<{ photos: { page: string; author: string; license: string }[] }>("ewa", "GET", "species/photos?latin=Rosa");
    expect(found.data.photos).toEqual([expect.objectContaining({ page: PAGE, author: "Jan", license: "CC0" })]);
    const { status, data } = await call("ewa", "PUT", "species/manage", await ROSE({ photo: PAGE }));
    expect(status).toBe(200);
    expect(data.species.photo).toMatchObject({ author: "Jan", license: "CC0", page: PAGE });
    path = join(process.cwd(), ".local/cache/plants", data.species.photo!.path);
    const pictures = await call<{ found: Record<string, unknown> }>("guest", "POST", photo, { names: ["Róża okrywowa"] });
    expect(pictures.data.found["Róża okrywowa"]).toMatchObject({ author: "Jan", license: "CC0", page: PAGE, version: data.species.photo!.path });
    const asked = net.asked.length;
    expect((await call("ewa", "PUT", "species/manage", { ...(await ROSE({ photo: PAGE, spread: 1.2 })) })).status).toBe(200);
    expect(net.asked).toHaveLength(asked);
  } finally {
    net.done();
    if (path && existsSync(path)) await rm(path);
  }
});

test("a photo from anywhere else is refused before anything is fetched", async () => {
  const net = commons();
  try {
    for (const photo of ["../../etc/passwd", "file:///etc/passwd", "javascript:alert(1)", "http://127.0.0.1:3050/", "https://commons.wikimedia.org.evil.example/wiki/File:A.jpg", "https://commons.wikimedia.org/wiki/File:A.jpg%7CFile:B.jpg", "https://commons.wikimedia.org/wiki/User:Jan"]) {
      const { status, data } = await call("ewa", "PUT", "species/manage", await ROSE({ photo }));
      expect([photo, status, Object.keys(data.fields ?? {})]).toEqual([photo, 400, ["photo"]]);
    }
    expect(net.asked).toEqual([]);
    expect((await call("ewa", "PUT", "species/manage", await ROSE({ photo: "https://commons.wikimedia.org/wiki/File:Gone.jpg" }))).data.fields).toHaveProperty("photo");
  } finally { net.done(); }
});

test("a path in the database that leads out of the folder of photos is not read", async () => {
  await db.run("UPDATE species SET photo = $1 WHERE id = 'rose'", [JSON.stringify({ path: "../../../package.json", author: "x", license: "x", page: PAGE })]);
  const { GET } = await import("@/app/api/plant-pictures/route");
  expect((await GET(new Request(`http://127.0.0.1:3020/api/plant-pictures?name=${encodeURIComponent("Róża okrywowa")}`, { headers: { ...people.guest, host: "127.0.0.1:3020" } }))).status).toBe(404);
});
