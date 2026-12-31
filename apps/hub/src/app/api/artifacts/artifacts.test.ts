import { afterAll, beforeAll, expect, test } from "bun:test";
import { startTestAuth, type TestAuth, type TestPerson } from "auth-client/testing";
import { testDatabase } from "database/testing";
import { startFakeAgents } from "../../../testing/fakeAgents";
import recorded from "../../../testing/recorded/invoices.json";
import { startRedis } from "../../../testing/redis";
import type { ArtifactRow, ArtifactVersion, ArtifactView, HubMessage } from "../../../lib/contract";
import { tasks } from "../../../lib/queue/shared";
import { startWorker } from "../../../lib/queue/work";
import { store } from "../../../lib/store/db";

const agents = startFakeAgents();
const NAMES = ["AUTH_URL", "AUTH_SERVICE_KEY", "DATABASE_URL", "REDIS_URL", "ROUTER_MODEL", ...Object.keys(agents.urls)];
const before = { ...process.env };
let login: TestAuth;
let redis: Awaited<ReturnType<typeof startRedis>>;
let worker: Awaited<ReturnType<typeof startWorker>>;
let people = 0;

const forget = () => Object.assign(globalThis, { hubStore: undefined, hubAuth: undefined, hubTasks: undefined });
beforeAll(async () => {
  [login, redis] = await Promise.all([startTestAuth({ serviceKey: "test-key" }), startRedis()]);
  forget();
  Object.assign(process.env, agents.urls, { AUTH_URL: login.url, AUTH_SERVICE_KEY: "test-key", DATABASE_URL: await testDatabase(), REDIS_URL: redis.url, ROUTER_MODEL: "rules" });
  worker = await startWorker(store());
});
afterAll(async () => {
  await worker.close();
  await tasks().close();
  agents.stop();
  await login.stop();
  await redis.stop();
  for (const name of NAMES) if (before[name] === undefined) delete process.env[name]; else process.env[name] = before[name];
  forget();
});

/** A person who has nothing yet, with the hub as their browser reaches it. */
function somebody(who: Partial<TestPerson> = {}) {
  const id = who.id ?? `person-${++people}`;
  const cookie = login.signIn({ role: "guest", id, ...who });
  const call = async (method: string, path: string, body?: unknown) => {
    const [root, one, ...rest] = path.split("/") as [string, ...string[]];
    const route = path === "artifacts/compare" ? path : [root, ...(one ? ["[id]"] : []), ...(rest[0] ? [rest[0]] : []), ...(rest[1] ? ["[version]"] : [])].join("/");
    const { [method]: answer } = (await import(`../${route}/route.ts`)) as Record<string, (request: Request, context: object) => Promise<Response>>;
    const response = await answer!(new Request(`http://127.0.0.1:3040/api/${path}`, { method, headers: { ...cookie, "Content-Type": "application/json" }, ...(body !== undefined && { body: JSON.stringify(body) }) }), { params: Promise.resolve({ id: one, version: rest[1] }) });
    return { status: response.status, body: await response.json() };
  };
  const messages = async (conversation: string) => (await store().messages(conversation)) as HubMessage[];
  return {
    id, call, messages,
    async say(text: string, conversation = `${id}-talk`): Promise<HubMessage> {
      const { body, status } = await call("POST", "chat", { id: conversation, text });
      expect(status).toBe(200);
      for (let i = 0; i < 400 && ["queued", "running"].includes((await store().run(body.runId))!.status); i++) await Bun.sleep(10);
      return (await messages(conversation)).at(-1)!;
    },
    artifacts: async () => (await call("GET", "artifacts")).body as ArtifactRow[],
    artifact: async (artifact: string) => (await call("GET", `artifacts/${artifact}`)).body as ArtifactView,
    version: async (artifact: string, version: number) => (await call("GET", `artifacts/${artifact}/versions/${version}`)).body as ArtifactVersion,
  };
}
const PLOT = "326201_1.4119.16/9";
const card = (message: HubMessage, type: "data-pcBuilds" | "data-text") => (message.parts.find((p) => p.type === type) as { data: unknown }).data;
const sent = () => agents.stats().bodies.at(-1)!.body;

