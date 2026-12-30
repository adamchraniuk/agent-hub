import { expect, spyOn, test } from "bun:test";
import { holdUnsaved, isLostInPage, isUnsaved, watchUnsaved } from "./unsaved";

test("the browser is asked to warn from the first unsaved text to the last one", () => {
  const [on, off] = [spyOn(globalThis, "addEventListener"), spyOn(globalThis, "removeEventListener")];
  let said = 0;
  const stop = watchUnsaved(() => { said++; });
  const letter = holdUnsaved(true);
  expect([isUnsaved(), isLostInPage()]).toEqual([true, false]);
  const form = holdUnsaved();
  expect([isUnsaved(), isLostInPage()]).toEqual([true, true]);
  form();
  form();
  expect([isUnsaved(), isLostInPage(), off.mock.calls.length]).toEqual([true, false, 0]);
  letter();
  expect([isUnsaved(), said, on.mock.calls[0]![0], off.mock.calls.length]).toEqual([false, 4, "beforeunload", 1]);
  stop();
});
