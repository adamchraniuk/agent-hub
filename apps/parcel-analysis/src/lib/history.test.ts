import { expect, test } from "bun:test";
import { emptyHistory, recorded, stepped } from "./history";

const at = (state: string, variant = 0) => ({ at: variant, state });

test("a change goes back and forward again", () => {
  const h = recorded(emptyHistory<string>(), at("a"));
  const back = stepped(h, "past", () => "b")!;
  expect(back.step).toEqual(at("a"));
  const again = stepped(back.history, "next", () => "a")!;
  expect(again.step).toEqual(at("b"));
  expect(stepped(again.history, "next", () => "b")).toBeNull();
});

test("one drag is one step, and the next drag is another", () => {
  let h = recorded(emptyHistory<string>(), at("start"), "drag-1");
  h = recorded(h, at("on the way"), "drag-1");
  h = recorded(h, at("dropped"), "drag-2");
  expect(h.past.map((s) => s.state)).toEqual(["start", "dropped"]);
});

test("a new change after going back drops what could be repeated", () => {
  const back = stepped(recorded(emptyHistory<string>(), at("a")), "past", () => "b")!.history;
  expect(recorded(back, at("a")).next).toEqual([]);
});

test("a step remembers which variant it changed", () => {
  const h = recorded(recorded(emptyHistory<string>(), at("first", 0)), at("second", 1));
  const asked: number[] = [];
  const back = stepped(h, "past", (i) => { asked.push(i); return "now"; })!;
  expect([back.step.at, asked, back.history.next]).toEqual([1, [1], [at("now", 1)]]);
});

test("only the last hundred steps are kept", () => {
  let h = emptyHistory<string>();
  for (let i = 0; i < 130; i++) h = recorded(h, at(String(i)));
  expect([h.past.length, h.past[0]!.state]).toEqual([100, "30"]);
});

test("the same gesture on another variant is a step of its own", () => {
  let h = recorded(emptyHistory<string>(), at("first", 0), "x-terrace-1");
  h = recorded(h, at("second", 1), "x-terrace-1");
  expect(h.past.map((s) => s.at)).toEqual([0, 1]);
});

test("a step of the agent stays one when it is taken back and repeated", () => {
  const h = recorded(emptyHistory<string>(), { ...at("before"), agent: true });
  const back = stepped(h, "past", () => "after")!.history;
  expect(stepped(back, "next", () => "before")!.history.past).toEqual([{ ...at("before"), agent: true }]);
});