test("a build is an artifact, its change a new version, the same content nothing, and a new computer another artifact", async () => {
  const ola = somebody();
  await ola.say("Komputer do gier");
  expect(await ola.artifacts()).toEqual([]);
  await ola.say("do 9000 zł");
  const [build] = await ola.artifacts();
  expect(build).toMatchObject({ agentId: "pc-builder", kind: "pcBuilds", name: expect.stringContaining("Komputer: "), version: 1 });
  await ola.say("Zrób to ciszej");
  expect(await ola.artifacts()).toMatchObject([{ id: build!.id, version: 2 }]);
  await ola.say("Zrób to ciszej");
  await ola.say("Która karta jest w środku?");
  expect(await ola.artifacts()).toMatchObject([{ id: build!.id, version: 2 }]);
  await ola.say("Nowy komputer do gier do 9000 zł");
  expect((await ola.artifacts()).map((a) => a.version)).toEqual([1, 2]);
});

test("a text is an artifact, and work on the previous result is its next version", async () => {
  const ola = somebody();
  await ola.say("Popraw błędy: Wczoraj poszłem do sklepu");
  await ola.say("A teraz przetłumacz to na angielski");
  expect(await ola.artifacts()).toMatchObject([{ agentId: "writing", kind: "text", version: 2 }]);
  await ola.say("Popraw błędy: Wczoraj poszłem do sklepu");
  expect(await ola.artifacts()).toHaveLength(2);
});

test("a version of a text says what the text was before, until its conversation is deleted, and the saved content does not change", async () => {
  const ola = somebody();
  await ola.say("Popraw błędy: Wczoraj poszłem do sklepu po 2 chleby i masło");
  await ola.say("A teraz przetłumacz to na angielski");
  const [{ id }] = (await ola.artifacts()) as [ArtifactRow];
  const [first, second] = [await ola.version(id, 1), await ola.version(id, 2)];
  expect(first.before).toEqual({ text: "Wczoraj poszłem do sklepu po 2 chleby i masło", exact: true });
  expect(second.before).toEqual({ text: "Wczoraj poszedłem do sklepu po 2 chleby i masło", exact: true });
  const { conversation } = (await ola.artifact(id)).versions[0]!;
  await store().deleteConversation((conversation as { id: string }).id);
  expect(await ola.version(id, 1)).toEqual({ ...first, before: null });
});

test("a card that came before an error is saved, because the person sees it", async () => {
  const ola = somebody();
  const answer = await ola.say("Komputer do gier do 9000 zł, usterka na końcu");
  expect(answer.parts.some((p) => p.type === "data-problem")).toBe(true);
  expect(await ola.artifacts()).toMatchObject([{ version: 1 }]);
});

test("a saved version never changes, and it shows its date and its conversation", async () => {
  const ola = somebody();
  const first = await ola.say("Komputer do gier do 9000 zł");
  const { id } = (await ola.artifacts())[0]!;
  const second = await ola.say("Zrób to ciszej");
  const { versions } = await ola.artifact(id);
  expect(versions).toMatchObject([2, 1].map((version) => ({ version, conversation: { id: `${ola.id}-talk`, title: "Komputer do gier do 9000 zł" } })));
  expect(Date.now() - Date.parse(versions[1]!.createdAt)).toBeLessThan(60_000);
  expect((await ola.version(id, 1)).content).toEqual(card(first, "data-pcBuilds"));
  expect((await ola.version(id, 2)).content).toEqual(card(second, "data-pcBuilds"));
  expect((await ola.call("GET", `artifacts/${id}/versions/3`)).status).toBe(404);
  expect((await ola.call("GET", `artifacts/${id}/versions/x`)).status).toBe(404);
});

test("the answer in the chat points to its version", async () => {
  const ola = somebody();
  await ola.say("Komputer do gier do 9000 zł");
  const answer = await ola.say("Zrób to ciszej");
  const [build] = await ola.artifacts();
  expect(answer.parts.find((p) => p.type === "data-artifact")).toMatchObject({ data: { id: build!.id, version: 2 } });
});

