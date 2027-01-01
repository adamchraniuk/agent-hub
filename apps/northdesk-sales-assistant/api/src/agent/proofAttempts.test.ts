import { expect, test } from "bun:test";
import { createDeps } from "./fixtures.ts";
import { createOrderApproval } from "./orderApproval.ts";
import { createProofAttempts, MAX_WRONG_EMAILS } from "./proofAttempts.ts";
import { createTools } from "./tools.ts";

const NOON = new Date("2026-12-15T12:00:00Z");
const TOO_MANY = "Podano zbyt wiele różnych adresów";

test("whoever tries one e-mail after another is stopped for an hour, also with the right one, and nobody else is", async () => {
  let now = NOON;
  const of = createProofAttempts(() => now);
  const deps = createDeps();
  const right = (await deps.customers.get("CUS-0001"))!.contact.email;
  const as = (person: string) => {
    const tools = createTools(deps, undefined, NOON, { proofs: of(person) });
    return async (name: "getRecentOrders" | "identifyCustomer", input: object) => {
      const execute = tools[name].execute as unknown as (input: object, options: object) => Promise<object>;
      return JSON.stringify(await execute(input, { toolCallId: "t", messages: [], context: {} }).catch((error: Error) => error.message));
    };
  };
  const guess = (proof: string) => as("ewa")("getRecentOrders", { customerId: "CUS-0001", proof });

  for (let i = 0; i < 30; i++) expect(await guess("same@x.example.com")).not.toContain(TOO_MANY);
  for (let i = 1; i < MAX_WRONG_EMAILS; i++) expect(await as("ewa")("identifyCustomer", { email: `a${i}@x.example.com` })).not.toContain(TOO_MANY);
  expect(await guess(right)).toContain(TOO_MANY);
  expect(await as("ewa")("identifyCustomer", { email: right })).toContain(TOO_MANY);
  expect(await as("ewa")("identifyCustomer", { company: "Nothing Known" })).not.toContain(TOO_MANY);
  expect(await as("jan")("getRecentOrders", { customerId: "CUS-0001", proof: right })).toContain("orders");

  now = new Date(NOON.getTime() + 61 * 60_000);
  expect(await guess(right)).toContain("orders");
});

test("the trial before a card counts the e-mails too", async () => {
  const proofs = createProofAttempts(() => NOON)("ewa");
  const approval = createOrderApproval(createDeps(), NOON, proofs);
  const tried = async (i: number) => {
    const proof = `a${i}@x.example.com`;
    const messages = [{ role: "user" as const, content: `${proof}, adres firmy, 2 ryzy papieru A3` }];
    return JSON.stringify(await approval.requestOrder({ customerId: "CUS-0001", proof, lines: [{ sku: "PAP-A3-080", quantity: 2 }], delivery: { accountAddress: true } }, { toolCallId: `t${i}`, messages }));
  };
  for (let i = 0; i < MAX_WRONG_EMAILS; i++) expect(await tried(i)).toContain("confirmation_required");
  expect(await tried(99)).toContain(TOO_MANY);
});
