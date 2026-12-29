import { expect, test } from "bun:test";
import type { Page } from "../../shared/types.ts";
import { showFirst, showMore } from "../src/paging.ts";

const page = (ids: string, next?: string): Page<{ id: string }> => ({ items: [...ids].map((id) => ({ id })), next });
const ids = (list: Page<{ id: string }>) => [list.items.map((item) => item.id).join(""), list.next];

test("show more adds the next page until there is none, and two clicks add it once", async () => {
  const list = page("fe", "e");
  const load = async (after: string) => (after === "e" ? page("dc", "c") : page("b"));
  await Promise.all([showMore(list, load), showMore(list, load)]);
  expect(ids(list)).toEqual(["fedc", "c"]);
  await showMore(list, load);
  expect(ids(list)).toEqual(["fedcb", undefined]);
  await showMore(list, load);
  expect(ids(list)).toEqual(["fedcb", undefined]);
});

test("the first page loaded again keeps the older ones, unless something between them would be missing", () => {
  const list = page("fedc", "c");
  showFirst(list, page("gf", "f"));
  expect(ids(list)).toEqual(["gfedc", "c"]);
  showFirst(list, page("zy", "y"));
  expect(ids(list)).toEqual(["zy", "y"]);
  showFirst(list, page("a"));
  expect(ids(list)).toEqual(["a", undefined]);
});
