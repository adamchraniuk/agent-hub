import { expect, test } from "bun:test";
import type { ProjectPatch } from "@/lib/project";
import { Refused } from "./api";
import { saveQueue } from "./saveQueue";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
function setup() {
  const calls: { id: string; patch: ProjectPatch; version: string; ok: (version: string) => void; fail: (e: Error) => void }[] = [];
  const unsaved: string[] = [];
  const outdated: string[] = [];
  const queue = saveQueue({
    send: (id, patch, version) => new Promise((ok, fail) => calls.push({ id, patch, version, ok: (v) => ok({ version: v }), fail })),
    onUnsaved: (reason) => unsaved.push(reason), onOutdated: (id) => outdated.push(id), offline: () => "offline", delay: 1, again: 20,
  });
  return { queue, calls, unsaved, outdated };
}

test("an older change that failed does not write over a newer one", async () => {
  const { queue, calls, unsaved } = setup();
  queue.add("P", { skillReason: "older", zoneSymbol: "1MN" });
  await wait(5);
  queue.add("P", { skillReason: "newer" });
  await wait(5);
  expect(calls).toHaveLength(1);
  calls[0]!.fail(new Refused("away", 500));
  await wait(10);
  expect(calls).toHaveLength(2);
  expect(calls[1]!.patch).toEqual({ skillReason: "newer", zoneSymbol: "1MN" });
  expect(queue.failed()).toBe(true);
  calls[1]!.ok("v2");
  await wait(40);
  expect(calls).toHaveLength(2);
  expect(unsaved.at(-1)).toBe("");
  expect(queue.version("P")).toBe("v2");
});

test("a change made while another is sent is known as not sent, and uses the new version", async () => {
  const { queue, calls } = setup();
  queue.add("P", { skillReason: "a" });
  await wait(5);
  queue.add("P", { zoneSymbol: "2U" });
  expect(queue.unsent("P")).toEqual({ skillReason: "a", zoneSymbol: "2U" });
  calls[0]!.ok("v1");
  await wait(5);
  expect(calls[1]).toMatchObject({ patch: { zoneSymbol: "2U" }, version: "v1" });
  calls[1]!.ok("v2");
  await queue.flush();
  expect(queue.unsent("P")).toBeNull();
  expect(queue.count("P")).toBe(2);
});

test("changes of two plots are both sent", async () => {
  const { queue, calls } = setup();
  queue.add("P", { skillReason: "p" });
  queue.add("R", { skillReason: "r" });
  const done = queue.flush();
  await wait(1);
  calls[0]!.ok("1");
  await wait(1);
  calls[1]!.ok("1");
  await done;
  expect(calls.map((c) => c.id)).toEqual(["P", "R"]);
});

test("a refused change waits for the next one, and an outdated one is dropped", async () => {
  const { queue, calls, outdated } = setup();
  queue.add("P", { skillReason: "too long" });
  await wait(5);
  calls[0]!.fail(new Refused("too long", 400));
  await wait(40);
  expect(calls).toHaveLength(1);
  queue.add("P", { skillReason: "short" });
  await wait(5);
  calls[1]!.fail(new Refused("changed", 412));
  await wait(5);
  expect(outdated).toEqual(["P"]);
  expect(queue.unsent("P")).toBeNull();
  expect(queue.failed()).toBe(false);
});

test("a save counts as one only when the server has taken a change of the person", async () => {
  let saved = 0;
  const answers: (() => Promise<{ version: string }>)[] = [async () => { throw new Refused("too long", 400); }, async () => { throw new Refused("changed", 412); }, async () => ({ version: "v2" })];
  const queue = saveQueue({ send: () => answers.shift()!(), onUnsaved: () => {}, onSaved: () => saved++, onOutdated: () => {}, offline: () => "offline", delay: 1_000 });
  queue.accepted("P", "opened");
  for (const now of [0, 0, 1]) {
    queue.add("P", { skillReason: "a" });
    await queue.flush();
    expect(saved).toBe(now);
  }
  await queue.flush();
  expect(saved).toBe(1);
});
