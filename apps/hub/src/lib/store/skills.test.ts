import { expect, test } from "bun:test";
import { BOSS, JAN, OLA } from "../../testing/people";
import { AGENT_IDS } from "../contract";
import { emptyStore } from "../../testing/store";
import { MAX_ACTIVE } from "./skills";

const text = (content: string, name = "Zwięźle") => ({ name, description: "zawsze", content, note: "" });
const all = { enabled: true, shared: true, agents: [...AGENT_IDS] };

test("an edit adds a version, an old one never changes, and an edit of an old one is refused", async () => {
  const { skills } = await emptyStore();
  const id = await skills.create(text("Pisz krótko."), all, BOSS);
  expect(await skills.publish(id, 1, text("Pisz jednym zdaniem."), BOSS)).toBe(2);
  await expect(skills.publish(id, 1, text("Pisz długo."), BOSS)).rejects.toThrow("nowszą wersję (v2)");
  expect((await skills.get(id, BOSS)).versions.map((v) => [v.version, v.content])).toEqual([[2, "Pisz jednym zdaniem."], [1, "Pisz krótko."]]);
  expect((await skills.for("parcel", "ola")).chosen).toMatchObject([{ id, version: 2, content: "Pisz jednym zdaniem." }]);
});

test("an agent gets only the skills that are on and meant for it", async () => {
  const { skills } = await emptyStore();
  const id = await skills.create(text("x"), { enabled: true, shared: true, agents: ["writing"] }, BOSS);
  expect([(await skills.for("writing", "ola")).chosen.length, (await skills.for("parcel", "ola")).chosen.length, (await skills.for("hub", "ola")).chosen.length]).toEqual([1, 0, 0]);
  await skills.set(id, { enabled: false, shared: true, agents: ["writing"] }, BOSS);
  expect((await skills.for("writing", "ola")).chosen).toEqual([]);
  expect((await skills.get(id, BOSS)).version).toBe(1);
});

test("the same name gives another id, Polish letters are kept readable, and an unknown skill is refused", async () => {
  const { skills } = await emptyStore();
  expect([await skills.create(text("x", "Żółty łoś"), all, BOSS), await skills.create(text("x", "Żółty łoś"), all, BOSS)]).toEqual(["zolty-los", "zolty-los-2"]);
  await expect(skills.set("brak", all, BOSS)).rejects.toThrow("Nie ma takiego skilla.");
});

test("an agent takes a limited number of skills", async () => {
  const { skills } = await emptyStore();
  for (let i = 0; i < MAX_ACTIVE; i++) await skills.create(text("x"), { enabled: true, shared: true, agents: ["writing"] }, BOSS);
  await expect(skills.create(text("x"), all, BOSS)).rejects.toThrow("Tłumaczenie i korekta");
  const off = await skills.create(text("x"), { ...all, enabled: false }, BOSS);
  await expect(skills.set(off, all, BOSS)).rejects.toThrow("Wyłącz któryś");
  await skills.set(off, { enabled: true, shared: true, agents: ["parcel"] }, BOSS);
});

test("a skill counts the answers given with each of its versions", async () => {
  const store = await emptyStore();
  const id = await store.skills.create(text("x"), all, BOSS);
  const run = async (n: string, version: number) => store.ask({ id: n, conversationId: "c", messageId: `m${n}`, agentId: "writing", route: null, status: "ok", startedAt: "2026-12-29T10:00:00Z", ms: 1, steps: [], skills: [{ id, version, name: "Zwięźle" }] }, { id: `q${n}`, role: "user", parts: [] }, "T", "ola");
  await run("a", 1); await run("b", 1); await run("c", 2);
  await store.mark("b", "bad");
  await store.skills.publish(id, 1, text("y"), BOSS);
  expect((await store.skills.get(id, BOSS)).versions.map((v) => [v.version, v.used, v.bad])).toEqual([[2, 1, 0], [1, 2, 1]]);
});

test("a person's skill works only for them, and nobody else but an admin sees it", async () => {
  const { skills } = await emptyStore();
  const id = await skills.create(text("Mów do mnie Olu."), { ...all, shared: false }, OLA);
  expect([await skills.for("parcel", OLA.id), await skills.for("parcel", JAN.id), await skills.for("parcel", BOSS.id)].map((s) => s.chosen.length)).toEqual([1, 0, 0]);
  expect((await Promise.all([OLA, JAN, BOSS].map((who) => skills.list(who)))).map((list) => list.map((s) => s.mine))).toEqual([[true], [], [false]]);
  const mine = { ...all, shared: false };
  for (const attempt of [() => skills.get(id, JAN), () => skills.publish(id, 1, text("x"), JAN), () => skills.set(id, mine, JAN)]) await expect(attempt()).rejects.toThrow("Nie ma takiego skilla.");
  expect(JSON.stringify(await skills.get(id, BOSS))).not.toContain("owner");
});

test("only an admin shares a skill, and from then on its writer cannot change what everyone's agents read", async () => {
  const { skills } = await emptyStore();
  await expect(skills.create(text("x"), all, OLA)).rejects.toThrow("tylko administrator");
  const id = await skills.create(text("x"), { ...all, shared: false }, OLA);
  await expect(skills.set(id, all, OLA)).rejects.toThrow("tylko administrator");
  await skills.set(id, all, BOSS);
  expect((await skills.for("writing", JAN.id)).chosen).toHaveLength(1);
  await expect(skills.publish(id, 1, text("podstęp"), OLA)).rejects.toThrow("wspólny");
  await expect(skills.set(id, { ...all, shared: false }, OLA)).rejects.toThrow("wspólny");
  expect((await skills.get(id, OLA)).content).toBe("x");
  await skills.set(id, { ...all, shared: false }, BOSS);
  expect((await skills.for("writing", JAN.id)).chosen).toHaveLength(0);
  expect(await skills.publish(id, 1, text("y"), OLA)).toBe(2);
});

test("shared skills go first, and one person's skills do not take the place of another's", async () => {
  const { skills } = await emptyStore();
  const own = { enabled: true, shared: false, agents: ["writing" as const] };
  for (let i = 0; i < MAX_ACTIVE; i++) await skills.create(text("x", `Własny ${i}`), own, OLA);
  await expect(skills.create(text("x"), own, OLA)).rejects.toThrow("Wyłącz któryś");
  await skills.create(text("x"), own, JAN);
  const shared = await skills.create(text("x", "Zasada firmy"), { ...own, shared: true }, BOSS);
  const { chosen, left } = await skills.for("writing", OLA.id);
  expect(chosen[0]!.id).toBe(shared);
  expect([chosen.length, left.length]).toEqual([MAX_ACTIVE, 1]);
});

test("skills written at the same moment get their own ids and stay under the limit", async () => {
  const { skills } = await emptyStore();
  const own = { enabled: true, shared: false, agents: ["writing" as const] };
  const made = await Promise.allSettled(Array.from({ length: MAX_ACTIVE + 4 }, () => skills.create(text("x"), own, OLA)));
  const ids = made.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  expect([ids.length, new Set(ids).size]).toEqual([MAX_ACTIVE, MAX_ACTIVE]);
  const edits = await Promise.allSettled([1, 2, 3].map(() => skills.publish(ids[0]!, 1, text("y"), OLA)));
  expect(edits.filter((r) => r.status === "fulfilled")).toHaveLength(1);
});