test("a name given by a person stays after the next change, and an empty one is refused", async () => {
  const ola = somebody();
  await ola.say("Komputer do gier do 9000 zł");
  const { id } = (await ola.artifacts())[0]!;
  expect((await ola.call("PATCH", `artifacts/${id}`, { name: "  Prezent dla Jana " })).status).toBe(200);
  await ola.say("Zrób to ciszej");
  expect(await ola.artifacts()).toMatchObject([{ name: "Prezent dla Jana", version: 2 }]);
  for (const name of ["  ", "x".repeat(201)]) expect((await ola.call("PATCH", `artifacts/${id}`, { name })).status).toBe(400);
});

test("a deleted artifact is gone with its versions, and the conversation stays", async () => {
  const ola = somebody();
  await ola.say("Komputer do gier do 9000 zł");
  const { id } = (await ola.artifacts())[0]!;
  expect((await ola.call("DELETE", `artifacts/${id}`)).status).toBe(200);
  expect(await ola.artifacts()).toEqual([]);
  for (const path of [`artifacts/${id}`, `artifacts/${id}/versions/1`]) expect((await ola.call("GET", path)).status).toBe(404);
  expect(await ola.messages(`${ola.id}-talk`)).toHaveLength(2);
  await ola.say("Zrób to ciszej");
  expect(await ola.artifacts()).toMatchObject([{ version: 1 }]);
});

test("continuing gives the agent the chosen version, also after a question about it, and the change is a new version", async () => {
  const ola = somebody();
  const talk = `${ola.id}-talk`;
  const first = card(await ola.say("Komputer do gier do 9000 zł"), "data-pcBuilds");
  const changed = card(await ola.say("Zrób to ciszej"), "data-pcBuilds");
  await ola.say("Potrzebuję papieru");
  const { id } = (await ola.artifacts())[0]!;
  expect(await ola.call("POST", `artifacts/${id}/continue`, { version: 1 })).toEqual({ status: 200, body: { conversationId: talk } });
  const shown = (await ola.messages(talk)).at(-1)!;
  expect(shown.metadata).toMatchObject({ agentId: "pc-builder", continued: true });
  expect(card(shown, "data-pcBuilds")).toEqual(first);

  await ola.say("Która karta jest w środku?");
  expect(sent().last).toEqual(first);
  await ola.say("Zrób to jeszcze ciszej");
  expect(sent()).toMatchObject({ last: first, artifact: expect.any(String) });
  expect(await ola.artifacts()).toMatchObject([{ id, version: 2 }]);

  await ola.call("POST", `artifacts/${id}/continue`, { version: 2 });
  const { length } = await ola.messages(talk);
  await ola.call("POST", `artifacts/${id}/continue`, { version: 2 });
  expect(await ola.messages(talk)).toHaveLength(length);
  await ola.say("Dlaczego ta karta?");
  expect(sent().last).toEqual(changed);
});

test("continuing a text from an earlier version adds the next one", async () => {
  const ola = somebody();
  await ola.say("Popraw błędy: Wczoraj poszłem do sklepu");
  await ola.say("A teraz przetłumacz to na angielski");
  const { id } = (await ola.artifacts())[0]!;
  const { result } = (await ola.version(id, 1)).content as { result: string };
  await ola.call("POST", `artifacts/${id}/continue`, { version: 1 });
  await ola.say("A teraz popraw tekst");
  expect(sent().last.result).toBe(result);
  expect((await ola.artifact(id)).versions.map((v) => v.version)).toEqual([3, 2, 1]);
  expect((await ola.version(id, 3)).content).toEqual((await ola.version(id, 1)).content);
});

test("nobody else reads, changes or continues an artifact", async () => {
  const [ola, jan] = [somebody(), somebody()];
  await ola.say("Komputer do gier do 9000 zł");
  const { id } = (await ola.artifacts())[0]!;
  expect(await jan.artifacts()).toEqual([]);
  const tries = [["GET", ""], ["GET", "/versions/1"], ["PATCH", "", { name: "Moje" }], ["DELETE", ""], ["POST", "/continue", { version: 1 }]] as const;
  for (const [method, path, body] of tries) expect((await jan.call(method, `artifacts/${id}${path}`, body)).status).toBe(404);
  expect(await ola.artifacts()).toMatchObject([{ id, version: 1, name: expect.stringContaining("Komputer: ") }]);
});

