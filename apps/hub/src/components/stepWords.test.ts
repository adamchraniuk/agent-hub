import { expect, test } from "bun:test";
import type { Say } from "language";
import { TOOL_NAMES } from "./northdeskNames";
import { stepTitle } from "./stepWords";

const [pl, en]: Say[] = [(polish) => polish, (_, english) => english];

test("no raw name of a tool is shown as a step", () => {
  const plain = [stepTitle("someNewTool", pl!), stepTitle("someNewTool", en!)];
  expect(plain).toEqual(["Agent używa narzędzia", "The agent uses a tool"]);
  for (const raw of ["search", "find_orders", "toString"]) expect(stepTitle(raw, pl!)).toBe(plain[0]!);
  for (const known of Object.keys(TOOL_NAMES)) expect(plain).not.toContain(stepTitle(known, pl!));
  expect(stepTitle("Rozmowa trafia do agenta", pl!)).toBe("Rozmowa trafia do agenta");
});
