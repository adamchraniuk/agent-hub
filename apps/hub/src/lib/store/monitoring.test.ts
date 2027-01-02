import { expect, test } from "bun:test";
import type { RunRecord } from "../contract";
import { emptyStore, hubDatabase } from "../../testing/store";

const NOW = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
let count = 0;

async function setup() {
  const store = await emptyStore();
  const add = async (rest: Partial<RunRecord>) => {
    const id = `r${++count}`;
    await store.ask({ id, conversationId: id, messageId: `a${id}`, agentId: "parcel", route: { decision: "handoff", agentId: "parcel", by: "model", reason: "", ms: 100 }, status: "ok", startedAt: iso(NOW), ms: 1000, steps: [], ...rest }, { id: `q${id}`, role: "user", parts: [{ type: "text", text: "Tajne" }] }, "Tajne", "ola");
    return id;
  };
  return { store, add };
}

test("work at hand is counted for each agent and state, with the age of the oldest", async () => {
  const { store, add } = await setup();
  await add({ status: "queued", startedAt: iso(NOW - 60_000) });
  await add({ status: "queued", startedAt: iso(NOW - 5000) });
  await add({ status: "running", agentId: "hub" });
  await add({ status: "waiting", agentId: "northdesk" });
  await add({ status: "ok" });
  expect(await store.monitoring.atWork()).toEqual([
    { agentId: "hub", status: "running", count: 1, oldest: iso(NOW) },
    { agentId: "northdesk", status: "waiting", count: 1, oldest: iso(NOW) },
    { agentId: "parcel", status: "queued", count: 2, oldest: iso(NOW - 60_000) },
  ]);
});

test("the log of tasks can show only the errors of the same period that the sums count", async () => {
  const { store, add } = await setup();
  const old = await add({ status: "error", startedAt: iso(NOW - 10 * 24 * 60 * 60_000) });
  const [failed, lost] = [await add({ status: "error" }), await add({ status: "interrupted", agentId: "hub" })];
  await add({ status: "ok" });
  await add({ status: "aborted" });
  const ids = async (asked: Parameters<typeof store.runs>[0]) => (await store.runs(asked)).map(({ id }) => id).sort();
  expect(await ids({ wrong: true })).toEqual([old, failed, lost].sort());
  expect(await ids({ wrong: true, period: { days: 7, zone: "Europe/Warsaw" } })).toEqual([failed, lost].sort());
  expect(await ids({ wrong: true, agentId: "hub", period: { days: 30, zone: "UTC" } })).toEqual([lost]);
  const { agents } = await store.monitoring.history(7, "Europe/Warsaw");
  expect(agents.reduce((sum, a) => sum + a.failed + a.interrupted, 0)).toBe(2);
});

test("stopped and interrupted tasks are counted, but do not spoil the times", async () => {
  const { store, add } = await setup();
  const done = (ms: number, waited: number, rest: Partial<RunRecord> = {}) => add({ ms, endedAt: iso(NOW + ms + waited), ...rest });
  await done(1000, 500);
  await done(3000, 2500);
  await done(9000, 0, { status: "error" });
  await add({ status: "aborted", ms: 0, endedAt: iso(NOW + 600_000) });
  await add({ status: "interrupted", ms: 0, endedAt: iso(NOW + 600_000) });
  await add({ status: "running", ms: 0 });
  const { agents } = await store.monitoring.history(30, "UTC");
  expect(JSON.stringify(agents)).not.toContain("Tajne");
  expect(agents).toEqual([{ agentId: "parcel", tasks: 5, failed: 1, stopped: 1, interrupted: 1, typicalMs: 3000, worstMs: 9000, typicalWaitMs: 500, worstWaitMs: 2500 }]);
});

test("a run from before the monitoring has a time of work, but none in the queue", async () => {
  const { store, add } = await setup();
  await add({ ms: 1500 });
  expect((await store.monitoring.history(30, "UTC")).agents).toMatchObject([{ tasks: 1, typicalMs: 1500, typicalWaitMs: null, worstWaitMs: null }]);
});

test("a day begins at midnight of the given time zone, and older days stay out", async () => {
  const { store, add } = await setup();
  const { from } = await store.monitoring.history(1, "Asia/Tokyo");
  const midnight = Date.parse(from);
  expect(new Date(midnight).toLocaleTimeString("en-GB", { timeZone: "Asia/Tokyo" })).toBe("00:00:00");
  await add({ startedAt: iso(midnight) });
  await add({ startedAt: iso(midnight - 1000), status: "error" });
  const day = (ms: number) => new Date(ms).toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
  expect((await store.monitoring.history(1, "Asia/Tokyo")).days).toEqual([{ day: day(midnight), tasks: 1, failed: 0 }]);
  expect((await store.monitoring.history(7, "Asia/Tokyo")).days).toEqual([{ day: day(midnight), tasks: 1, failed: 0 }, { day: day(midnight - 1000), tasks: 1, failed: 1 }]);
});

test("the choice of an agent is counted once, without the clicks on cards", async () => {
  const { store, add } = await setup();
  await add({});
  await add({});
  await add({ route: { decision: "stay", agentId: "parcel", by: "rules-fallback", reason: "", ms: 1 } });
  await add({ decides: true, route: { decision: "stay", agentId: "parcel", by: "rule", reason: "", ms: 0 } });
  await add({ route: null });
  expect((await store.monitoring.history(30, "UTC")).choices).toEqual([{ by: "model", count: 2 }, { by: "rules-fallback", count: 1 }]);
});

test("an ended task keeps the moment of its end", async () => {
  const { store, add } = await setup();
  const id = await add({ status: "running" });
  expect((await store.run(id))!.endedAt).toBeUndefined();
  await store.finish({ ...(await store.run(id))!, status: "ok" }, null);
  expect(Date.parse((await store.run(id))!.endedAt!)).toBeGreaterThanOrEqual(NOW);
  expect(await (await hubDatabase()).one("SELECT status FROM runs WHERE id = $1", [id])).toEqual({ status: "ok" });
});