test("the same key at two people, and two results saved at once, do not mix", async () => {
  const made = { agentId: "writing" as const, kind: "text" as const, key: "same", name: "Tekst" };
  await Promise.all([1, 2, 3, 4].map((n) => store().artifacts.save({ ...made, owner: "zofia", content: { n } })));
  await store().artifacts.save({ ...made, owner: "janina", content: { n: 1 } });
  const [[zofia], [janina]] = await Promise.all([store().artifacts.list("zofia"), store().artifacts.list("janina")]);
  expect([zofia!.version, janina!.version]).toEqual([4, 1]);
});

test("a plot has one artifact with the times of its changes, and an answer that changes nothing adds none", async () => {
  agents.reset();
  const ola = somebody();
  await ola.say(`Pokaż działkę ${PLOT}`);
  expect(await ola.artifacts()).toEqual([]);
  await ola.say("Odczytaj plan działki");
  await ola.say(`Pokaż działkę ${PLOT}`);
  await ola.say(`Odczytaj plan działki ${PLOT}`, `${ola.id}-other`);
  const plots = await ola.artifacts();
  expect(plots).toMatchObject([{ agentId: "parcel", kind: "parcel", name: `Działka ${PLOT}`, version: 2 }]);
  const { versions } = await ola.artifact(plots[0]!.id);
  expect(versions.map((v) => v.conversation)).toMatchObject([{ id: `${ola.id}-other` }, { id: `${ola.id}-talk` }]);
  for (const { version } of versions) expect((await ola.version(plots[0]!.id, version)).content).toEqual({ parcelId: PLOT });
});

/** Deletes a conversation as the person does on the page. */
const forgetTalk = async (who: ReturnType<typeof somebody>, conversation = `${who.id}-talk`) => expect((await who.call("DELETE", `conversations/${conversation}`)).status).toBe(200);

test("an artifact stays after its conversation is deleted, and going on from it opens a new conversation", async () => {
  const ola = somebody();
  const first = card(await ola.say("Komputer do gier do 9000 zł"), "data-pcBuilds");
  await ola.say("Zrób to ciszej");
  await forgetTalk(ola);
  const [build] = await ola.artifacts();
  expect((await ola.artifact(build!.id)).versions).toMatchObject([{ version: 2, conversation: "deleted" }, { version: 1, conversation: "deleted" }]);
  expect((await ola.version(build!.id, 1)).content).toEqual(first);

  const { status, body } = await ola.call("POST", `artifacts/${build!.id}/continue`, { version: 1 });
  expect(status).toBe(200);
  expect((await ola.call("GET", "conversations")).body).toMatchObject([{ id: body.conversationId, title: build!.name }]);
  const [shown, ...rest] = await ola.messages(body.conversationId);
  expect([shown!.metadata, rest]).toMatchObject([{ agentId: "pc-builder", continued: true }, []]);
  expect(card(shown!, "data-pcBuilds")).toEqual(first);

  await ola.say("Podsumuj to?", body.conversationId);
  expect(sent()).toMatchObject({ last: first, artifact: expect.any(String) });
});

test("a version made without a conversation can be continued in a new one", async () => {
  const ola = somebody();
  const content = { title: "Tekst", result: "Dzień dobry", changes: [], notes: "", warnings: [] };
  const { id } = await store().artifacts.save({ owner: ola.id, agentId: "writing", kind: "text", key: "panel", name: "Powitanie", content });
  expect((await ola.artifact(id)).versions).toMatchObject([{ version: 1, conversation: null }]);
  const { status, body } = await ola.call("POST", `artifacts/${id}/continue`, { version: 1 });
  expect(status).toBe(200);
  await ola.say("A teraz przetłumacz to na angielski", body.conversationId);
  expect(sent()).toMatchObject({ last: content, artifact: "panel" });
  expect((await ola.artifact(id)).versions).toMatchObject([{ version: 2, conversation: { id: body.conversationId, title: "Powitanie" } }, { version: 1 }]);
});

