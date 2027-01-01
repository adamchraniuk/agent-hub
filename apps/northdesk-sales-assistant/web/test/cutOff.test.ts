import { expect, test } from "bun:test";
import { convertToModelMessages } from "ai";
import { canRetry, isLost, withRefusal, withResults } from "../src/cutOff.ts";
import type { SalesMessage, SalesPart } from "../src/salesChat.ts";

const order = (rest: object) => ({ type: "tool-requestOrder", toolCallId: "call-1", input: {}, ...rest }) as unknown as SalesPart;
const said = (role: "user" | "assistant", ...parts: SalesPart[]): SalesMessage => ({ id: role, role, parts });
const text = (words: string): SalesPart => ({ type: "text", text: words });
const confirmed = order({ state: "approval-responded", approval: { id: "a", approved: true } });
const refused = order({ state: "approval-responded", approval: { id: "a", approved: false } });

test("a confirmed order without an answer gets a result that says it is unknown, and stays lost", () => {
  const [message] = withResults([said("assistant", text("Proszę potwierdzić"), confirmed)]);
  expect(isLost(message!.parts[1]!)).toBe(true);
  expect(message!.parts[0]).toEqual(text("Proszę potwierdzić"));
  expect(message!.parts[1]).toMatchObject({ state: "output-error", approval: { approved: true }, errorText: expect.stringContaining("Unknown result") });
});

test("in the history for the model each call has a result, and nothing is left to execute", async () => {
  const lookUp = { type: "tool-getRecentOrders", toolCallId: "call-2", state: "input-available", input: {} } as unknown as SalesPart;
  const half = { type: "tool-findProducts", toolCallId: "call-3", state: "input-streaming", input: undefined } as unknown as SalesPart;
  const history = await convertToModelMessages([...withResults([said("assistant", confirmed, lookUp, half)]), said("user", text("Halo?"))]);
  const parts = history.flatMap(({ content }) => (typeof content === "string" ? [] : content as { type: string; toolCallId?: string }[]));
  const ids = (type: string) => parts.filter((part) => part.type === type).map(({ toolCallId }) => toolCallId);
  expect(ids("tool-call")).toEqual(["call-1", "call-2"]);
  expect(ids("tool-result")).toEqual(["call-1", "call-2"]);
  expect(history.at(-1)!.role).toBe("user");
});

test("a refused or finished order is left as it is", () => {
  const messages = [said("assistant", refused, order({ state: "output-available", output: {} }))];
  expect(withResults(messages)).toEqual(messages);
});

test("another try is offered only while the customer has decided nothing", () => {
  expect(canRetry(said("user", text("Dzień dobry")))).toBe(true);
  expect(canRetry(said("assistant", text("Sprawdzam")))).toBe(true);
  expect(canRetry(said("assistant", confirmed))).toBe(false);
  expect(canRetry(said("assistant", refused))).toBe(false);
  expect(canRetry(said("assistant", order({ state: "output-available", output: {} })))).toBe(false);
  expect(canRetry(said("assistant", order({ state: "output-denied", approval: { id: "a", approved: false, isAutomatic: true } })))).toBe(true);
});

test("a confirmation that the server refused is not lost: it says that nothing was sent", () => {
  const [earlier, last] = withRefusal([said("assistant", confirmed), said("assistant", text("Proszę potwierdzić"), confirmed)], "Ta karta straciła ważność.");
  expect(isLost(earlier!.parts[0]!)).toBe(true);
  expect(isLost(last!.parts[1]!)).toBe(false);
  expect(last!.parts[1]).toMatchObject({ state: "output-error", errorText: 'ToolRefusal: {"code":"confirmation_required","message":"Ta karta straciła ważność."}' });
});
