import { afterAll, expect, test } from "bun:test";
import { openDatabase } from "database";
import { testDatabase } from "database/testing";
import { openAuditLog } from "./index";

const url = await testDatabase();
const log = openAuditLog("invoices", url);
const raw = openDatabase({ schema: "audit", migrations: [], url });
const other = openDatabase({ schema: "other", migrations: ["CREATE TABLE things (id TEXT)"], url });
afterAll(() => Promise.all([log.close(), raw.close(), other.close()]));

const ola = { id: "ola", name: "Ola", role: "user" };
const guest = { id: "g1", name: "Gość", role: "guest" };

test("each thing has a row of its own, with who did it, and a guest has no name", async () => {
  await log.write({ event: "approved", who: ola, things: ["a", "b"] });
  await log.write({ event: "csv-taken", who: { ...guest, viaHub: true } });
  await log.write({ event: "approved", who: ola, things: [] });
  expect(await log.list()).toMatchObject([
    { event: "csv-taken", person: "g1", name: null, role: "guest", viaHub: true, thing: null, app: "invoices", failed: false },
    { event: "approved", person: "ola", name: "Ola", thing: "b" },
    { event: "approved", person: "ola", name: "Ola", thing: "a", viaHub: false },
  ]);
});

test("an event goes back together with the change that did not happen", async () => {
  const before = (await log.list()).length;
  await expect(other.together(async (on) => {
    await on.run("INSERT INTO things VALUES ('x')");
    await log.write({ event: "corrected", who: ola, things: ["x"] }, on);
    throw new Error("no");
  })).rejects.toThrow("no");
  expect(await log.list()).toHaveLength(before);
  await other.together(async (on) => { await log.write({ event: "corrected", who: ola, things: ["x"] }, on); });
  expect((await log.list())[0]).toMatchObject({ event: "corrected", thing: "x" });
});

test("looking again at the same thing is one event, for each person", async () => {
  const look = (who: typeof ola, thing: string) => log.writeOnce({ event: "pages-seen", who, things: [thing] });
  for (const [who, thing] of [[ola, "a"], [ola, "a"], [guest, "a"], [ola, "b"]] as const) await look(who, thing);
  expect((await log.list({ event: "pages-seen" })).map(({ person, thing }) => [person, thing])).toEqual([["ola", "b"], ["g1", "a"], ["ola", "a"]]);
});

test("nobody changes or removes an event, and only old ones are cleaned", async () => {
  const count = async () => (await raw.one<{ n: number }>("SELECT count(*) AS n FROM events"))!.n;
  const all = await count();
  await expect(raw.run("UPDATE events SET person = 'eva'")).rejects.toThrow("only added");
  await expect(raw.run("DELETE FROM events")).rejects.toThrow("only added");
  await expect(raw.run("TRUNCATE events")).rejects.toThrow("only added");
  await raw.run("INSERT INTO events (at, app, event, via_hub, failed) VALUES (now() - INTERVAL '13 months', 'auth', 'signed-in', false, false)");
  expect(await count()).toBe(all + 1);
  const later = openAuditLog("auth", url);
  await later.write({ event: "signed-in", who: ola });
  await later.close();
  expect(await count()).toBe(all + 1);
});

test("the list can be narrowed to a person, an event, a day and what is older", async () => {
  expect((await log.list({ person: "g1" })).every(({ person }) => person === "g1")).toBe(true);
  const all = await log.list();
  expect(await log.list({ before: all[1]!.id })).toEqual(all.slice(2));
  const today = new Date().toISOString().slice(0, 10);
  expect(await log.list({ day: today })).toEqual(all);
  expect(await log.list({ day: "2020-01-01" })).toEqual([]);
  expect(await log.people()).toEqual([{ id: "ola", name: "Ola" }]);
});