test("going on from a plot gives the agent the plot, in its conversation or in a new one, and does not repeat a plot that is already open", async () => {
  agents.reset();
  const ola = somebody();
  const talk = `${ola.id}-talk`;
  await ola.say(`Odczytaj plan działki ${PLOT}`);
  const { id } = (await ola.artifacts())[0]!;
  const goOn = async () => (await ola.call("POST", `artifacts/${id}/continue`, { version: 1 })).body.conversationId as string;
  await ola.say("Ile ma ta działka?");
  const { length } = await ola.messages(talk);
  expect([await goOn(), (await ola.messages(talk)).length]).toEqual([talk, length]);
  await ola.say("Chcę wybrać inną działkę");
  expect([await goOn(), (await ola.messages(talk)).length]).toEqual([talk, length + 3]);

  await forgetTalk(ola);
  const fresh = await goOn();
  expect(await ola.messages(fresh)).toMatchObject([{ metadata: { agentId: "parcel", continued: true }, parts: [{ type: "data-parcel", data: { parcelId: PLOT } }, { type: "data-artifact" }] }]);
  await ola.say("Ułóż na działce dom", fresh);
  expect(sent()).toMatchObject({ last: { parcelId: PLOT }, artifact: PLOT });
});

const linkIn = (message: HubMessage) => (message.parts.find((p) => p.type === "data-artifact") as { data: { id: string; version: number } }).data;

test("after signing in, a guest's artifacts belong to the account, with their names, versions and conversations", async () => {
  const guest = somebody();
  await guest.say("Komputer do gier do 9000 zł");
  await guest.say("Zrób to ciszej");
  const { id } = (await guest.artifacts())[0]!;
  await guest.call("PATCH", `artifacts/${id}`, { name: "Prezent" });
  const account = somebody({ role: "user", guests: [guest.id] });
  expect(await account.artifacts()).toMatchObject([{ id, name: "Prezent", version: 2 }]);
  expect((await account.artifact(id)).versions).toMatchObject([2, 1].map((version) => ({ version, conversation: { id: `${guest.id}-talk` } })));
  expect(await guest.artifacts()).toEqual([]);
  expect((await account.call("POST", `artifacts/${id}/continue`, { version: 1 })).body).toEqual({ conversationId: `${guest.id}-talk` });
});

test("a plot of a guest and the same plot of the account become one artifact with both histories in the order of time", async () => {
  agents.reset();
  const [guest, other] = [somebody(), somebody()];
  let account = somebody({ role: "user" });
  const read = `Odczytaj plan działki ${PLOT}`;
  await account.say(read, "account-first");
  await guest.say(read, "guest-first");
  await other.say(read, "other-guest");
  await account.say(read, "account-second");
  await guest.say(read, "guest-second");
  const [mine] = await account.artifacts();
  await account.call("PATCH", `artifacts/${mine!.id}`, { name: "Dom rodziców" });
  account = somebody({ role: "user", id: account.id, guests: [guest.id, other.id] });

  // Every request of a page that opens after signing in asks for it at once.
  const lists = await Promise.all([1, 2, 3, 4].map(() => account.artifacts()));
  for (const list of lists) expect(list).toMatchObject([{ kind: "parcel", name: "Dom rodziców", version: 5 }]);
  const { id } = lists[0]![0]!;
  const order = ["guest-second", "account-second", "other-guest", "guest-first", "account-first"];
  expect((await account.artifact(id)).versions.map((v) => [v.version, (v.conversation as { id: string }).id])).toEqual(order.map((talk, i) => [5 - i, talk]));
  for (const [i, talk] of order.entries()) expect(linkIn((await account.messages(talk)).at(-1)!)).toMatchObject({ id, version: 5 - i });
  expect([await guest.artifacts(), await other.artifacts()]).toEqual([[], []]);
});

