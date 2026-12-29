import { afterEach, expect, spyOn, test } from "bun:test";
import type { Auth } from "auth-client";
import { z } from "zod";
import { POST } from "@/app/api/agent/chat/route";
import { POST as readNeedsRoute } from "@/app/api/needs/route";
import * as fake from "@/testing/fakeModel";
import { signedOut } from "@/testing/people";
import { forPerson, gated } from "./places";

const holder = globalThis as { pcAuth?: Auth };
const named = () => { holder.pcAuth = { require: async (headers: Headers) => ({ id: headers.get("x-person"), role: "user", name: "", guests: [], viaHub: false }) } as unknown as Auth; };
afterEach(signedOut);

process.env.MODEL = "fake:demo";
const BUSY = "Agent już pracuje. Poczekaj, aż skończy.";
const request = (person: string, body: unknown, signal?: AbortSignal) => new Request("http://127.0.0.1/api", { method: "POST", signal, headers: { "content-type": "application/json", "x-person": person }, body: JSON.stringify(body) });
const errorsIn = (stream: string) => stream.split("\n\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6))).filter((c) => c.type === "error").map((c) => c.errorText);
const chat = async (person: string) => errorsIn(await (await POST(request(person, { text: "Komputer do gier, do 20000 zł", last: null }))).text());

const until = async (done: () => boolean) => { while (!done()) await Bun.sleep(1); };
const waitingCalls = () => (globalThis as unknown as Record<symbol, { waiting: Set<unknown> }>)[Symbol.for("agent-models.places.pc-builder")]!.waiting.size;

/** The model answers only after `open`. */
function heldModel() {
  const plain = fake.fakeCall;
  let asking = 0;
  const held = Promise.withResolvers<void>();
  const agent = spyOn(fake, "fakeCall").mockImplementation((async (asked: Parameters<typeof plain>[0]) => { asking++; await held.promise; return plain(asked); }) as never);
  return { open: held.resolve, asking: () => asking, [Symbol.dispose]: () => agent.mockRestore() };
}

test("many people work at once, and only a second request of the same person is refused", async () => {
  named();
  using model = heldModel();
  const people = ["a", "b", "c", "d"].map(chat);
  await until(() => model.asking() === 2 && waitingCalls() === 2);
  expect(await chat("a")).toEqual([BUSY]);
  const second = await readNeedsRoute(request("b", { text: "Komputer do gier" }));
  expect([second.status, await second.json()]).toEqual([429, { error: BUSY }]);
  model.open();
  expect(await Promise.all(people)).toEqual([[], [], [], []]);
  expect(await chat("a")).toEqual([]);
});

test("somebody who leaves while waiting gives the place back at once", async () => {
  named();
  using model = heldModel();
  const others = ["a", "b"].map(chat);
  await until(() => model.asking() === 2);
  const left = new AbortController();
  const waiting = readNeedsRoute(request("c", { text: "Komputer do gier" }, left.signal));
  await until(() => waitingCalls() === 1);
  const log = spyOn(console, "error").mockImplementation(() => {});
  left.abort();
  await waiting;
  expect(waitingCalls()).toBe(0);
  log.mockRestore();
  const again = chat("c");
  await until(() => waitingCalls() === 1);
  model.open();
  expect([await again, ...(await Promise.all(others))]).toEqual([[], [], []]);
});

test("a waiting call that is given up never reaches the model, and the next one moves up", async () => {
  const held = Promise.withResolvers<void>();
  const seen: string[] = [];
  const call = gated(async ({ prompt }) => { seen.push(prompt); await held.promise; return prompt as never; });
  const ask = (prompt: string, signal?: AbortSignal) => call({ system: "", prompt, schema: z.any(), signal });
  const left = new AbortController();
  const running = [ask("1"), ask("2")];
  const gone = ask("gone", left.signal).catch((e: Error) => e.name);
  const next = ask("3");
  left.abort();
  expect(await gone).toBe("AbortError");
  held.resolve();
  await Promise.all([...running, next]);
  expect(seen).toEqual(["1", "2", "3"]);
});

test("the line of people has an end, and says so", async () => {
  const held = Promise.withResolvers<void>();
  const people = Array.from({ length: 10 }, (_, i) => forPerson(`p${i}`, () => held.promise));
  await expect(forPerson("late", async () => {})).rejects.toThrow("kolejka jest pełna");
  held.resolve();
  await Promise.all(people);
  await forPerson("late", async () => {});
});
