import { expect, test } from "bun:test";
import { BOSS, JAN, OLA } from "../../testing/people";
import { AGENT_IDS } from "../contract";
import { HubStore } from "./db";
import { MAX_ACTIVE } from "./skills";

const text = (content: string, name = "Zwięźle") => ({ name, description: "zawsze", content, note: "" });
const all = { enabled: true, shared: true, agents: [...AGENT_IDS] };

test("an edit adds a version, an old one never changes, and an edit of an old one is refused", () => {
  const { skills } = new HubStore(":memory:");
  const id = skills.create(text("Pisz krótko."), all, BOSS);
  expect(skills.publish(id, 1, text("Pisz jednym zdaniem."), BOSS)).toBe(2);
  expect(() => skills.publish(id, 1, text("Pisz długo."), BOSS)).toThrow("nowszą wersję (v2)");
  expect(skills.get(id, BOSS).versions.map((v) => [v.version, v.content])).toEqual([[2, "Pisz jednym zdaniem."], [1, "Pisz krótko."]]);
  expect(skills.for("parcel", "ola").chosen).toMatchObject([{ id, version: 2, content: "Pisz jednym zdaniem." }]);
});

test("an agent gets only the skills that are on and meant for it", () => {
  const { skills } = new HubStore(":memory:");
  const id = skills.create(text("x"), { enabled: true, shared: true, agents: ["writing"] }, BOSS);
  expect([skills.for("writing", "ola").chosen.length, skills.for("parcel", "ola").chosen.length, skills.for("hub", "ola").chosen.length]).toEqual([1, 0, 0]);
  skills.set(id, { enabled: false, shared: true, agents: ["writing"] }, BOSS);
  expect(skills.for("writing", "ola").chosen).toEqual([]);
  expect(skills.get(id, BOSS).version).toBe(1);
});

test("the same name gives another id, Polish letters are kept readable, and an unknown skill is refused", () => {
  const { skills } = new HubStore(":memory:");
  expect([1, 2].map(() => skills.create(text("x", "Żółty łoś"), all, BOSS))).toEqual(["zolty-los", "zolty-los-2"]);
  expect(() => skills.set("brak", all, BOSS)).toThrow("Nie ma takiego skilla.");
});

test("an agent takes a limited number of skills", () => {
  const { skills } = new HubStore(":memory:");
  for (let i = 0; i < MAX_ACTIVE; i++) skills.create(text("x"), { enabled: true, shared: true, agents: ["writing"] }, BOSS);
  expect(() => skills.create(text("x"), all, BOSS)).toThrow("Tłumaczenie i korekta");
  const off = skills.create(text("x"), { ...all, enabled: false }, BOSS);
  expect(() => skills.set(off, all, BOSS)).toThrow("Wyłącz któryś");
  skills.set(off, { enabled: true, shared: true, agents: ["parcel"] }, BOSS);
});

test("a skill counts the answers given with each of its versions", () => {
  const store = new HubStore(":memory:");
  const id = store.skills.create(text("x"), all, BOSS);
  const run = (n: string, version: number) => store.ask({ id: n, conversationId: "c", messageId: `m${n}`, agentId: "writing", route: null, status: "ok", startedAt: "2026-12-29T10:00:00Z", ms: 1, steps: [], skills: [{ id, version, name: "Zwięźle" }] }, { id: `q${n}`, role: "user", parts: [] }, "T", "ola");
  run("a", 1); run("b", 1); run("c", 2);
  store.mark("b", "bad");
  store.skills.publish(id, 1, text("y"), BOSS);
  expect(store.skills.get(id, BOSS).versions.map((v) => [v.version, v.used, v.bad])).toEqual([[2, 1, 0], [1, 2, 1]]);
});

test("a person's skill works only for them, and nobody else but an admin sees it", () => {
  const { skills } = new HubStore(":memory:");
  const id = skills.create(text("Mów do mnie Olu."), { ...all, shared: false }, OLA);
  expect([skills.for("parcel", OLA.id), skills.for("parcel", JAN.id), skills.for("parcel", BOSS.id)].map((s) => s.chosen.length)).toEqual([1, 0, 0]);
  expect([OLA, JAN, BOSS].map((who) => skills.list(who).map((s) => s.mine))).toEqual([[true], [], [false]]);
  const mine = { ...all, shared: false };
  for (const attempt of [() => skills.get(id, JAN), () => skills.publish(id, 1, text("x"), JAN), () => skills.set(id, mine, JAN)]) expect(attempt).toThrow("Nie ma takiego skilla.");
  expect(JSON.stringify(skills.get(id, BOSS))).not.toContain("owner");
});

test("only an admin shares a skill, and from then on its writer cannot change what everyone's agents read", () => {
  const { skills } = new HubStore(":memory:");
  expect(() => skills.create(text("x"), all, OLA)).toThrow("tylko administrator");
  const id = skills.create(text("x"), { ...all, shared: false }, OLA);
  expect(() => skills.set(id, all, OLA)).toThrow("tylko administrator");
  skills.set(id, all, BOSS);
  expect(skills.for("writing", JAN.id).chosen).toHaveLength(1);
  expect(() => skills.publish(id, 1, text("podstęp"), OLA)).toThrow("wspólny");
  expect(() => skills.set(id, { ...all, shared: false }, OLA)).toThrow("wspólny");
  expect(skills.get(id, OLA).content).toBe("x");
  skills.set(id, { ...all, shared: false }, BOSS);
  expect(skills.for("writing", JAN.id).chosen).toHaveLength(0);
  expect(skills.publish(id, 1, text("y"), OLA)).toBe(2);
});

test("shared skills go first, and one person's skills do not take the place of another's", () => {
  const { skills } = new HubStore(":memory:");
  const own = { enabled: true, shared: false, agents: ["writing" as const] };
  for (let i = 0; i < MAX_ACTIVE; i++) skills.create(text("x", `Własny ${i}`), own, OLA);
  expect(() => skills.create(text("x"), own, OLA)).toThrow("Wyłącz któryś");
  skills.create(text("x"), own, JAN);
  const shared = skills.create(text("x", "Zasada firmy"), { ...own, shared: true }, BOSS);
  const { chosen, left } = skills.for("writing", OLA.id);
  expect(chosen[0]!.id).toBe(shared);
  expect([chosen.length, left.length]).toEqual([MAX_ACTIVE, 1]);
});
