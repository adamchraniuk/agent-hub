import { expect, test } from "bun:test";
import { applyChanges } from "../../../shared/changes.ts";
import { correct } from "./correct.ts";
import { loadRules } from "./prompt.ts";
import { jsonModel } from "./testModel.ts";

const rules = loadRules();

function answer(segments: string[], changes: { before: string; after: string; reason: string }[] = []) {
  return jsonModel({ language: "pl", segments, changes, notes: "" });
}

test("each change has its own reason", async () => {
  const { model } = answer(["Wiem, że biuro jest otwarte."], [
    { before: "otwrte", after: "otwarte", reason: "literówka" },
    { before: "Wiem że", after: "Wiem, że", reason: "brak przecinka" },
  ]);
  const result = await correct({ model, rules, request: { text: "Wiem że biuro jest otwrte." } });
  expect(result).toMatchObject({
    status: "corrected",
    changes: [
      { segment: 0, before: "", after: ",", reason: "brak przecinka", warnings: [] },
      { segment: 0, before: "otwrte", after: "otwarte", reason: "literówka", warnings: [] },
    ],
  });
});

test("text without errors has no changes, even when the model lists one or trims the text", async () => {
  const { model } = answer(["Biuro jest otwarte."], [{ before: "Biuro", after: "Biuro", reason: "styl" }]);
  expect(await correct({ model, rules, request: { text: " Biuro jest otwarte.\n" } })).toMatchObject({ changes: [] });
});

test("only the change that touches a protected value is blocked", async () => {
  const text = "Spotkanie o 9:00 w Intrano Tasks, prosze przyjsc.";
  const { model } = answer(["Spotkanie o 10:00 w Intrano Zadania, proszę przyjść."]);
  const result = await correct({ model, rules, request: { text } });
  if (result.status !== "corrected") throw new Error(result.status);
  expect(result.changes.map((change) => [change.before, change.warnings.map((warning) => warning.value)])).toEqual([
    ["9", ["9"]],
    ["Tasks", ["Intrano Tasks"]],
    ["prosze", []],
    ["przyjsc", []],
  ]);
  const allowed = result.changes.filter((change) => change.warnings.length === 0);
  expect(applyChanges(text, allowed)).toBe("Spotkanie o 9:00 w Intrano Tasks, proszę przyjść.");
});

test("changes point at their formatted segment", async () => {
  const { model } = answer(["Zobacz ", "regulamin", " dzisiaj."]);
  const request = { text: "Zobacz regulmin dzisiaj.", segments: ["Zobacz ", "regulmin", " dzisiaj."] };
  expect(await correct({ model, rules, request })).toMatchObject({
    changes: [{ segment: 1, start: 0, end: 8, before: "regulmin", after: "regulamin" }],
  });
});

test("a changed number of segments is an error", async () => {
  const { model } = answer(["Zobacz regulamin"]);
  const call = correct({ model, rules, request: { text: "Zobacz regulmin", segments: ["Zobacz ", "regulmin"] } });
  await expect(call).rejects.toMatchObject({ name: "SegmentMismatchError" });
});

test("another language is not corrected", async () => {
  const { model } = jsonModel({ language: "other", segments: ["Guten Morgen"], changes: [], notes: "" });
  expect(await correct({ model, rules, request: { text: "Guten Morgen" } })).toMatchObject({
    status: "unsupported_language",
  });
});

async function preselected(text: string, corrected: string) {
  const { model } = answer([corrected]);
  const result = await correct({ model, rules, request: { text } });
  if (result.status !== "corrected") throw new Error(result.status);
  const allowed = result.changes.filter((change) => change.warnings.length === 0);
  return { text: applyChanges(text, allowed), changes: result.changes };
}

test("a moved phrase with a protected value is one change, not a blocked deletion and a loose insertion", async () => {
  const samples: [string, string][] = [
    ["W 2026 roku otworzyliśmy nowe biuro.", "Nowe biuro otworzyliśmy w 2026 roku."],
    ["W Intrano Tasks prosze dodać zadanie.", "Proszę dodać zadanie w Intrano Tasks."],
  ];
  for (const [source, corrected] of samples) expect((await preselected(source, corrected)).text).toBe(corrected);
});

test("a rewrite that loses a value is blocked as a whole, while a typo next to it stays available", async () => {
  const source = "Prosze pamietać. W 2026 roku otworzyliśmy nowe biuro.";
  const { text, changes } = await preselected(source, "Proszę pamiętać. Nowe biuro otworzyliśmy w 2027 roku.");
  expect(text).toBe("Proszę pamiętać. W 2026 roku otworzyliśmy nowe biuro.");
  expect(changes.filter((change) => change.warnings.length > 0)).toHaveLength(1);
});

test("a long text with many small fixes, also blocked ones, is checked at once", async () => {
  const sentence = (at: number, fixed: boolean) => `Prosze ${fixed ? "przyjść" : "przyjsc"} jutro do ${at % 10 === 0 && fixed ? at + 1 : at} pokoju.`;
  const textOf = (fixed: boolean) => Array.from({ length: 150 }, (_, at) => sentence(at + 100, fixed)).join(" ");
  const { model } = answer([textOf(true)]);
  // Time of the processor, because other tests run at the same time and take most of the clock.
  const started = process.cpuUsage();
  const result = await correct({ model, rules, request: { text: textOf(false) } });
  const { user, system } = process.cpuUsage(started);
  expect((user + system) / 1000).toBeLessThan(2000);
  if (result.status !== "corrected") throw new Error(result.status);
  expect(result.changes).toHaveLength(165);
  expect(result.changes.filter(({ warnings }) => warnings.length)).toHaveLength(15);
});

test("other people are answered while hundreds of changes are checked", async () => {
  const words = Array.from({ length: 1200 }, (_, at) => `a${(at % 90) + 10}`);
  const { model } = answer([words.map((word, at) => (at % 2 ? word : `b${(at % 90) + 11}`)).join(" ")]);
  let turns = 0;
  const others = setInterval(() => turns++, 1);
  const result = await correct({ model, rules, request: { text: words.join(" ") } });
  clearInterval(others);
  expect(result).toMatchObject({ status: "corrected", changes: { length: 600 } });
  expect(turns).toBeGreaterThan(10);
});
