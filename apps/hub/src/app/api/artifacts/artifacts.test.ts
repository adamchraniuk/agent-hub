import { afterAll, beforeAll, expect, test } from "bun:test";
import { startTestAuth, type TestAuth } from "auth-client/testing";
import { testDatabase } from "database/testing";
import { startFakeAgents } from "../../../testing/fakeAgents";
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
function somebody() {
  const id = `person-${++people}`;
  const cookie = login.signIn({ role: "guest", id });
  const call = async (method: string, path: string, body?: unknown) => {
    const [root, one, ...rest] = path.split("/") as [string, ...string[]];
    const route = [root, ...(one ? ["[id]"] : []), ...(rest[0] ? [rest[0]] : []), ...(rest[1] ? ["[version]"] : [])].join("/");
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