test("two histories with contents keep every content, and the newest one is the current version", async () => {
  const [guest, ola] = [somebody(), somebody({ role: "user" })];
  const save = async (owner: string, n: number) => { await store().artifacts.save({ owner, agentId: "writing", kind: "text", key: "same", name: `Tekst ${n}`, content: { n } }); await Bun.sleep(3); };
  await save(ola.id, 1);
  await save(guest.id, 2);
  await save(guest.id, 3);
  await save(ola.id, 3);
  await store().adopt({ id: ola.id, role: "user", guests: [guest.id, ola.id] });
  const [text] = await ola.artifacts();
  expect(text).toMatchObject({ name: "Tekst 3", version: 4 });
  expect(await Promise.all([1, 2, 3, 4].map(async (v) => (await ola.version(text!.id, v)).content))).toEqual([{ n: 1 }, { n: 2 }, { n: 3 }, { n: 3 }]);
  await save(ola.id, 3);
  await save(ola.id, 5);
  expect(await ola.artifacts()).toMatchObject([{ id: text!.id, version: 5 }]);
});

const KEY = (recorded.report.find((c) => c.type === "data-artifact")!.data as { key: string }).key;
const REPORT = { agentId: "invoices", kind: "monthReport", key: KEY };
const reject = () => fetch(`${agents.base}/invoices/reject`, { method: "POST" });
const costs = (content: unknown) => (content as { totals: { gross: number }[] }).totals[1]!.gross;

test("a report from the chat is an artifact, and the same report made in the panel adds a version only after a change, which keeps the old numbers", async () => {
  agents.reset();
  const ola = somebody();
  await ola.say("Przygotuj raport miesiąca Kwarcowej Piekarni");
  const [report] = await ola.artifacts();
  expect(report).toMatchObject({ agentId: "invoices", kind: "monthReport", name: "Kwarcowa Piekarnia: raport za listopad 2026", version: 1 });
  expect(await ola.call("POST", "artifacts", REPORT)).toEqual({ status: 200, body: { id: report!.id, name: report!.name, version: 1, added: false } });
  await reject();
  expect((await ola.call("POST", "artifacts", REPORT)).body).toMatchObject({ id: report!.id, version: 2, added: true });
  expect([costs((await ola.version(report!.id, 1)).content), costs((await ola.version(report!.id, 2)).content)]).toEqual([835797, 835797 - 63827]);
  expect((await ola.artifact(report!.id)).versions).toMatchObject([{ version: 2, conversation: null }, { version: 1, conversation: { id: `${ola.id}-talk` } }]);
});

test("a report of now is compared with its last saved version by content, and a comparison saves nothing", async () => {
  agents.reset();
  const ola = somebody();
  const compare = async (who = ola) => (await who.call("POST", "artifacts/compare", REPORT)).body;
  expect(await compare()).toEqual({ version: null, same: false });
  expect(await ola.artifacts()).toEqual([]);
  await ola.call("POST", "artifacts", REPORT);
  expect(await compare()).toEqual({ version: 1, same: true });
  await reject();
  expect(await compare()).toEqual({ version: 1, same: false });
  expect(await compare(somebody())).toEqual({ version: null, same: false });
  expect(await ola.artifacts()).toMatchObject([{ version: 1 }]);
  await ola.call("POST", "artifacts", REPORT);
  expect(await compare()).toEqual({ version: 2, same: true });
  expect((await ola.call("POST", "artifacts/compare", { ...REPORT, kind: "invoices" })).status).toBe(400);
});

test("the hub takes the content of a panel's result from the agent, never from the browser", async () => {
  agents.reset();
  const ola = somebody();
  expect((await ola.call("POST", "artifacts", { ...REPORT, name: "Moje", content: { totals: [] } })).status).toBe(400);
  expect(await ola.artifacts()).toEqual([]);
  const { body } = await ola.call("POST", "artifacts", REPORT);
  expect([body.name, costs((await ola.version(body.id, 1)).content)]).toEqual(["Kwarcowa Piekarnia: raport za listopad 2026", 835797]);
});

test("a result that the agent does not have, that is broken, or that is not made in its panel is not kept", async () => {
  agents.reset();
  const ola = somebody();
  expect(await ola.call("POST", "artifacts", { ...REPORT, key: "cudzy/2026-11" })).toEqual({ status: 502, body: { error: "Nie ma takiej firmy w Twoim biurze." } });
  expect((await ola.call("POST", "artifacts", { ...REPORT, key: "broken" })).status).toBe(502);
  for (const wrong of [{ agentId: "writing" }, { kind: "text" }, { kind: "invoices" }, { agentId: "parcel", kind: "parcel", key: PLOT }, { agentId: "northdesk" }, { key: "" }]) expect((await ola.call("POST", "artifacts", { ...REPORT, ...wrong })).status).toBe(400);
  expect(await ola.artifacts()).toEqual([]);
});

