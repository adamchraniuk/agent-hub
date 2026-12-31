import { expect, test } from "bun:test";
import { split, type Tab } from "./tabs";

const tab = (id: string, at: number): Tab => ({ kind: "chat", id, at });
const ids = (tabs: Tab[]) => tabs.map((one) => one.id).join("");

test("the tabs seen last stay in sight, in the order in which they were opened", () => {
  const tabs = [tab("a", 9), tab("b", 1), tab("c", 5), tab("d", 7)];
  const { shown, rest } = split(tabs, 2);
  expect([ids(shown), ids(rest)]).toEqual(["ad", "bc"]);
  expect(ids(split(tabs, 4).shown)).toBe("abcd");
  expect(ids(split(tabs, 0).rest)).toBe("abcd");
});
