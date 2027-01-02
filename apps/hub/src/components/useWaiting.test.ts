import { expect, test } from "bun:test";
import { mayHaveChanged } from "./useWaiting";

test("the desk is asked again when an answer ends or a conversation goes, and not when an answer begins", () => {
  const talk = (id: string, active = false, updatedAt = "2026-12-30T10:00:00Z") => ({ id, title: id, active, updatedAt });
  const two = [talk("a"), talk("b")];
  expect(mayHaveChanged(two, [talk("b"), talk("a")])).toBe(false);
  expect(mayHaveChanged(two, [talk("a", true, "2026-12-30T11:00:00Z"), talk("b")])).toBe(false);
  expect(mayHaveChanged([talk("a", true), talk("b")], two)).toBe(true);
  // So short that the list never showed the agent at work.
  expect(mayHaveChanged(two, [talk("a", false, "2026-12-30T11:00:00Z"), talk("b")])).toBe(true);
  expect(mayHaveChanged(two, [...two, talk("new", true)])).toBe(false);
  expect(mayHaveChanged(two, [talk("a")])).toBe(true);
});
