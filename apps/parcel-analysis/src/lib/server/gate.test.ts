import { afterAll, afterEach, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { inLanguage } from "language/server";
import type { ModelCall } from "../agent/model";
import * as sources from "../sources/pictures";
import { asExport, asTask, Busy, inTurn, shared } from "./gate";
import { asPerson } from "./owner";
import { emptyStore } from "@/testing/store";
import { NAMES_OF_ALL, NAMES_OF_ONE, plantPictures } from "./pictures";

const [TASKS_OF_ONE, CALLS_OF_ONE, CALLS_OF_ALL] = [6, 4, 8];
const holder = globalThis as { parcelGate?: unknown; plantSearch?: unknown; parcelStore?: unknown };
const before = Object.fromEntries(["MODEL", "COMMAND_MODEL", "MAX_PER_PERSON", "MAX_PEOPLE", "MAX_CALLS_PER_PERSON", "MAX_MODEL_CALLS", "MAX_SMALL_CALLS"].map((name) => [name, process.env[name]]));
beforeAll(async () => { holder.parcelStore = await emptyStore(); });
afterAll(() => { delete holder.parcelStore; });
beforeEach(() => { delete holder.parcelGate; delete holder.plantSearch; });
afterEach(() => {
  delete holder.plantSearch;
  for (const [name, value] of Object.entries(before)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

function held() {
  let open = () => {};
  const until = new Promise<void>((done) => { open = done; });
  return { until, open };
}
const settled = () => Bun.sleep(5);

test("a person with too many tasks gets a clear refusal, another person does not, and room comes back", async () => {
  const { until, open } = held();
  const ola = Array.from({ length: TASKS_OF_ONE }, () => asPerson("ola", () => asTask(() => until)));
  const more = (person: string) => asPerson(person, () => asTask(async () => "done"));
  const refused = await more("ola").catch((e: unknown) => e as Error);
  expect(refused).toBeInstanceOf(Busy);
  expect((refused as Error).message).toContain("Poczekaj");
  expect(((await inLanguage("en", () => more("ola")).catch((e: unknown) => e)) as Error).message).toContain("Wait until");
  expect(await more("jan")).toBe("done");
  open();
  await Promise.all(ola);
  expect(await more("ola")).toBe("done");
});

test("one answer is one task, however many parts it has, also when a part fails", async () => {
  for (let i = 0; i < TASKS_OF_ONE * 2; i++)
    await asPerson("ola", () => asTask(() => Promise.all(Array.from({ length: 10 }, () => asTask(async () => { throw new Error("x"); }))))).catch(() => {});
  expect(await asPerson("ola", () => asTask(async () => "done"))).toBe("done");
});

test("calls to the model wait for their turn, and one person does not take all of them", async () => {
  const { until, open } = held();
  let [now, most] = [0, 0];
  const asked: string[] = [];
  const call = (async ({ prompt }: { prompt: string }) => {
    asked.push(prompt);
    most = Math.max(most, ++now);
    await until;
    now--;
    return { value: prompt, usage: { input: 0, output: 0 } };
  }) as unknown as ModelCall;
  const ask = (person: string, signal?: AbortSignal) => asPerson(person, () => inTurn(call)({ system: "", prompt: person, schema: undefined as never, signal }));
  const stop = new AbortController();
  const all = Array.from({ length: 10 }, () => ask("ola"));
  const given = ask("ola", stop.signal).catch((e: unknown) => e);
  await settled();
  expect(asked).toHaveLength(CALLS_OF_ONE);
  all.push(...["jan", "ewa", "iga"].flatMap((p) => [ask(p), ask(p)]));
  await settled();
  expect(asked).toHaveLength(CALLS_OF_ALL);
  expect(asked.filter((p) => p !== "ola")).toHaveLength(CALLS_OF_ALL - CALLS_OF_ONE);
  stop.abort(new Error("closed"));
  expect(await given).toMatchObject({ message: "closed" });
  open();
  expect(await Promise.all(all)).toHaveLength(16);
  expect([most, asked.length]).toEqual([CALLS_OF_ALL, 16]);
});

test("the same work runs once at a time, and after a failure it can be tried again", async () => {
  let runs = 0;
  const work = async () => { runs++; await settled(); if (runs === 1) throw new Error("x"); return runs; };
  const first = await Promise.allSettled([shared("a", work), shared("a", work)]);
  expect(first.map((r) => r.status)).toEqual(["rejected", "rejected"]);
  expect(await Promise.all([shared("a", work), shared("a", work)])).toEqual([2, 2]);
});

test("the search for pictures takes a limited number of names from one person and in all, and the rest is asked for again", async () => {
  Object.assign(process.env, { MODEL: "google:none", COMMAND_MODEL: "fake:demo" });
  const { until, open } = held();
  const find = spyOn(sources, "findPictures").mockImplementation(() => until);
  const names = (of: string, count: number) => Array.from({ length: count }, (_, i) => `${of} ${i}`);
  const queue = () => (holder.plantSearch as { running: Map<string, { asked: number }>; without: Map<string, number>; last: Promise<void> });
  try {
    for (let i = 0; i < 4; i++) expect((await asPerson("ola", () => plantPictures(names(`o${i}`, 50)))).pending).toHaveLength(50);
    expect(queue().running.size).toBe(NAMES_OF_ONE);
    for (const person of ["a", "b", "c", "d", "e"]) await asPerson(person, () => plantPictures(names(person, 100)));
    expect(queue().running.size).toBe(NAMES_OF_ALL);
    open();
    await queue().last;
    expect([queue().running.size, queue().without.size]).toEqual([0, NAMES_OF_ALL]);
    for (const name of queue().without.keys()) queue().without.set(name, 0);
    await asPerson("ola", () => plantPictures([]));
    expect(queue().without.size).toBe(0);
  } finally {
    find.mockRestore();
  }
});

const waitingCall = (until: Promise<void>, asked: string[]) => (async ({ prompt }: { prompt: string }) => {
  asked.push(prompt);
  await until;
  return { value: prompt, usage: { input: 0, output: 0 } };
}) as unknown as ModelCall;
const request = (prompt: string) => ({ system: "", prompt, schema: undefined as never });

test("a short question does not wait behind layouts, and has a limit of its own", async () => {
  const { until, open } = held();
  const asked: string[] = [];
  const call = waitingCall(until, asked);
  const layouts = ["a", "b", "c"].flatMap((p) => Array.from({ length: 4 }, () => asPerson(p, () => inTurn(call)(request("large")))));
  const questions = ["a", "b", "c"].flatMap((p) => Array.from({ length: 4 }, () => asPerson(p, () => inTurn(call, "small")(request("small")))));
  await settled();
  expect([asked.filter((a) => a === "large").length, asked.filter((a) => a === "small").length]).toEqual([8, 4]);
  open();
  await Promise.all([...layouts, ...questions]);
  expect(asked).toHaveLength(24);
});

test("the limits are settings, a wrong one is ignored, and too many people are refused", async () => {
  Object.assign(process.env, { MAX_PER_PERSON: "1", MAX_PEOPLE: "2", MAX_CALLS_PER_PERSON: "1", MAX_MODEL_CALLS: "0" });
  const { until, open } = held();
  const asked: string[] = [];
  const task = (person: string) => asPerson(person, () => asTask(() => Promise.all([1, 2].map(() => inTurn(waitingCall(until, asked))(request(person))))));
  const working = [task("ola"), task("jan")];
  await expect(task("ola")).rejects.toThrow("Twoimi zadaniami");
  await expect(task("ewa")).rejects.toThrow("zbyt wiele osób");
  await settled();
  expect(asked).toEqual(["ola", "jan"]);
  open();
  await Promise.all(working);
  expect(await asPerson("ewa", () => asTask(async () => "done"))).toBe("done");
});

test("a task says when all of it waits for a model, and when it goes on", async () => {
  Object.assign(process.env, { MAX_MODEL_CALLS: "1" });
  const { until, open } = held();
  const heard: boolean[] = [];
  const other = asPerson("jan", () => inTurn(waitingCall(until, []))(request("x")));
  const mine = asPerson("ola", () => asTask(() => Promise.all([1, 2].map(() => inTurn(waitingCall(Promise.resolve(), []))(request("y")))), (waits) => heard.push(waits)));
  await settled();
  expect(heard).toEqual([true]);
  open();
  await Promise.all([other, mine]);
  expect(heard.at(-1)).toBe(false);
});

test("names of plants that nobody asks about any more are not looked for", async () => {
  Object.assign(process.env, { MODEL: "google:none", COMMAND_MODEL: "fake:demo" });
  const { until, open } = held();
  const looked: string[] = [];
  const find = spyOn(sources, "findPictures").mockImplementation((async (names: string[]) => { looked.push(...names); await until; }) as never);
  try {
    await asPerson("ola", () => plantPictures(["pierwsza"]));
    await asPerson("ola", () => plantPictures(["porzucona"]));
    await asPerson("ola", () => plantPictures(["czekana"]));
    const { running, last } = holder.plantSearch as { running: Map<string, { asked: number }>; last: Promise<void> };
    running.get("porzucona")!.asked -= 60_000;
    running.get("czekana")!.asked -= 60_000;
    await asPerson("jan", () => plantPictures(["czekana"]));
    open();
    await last;
    expect(looked).toEqual(["pierwsza", "czekana"]);
    expect(running.size).toBe(0);
  } finally {
    find.mockRestore();
  }
});

test("files to download take no place of the people who work with the agent", async () => {
  process.env.MAX_PEOPLE = "1";
  const { until, open } = held();
  const file = asPerson("ola", () => asExport(() => until));
  expect(await asPerson("jan", () => asTask(async () => "done"))).toBe("done");
  const task = asPerson("jan", () => asTask(() => until));
  expect(await asPerson("eva", () => asExport(async () => "file"))).toBe("file");
  open();
  await Promise.all([file, task]);
});
