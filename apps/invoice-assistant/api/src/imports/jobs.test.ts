import { expect, spyOn, test } from "bun:test";
import { openInvoices, TEST_KEY } from "../testing/app.ts";
import { ksef } from "./ksef.ts";
import type { Source } from "./source.ts";

spyOn(console, "error").mockImplementation(() => {});

/** KSeF whose reading the tests can break. Two programs share it. */
const reads: string[] = [];
let reading: Source["read"] = ksef.read;
const sources = { ksef: { collect: ksef.collect, read: (original, signal) => { reads.push(original.key); return reading(original, signal); } } satisfies Source };

const one = await openInvoices({ sources });
const two = await openInvoices({ sources, database: one.database });
const leaving = await openInvoices({ sources, times: { hold: 60_000 } });
const staying = await openInvoices({ sources, database: leaving.database, times: { look: 500 } });
const shortHold = await openInvoices({ sources, times: { hold: 500 } });

function breaking(work: Source["read"]) {
  reads.length = 0;
  reading = work;
}

test("two programs share the jobs and never take the same one", async () => {
  breaking(async (original, signal) => { await Bun.sleep(5); return ksef.read(original, signal); });
  const people = Array.from({ length: 12 }, (_, at) => one.person(`many-${at}`));
  const asked = await Promise.all(people.map((who) => who.ksef()));
  const done = await Promise.all(people.map((who) => who.settled()));
  expect(done.flat().every(({ state, known }) => state === "done" && !known)).toBe(true);
  expect(reads).toHaveLength(asked.reduce((sum, { fresh }) => sum + fresh, 0));
});

test("a job that fails is tried again, and the person sees only the end", async () => {
  let left = 2;
  breaking(async (original, signal) => { if (left-- > 0) throw new Error("no answer"); return ksef.read(original, signal); });
  const jan = one.person("jan");
  await jan.ksef();
  const all = await jan.settled();
  expect(all.map(({ state, error }) => [state, error])).toEqual(all.map(() => ["done", null]));
  expect(reads).toHaveLength(all.length + 2);
});

test("after three tries a job fails and says so, and the person can start it again", async () => {
  breaking(async () => { throw new Error("password of the database"); });
  const kasia = one.person("kasia");
  const before = (await kasia.list()).invoices.length;
  await kasia.ksef();
  const failed = await kasia.settled();
  expect(reads).toHaveLength(failed.length * 3);
  expect(failed.map(({ state, error }) => [state, error])).toEqual(failed.map(() => ["failed", "Nie udało się odczytać tego dokumentu, mimo trzech prób."]));
  expect((await kasia.list()).invoices).toHaveLength(before);

  breaking(ksef.read);
  await kasia.ask(`imports/${failed[0]!.id}/retry`, "POST");
  expect((await kasia.settled()).map(({ state }) => state)).toEqual(failed.map((_, at) => (at === 0 ? "done" : "failed")));
  expect((await kasia.ksef()).fresh).toBe(0);
  expect((await kasia.settled()).map(({ state }) => state)).toEqual(failed.map(() => "done"));
});

test("a job longer than its hold stays with its program", async () => {
  breaking(async (original, signal) => { await Bun.sleep(1200); return ksef.read(original, signal); });
  const short = await shortHold.person("long").ksef();
  await shortHold.person("long").settled();
  expect(reads).toHaveLength(short.fresh);
});
test("a program that is stopped gives its job back at once", async () => {
  const { promise: stopped, resolve: go } = Promise.withResolvers<void>();
  breaking(async (original, signal) => { await stopped; return ksef.read(original, signal); });
  const iza = leaving.person("iza");
  await iza.ksef();
  while (!reads.length) await Bun.sleep(5);
  await leaving.stop();
  go();
  expect((await staying.person("iza").settled()).map(({ state }) => state)).toEqual((await staying.person("iza").imports()).map(() => "done"));
});

test("a job of an Office that was restored in the meantime adds nothing", async () => {
  const started = Promise.withResolvers<void>();
  const go = Promise.withResolvers<void>();
  breaking(async (original, signal) => { started.resolve(); await go.promise; return ksef.read(original, signal); });
  const marta = one.person("marta");
  const before = await marta.list();
  await marta.ksef();
  await started.promise;
  expect((await marta.imports()).some(({ state }) => state === "reading")).toBe(true);
  await marta.ask("office/restore", "POST");
  go.resolve();
  breaking(ksef.read);
  await one.person("later").ksef();
  await one.person("later").settled();
  expect([await marta.list(), await marta.imports()]).toEqual([before, []]);
});

test("an import survives a program that is killed in the middle", async () => {
  await two.stop();
  // Busy with four jobs, it leaves the rest for the other program.
  const { promise: taken, resolve: go } = Promise.withResolvers<void>();
  breaking(async (original, signal) => { await taken; return ksef.read(original, signal); });
  const program = Bun.spawn(["bun", "--no-env-file", new URL("../testing/stuck.ts", import.meta.url).pathname], {
    env: { ...process.env, DATABASE_URL: one.database, AUTH_URL: one.auth, INVOICES_KEY: TEST_KEY }, stdout: "pipe", stderr: "inherit",
  });
  const output = program.stdout.pipeThrough(new TextDecoderStream()).getReader();
  expect((await output.read()).value).toContain("ready");
  const nora = one.person("nora");
  const { fresh } = await nora.ksef();
  expect((await output.read()).value).toContain("reading");
  program.kill("SIGKILL");
  await program.exited;
  expect(reads.length).toBeLessThan(fresh);
  go();

  const all = await nora.settled();
  expect(all).toHaveLength(fresh);
  expect(all.map(({ state }) => state)).toEqual(all.map(() => "done"));
  expect(new Set(reads).size).toBe(fresh);
});
