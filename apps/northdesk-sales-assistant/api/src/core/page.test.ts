import { expect, test } from "bun:test";
import { newestFirst } from "./page.ts";

const at = (item: { id: string; day: string }) => ({ at: item.day, id: item.id });
const items = [
  { id: "a", day: "2026-01-01" },
  { id: "c", day: "2026-01-02" },
  { id: "b~1", day: "2026-01-02" },
  { id: "d", day: "2026-01-03" },
];

test("pages go from the newest to the oldest and hold everything once, also what happened at the same moment", () => {
  const ids: string[][] = [];
  for (let after: string | undefined, more = true; more; ) {
    const page = newestFirst(items, at, { limit: 1, after });
    ids.push(page.items.map((item) => item.id));
    after = page.next;
    more = after !== undefined;
  }
  expect(ids).toEqual([["d"], ["c"], ["b~1"], ["a"]]);
  expect(newestFirst(items, at, { limit: 4 }).next).toBeUndefined();
  expect(newestFirst([], at, { limit: 4 })).toEqual({ items: [] });
});