test("going on from a report gives the agent that version, also when another card about Invoices came after it", async () => {
  agents.reset();
  const ola = somebody();
  const talk = `${ola.id}-talk`;
  await ola.say("Przygotuj raport miesiąca Kwarcowej Piekarni");
  const { id } = (await ola.artifacts())[0]!;
  await ola.call("POST", `artifacts/${id}/continue`, { version: 1 });
  expect(await ola.messages(talk)).toHaveLength(2);
  await ola.say("A koszty według kategorii?");
  expect(sent()).toMatchObject({ last: { company: "Kwarcowa Piekarnia", month: "2026-11", asked: { wants: "report" } }, artifact: KEY });
  await ola.say("A faktury?");
  expect(sent().last).toMatchObject({ title: "Kwarcowa Piekarnia · listopad 2026" });
  expect(sent().artifact).toBeUndefined();
  expect((await ola.call("POST", `artifacts/${id}/continue`, { version: 1 })).body).toEqual({ conversationId: talk });
  expect((await ola.messages(talk)).at(-1)).toMatchObject({ metadata: { agentId: "invoices", continued: true } });
  await ola.say("A faktury?");
  expect(sent()).toMatchObject({ last: { asked: { wants: "report" } }, artifact: KEY });
});

test("a report made only in the panel can be continued in a new conversation", async () => {
  agents.reset();
  const ola = somebody();
  const { body: { id } } = await ola.call("POST", "artifacts", REPORT);
  const { body } = await ola.call("POST", `artifacts/${id}/continue`, { version: 1 });
  await ola.say("A koszty według kategorii?", body.conversationId);
  expect(sent()).toMatchObject({ last: { company: "Kwarcowa Piekarnia", view: { month: "2026-11" } }, artifact: KEY });
});

const MESSAGE = { agentId: "invoices", kind: "companyMessage", key: (recorded.message.find((c) => c.type === "data-artifact")!.data as { key: string }).key };
const inPanel = (what: "edit" | "send", body = {}) => fetch(`${agents.base}/invoices/${what}`, { method: "POST", body: JSON.stringify(body) });

test("a message drafted in the chat, edited and sent in the panel is one artifact, and each version keeps its own state", async () => {
  agents.reset();
  const ola = somebody();
  await ola.say("Napisz do Kwarcowej Piekarni wiadomość o uwagach z zeszłego miesiąca");
  const [message] = await ola.artifacts();
  expect(message).toMatchObject({ agentId: "invoices", kind: "companyMessage", name: "Kwarcowa Piekarnia: wiadomość, listopad 2026", version: 1 });
  await inPanel("edit", { body: "Moje <b>słowa</b>" });
  expect((await ola.call("POST", "artifacts", MESSAGE)).body).toMatchObject({ id: message!.id, version: 2, added: true });
  await inPanel("send");
  expect((await ola.call("POST", "artifacts", MESSAGE)).body).toMatchObject({ version: 3, added: true });
  await inPanel("send");
  expect((await ola.call("POST", "artifacts", MESSAGE)).body).toMatchObject({ version: 3, added: false });
  const states = await Promise.all([1, 2, 3].map(async (version) => (await ola.version(message!.id, version)).content as { body: string; edited: boolean; sentAt: string | null }));
  expect(states).toMatchObject([{ body: expect.stringMatching(/^Dzień dobry,/), edited: false, sentAt: null }, { body: "Moje <b>słowa</b>", edited: true, sentAt: null }, { body: "Moje <b>słowa</b>", sentAt: "2026-12-30T11:00:00.000Z" }]);
  expect(await ola.artifacts()).toHaveLength(1);

  await ola.call("POST", `artifacts/${message!.id}/continue`, { version: 1 });
  await ola.say("Skróć ją");
  expect(sent()).toMatchObject({ last: { company: "Kwarcowa Piekarnia", asked: { wants: "message" }, view: { message: MESSAGE.key } }, artifact: MESSAGE.key });
});
