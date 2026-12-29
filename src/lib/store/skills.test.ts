import { expect, test } from "bun:test";
import { AGENT_IDS } from "../contract";
import { HubStore } from "./db";
import { MAX_ACTIVE } from "./skills";

const text = (content: string, name = "Zwięźle") => ({ name, description: "zawsze", content, note: "" });
const all = { enabled: true, agents: [...AGENT_IDS] };

test("an edit adds a version, an old one never changes, and an edit of an old one is refused", () => {
  const { skills } = new HubStore(":memory:");
  const id = skills.create(text("Pisz krótko."), all);
  expect(skills.publish(id, 1, text("Pisz jednym zdaniem."))).toBe(2);
  expect(() => skills.publish(id, 1, text("Pisz długo."))).toThrow("nowszą wersję (v2)");
  expect(skills.get(id).versions.map((v) => [v.version, v.content])).toEqual([[2, "Pisz jednym zdaniem."], [1, "Pisz krótko."]]);
  expect(skills.for("parcel")).toMatchObject([{ id, version: 2, content: "Pisz jednym zdaniem." }]);
});

test("an agent gets only the skills that are on and meant for it", () => {
  const { skills } = new HubStore(":memory:");
  const id = skills.create(text("x"), { enabled: true, agents: ["writing"] });
  expect([skills.for("writing").length, skills.for("parcel").length, skills.for("hub").length]).toEqual([1, 0, 0]);
  skills.set(id, { enabled: false, agents: ["writing"] });
  expect(skills.for("writing")).toEqual([]);
  expect(skills.get(id).version).toBe(1);
});

test("the same name gives another id, Polish letters are kept readable, and an unknown skill is refused", () => {
  const { skills } = new HubStore(":memory:");
  expect([1, 2].map(() => skills.create(text("x", "Żółty łoś"), all))).toEqual(["zolty-los", "zolty-los-2"]);
  expect(() => skills.set("brak", all)).toThrow("Nie ma takiego skilla.");
});

test("an agent takes a limited number of skills", () => {
  const { skills } = new HubStore(":memory:");
  for (let i = 0; i < MAX_ACTIVE; i++) skills.create(text("x"), { enabled: true, agents: ["writing"] });
  expect(() => skills.create(text("x"), all)).toThrow("Tłumaczenie i korekta");
  const off = skills.create(text("x"), { ...all, enabled: false });
  expect(() => skills.set(off, all)).toThrow("Wyłącz któryś");
  skills.set(off, { enabled: true, agents: ["parcel"] });
});

test("a skill counts the answers given with each of its versions", () => {
  const store = new HubStore(":memory:");
  const id = store.skills.create(text("x"), all);
  const run = (n: string, version: number) => store.ask({ id: n, conversationId: "c", messageId: `m${n}`, agentId: "writing", route: null, status: "ok", startedAt: "2026-12-29T10:00:00Z", ms: 1, steps: [], skills: [{ id, version, name: "Zwięźle" }] }, { id: `q${n}`, role: "user", parts: [] }, "T");
  run("a", 1); run("b", 1); run("c", 2);
  store.mark("b", "bad");
  store.skills.publish(id, 1, text("y"));
  expect(store.skills.get(id).versions.map((v) => [v.version, v.used, v.bad])).toEqual([[2, 1, 0], [1, 2, 1]]);
});
