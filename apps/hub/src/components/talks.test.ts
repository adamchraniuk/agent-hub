import { expect, test } from "bun:test";
import { byAge, matching, repeated } from "./talks";

test("conversations stand under the days of the calendar, in the order in which they came, without empty groups", () => {
  const now = new Date(2027, 0, 2, 0, 30);
  const at = (...when: [number, number, number, number, number]) => ({ updatedAt: new Date(...when).toISOString() });
  const [midnight, evening, yesterday, week, older] = [at(2027, 0, 2, 0, 0), at(2027, 0, 1, 23, 59), at(2027, 0, 1, 0, 0), at(2026, 11, 26, 0, 0), at(2026, 11, 25, 23, 59)];
  expect(byAge([midnight, evening, yesterday, week, older], now)).toEqual([{ age: "today", talks: [midnight] }, { age: "yesterday", talks: [evening, yesterday] }, { age: "week", talks: [week] }, { age: "older", talks: [older] }]);
  expect(byAge([older], now).map(({ age }) => age)).toEqual(["older"]);
  expect(byAge([], now)).toEqual([]);
});

test("a title is found by words in any order, also without the Polish signs", () => {
  const talks = ["Popraw błędy: Żółta łódź", "Papier A4 dla biura", "Zamów papier"].map((title) => ({ title }));
  const found = (typed: string) => matching(talks, typed).map(({ title }) => title);
  expect(found("zolta LODZ")).toEqual(["Popraw błędy: Żółta łódź"]);
  expect(found("a4 papier")).toEqual(["Papier A4 dla biura"]);
  expect(found("  ")).toHaveLength(3);
  expect(found("toner")).toEqual([]);
});

test("only a title that stands in the list again is repeated", () => {
  const titled = (...titles: string[]) => [...repeated(titles.map((title) => ({ title })))];
  expect(titled("Toner", "Papier", "Toner", "Toner", "toner")).toEqual(["Toner"]);
  expect(titled("Toner", "Papier")).toEqual([]);
});
