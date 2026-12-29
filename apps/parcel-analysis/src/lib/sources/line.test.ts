import { expect, test } from "bun:test";
import { line, LineFull } from "./line";

test("a few works run for one name and in all, the rest wait in turn, a failure frees its place, and a full line refuses", async () => {
  const inLine = line(2, 3, 16);
  const running: string[] = [];
  let [mostA, most] = [0, 0];
  const work = (name: string, i: number) => inLine(name, async () => {
    running.push(name);
    mostA = Math.max(mostA, running.filter((r) => r === "a").length);
    most = Math.max(most, running.length);
    await Bun.sleep(2);
    running.splice(running.indexOf(name), 1);
    if (i % 5 === 0) throw new Error("x");
    return i;
  });
  const all = await Promise.allSettled(Array.from({ length: 30 }, (_, i) => work(i % 3 ? "a" : "b", i)));
  expect([mostA, most]).toEqual([2, 3]);
  const refused = all.filter((r) => r.status === "rejected" && r.reason instanceof LineFull);
  expect(refused.length).toBeGreaterThan(0);
  expect(await work("a", 1)).toBe(1);
});
