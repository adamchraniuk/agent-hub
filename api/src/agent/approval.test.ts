import { expect, test } from "bun:test";
import type { ModelMessage } from "ai";
import type { AgentTools } from "../../../shared/types.ts";
import { PARALLEL_DENIAL, TOOL_APPROVAL, type ApprovalStatus } from "./approval.ts";

const EMAIL = "jan.nowak@example.com";
const DELIVERY = { recipient: "Jan Nowak", street: "ul. Warszawska 5", postalCode: "15-062", city: "Białystok" };
const LINES = [{ sku: "PAP-A4-080", quantity: 2 }];

function chat(...customer: string[]): ModelMessage[] {
  return customer.map((text) => ({ role: "user", content: [{ type: "text", text }] }) as ModelMessage);
}

function order(input: Partial<AgentTools["requestOrder"]["input"]>, messages: ModelMessage[], toolCallId = "call-1"): ApprovalStatus {
  return TOOL_APPROVAL.requestOrder({ customerId: "CUS-0001", proof: EMAIL, lines: LINES, delivery: DELIVERY, ...input }, { toolCallId, messages });
}

function reason(status: ApprovalStatus): string {
  return typeof status === "string" ? status : status.reason;
}

const WRITTEN = `${EMAIL}, dostawa ul. Warszawska 5, 15-062 w Białymstoku`;

test("a call with everything the customer wrote waits for the customer, whatever the case and separators", () => {
  expect(order({}, chat(WRITTEN))).toBe("user-approval");
  expect(order({ proof: "Jan.Nowak@Example.com" }, chat("Mój e-mail: JAN.NOWAK@example.com.", "Dostawa: Warszawska 5, 15 062 Białystok"))).toBe("user-approval");
  expect(order({ delivery: { ...DELIVERY, postalCode: "15062" } }, chat(WRITTEN))).toBe("user-approval");
});

test("an e-mail address the customer did not write is stopped, and the reason names it", () => {
  const status = order({ proof: "andrzej.nowak@example.com" }, chat(WRITTEN));
  expect(reason(status)).toBe(
    'Not sent: the customer has not written the e-mail address "andrzej.nowak@example.com" in this conversation. Ask the customer for what is missing; never fill in an e-mail address, a NIP, an address or a phone number yourself.',
  );
  expect(reason(order({}, chat("dostawa ul. Warszawska 5, 15-062 Białystok, mail jan.nowak@example")))).toContain("the e-mail address");
});

test("a NIP counts with or without PL and separators, and an invented one is stopped", () => {
  const newCustomer = { company: "Lipowa Studio", taxId: "PL 526-104-08-28", city: "Białystok", contactName: "Jan Nowak" };
  expect(order({ customerId: undefined, newCustomer }, chat(WRITTEN, "NIP 5261040828"))).toBe("user-approval");
  expect(order({ customerId: undefined, newCustomer }, chat(WRITTEN, "NIP: 526 104 08 28"))).toBe("user-approval");
  expect(reason(order({ customerId: undefined, newCustomer: { ...newCustomer, taxId: "5252525252" } }, chat(WRITTEN, "NIP 5261040828")))).toContain(
    'the NIP "5252525252"',
  );
  expect(order({ customerId: undefined, newCustomer: { ...newCustomer, taxId: undefined } }, chat(WRITTEN))).toBe("user-approval");
});

test("a city may be inflected but not invented; a postal code must be written", () => {
  const to = (city: string, postalCode = "15-062") => ({ delivery: { ...DELIVERY, city, postalCode } });
  expect(order(to("Kraków", "31-147"), chat(`${EMAIL}, ul. Warszawska 5, 31-147 w Krakowie`))).toBe("user-approval");
  expect(order(to("Opole", "45-001"), chat(`${EMAIL}, ul. Warszawska 5, 45-001 w Opolu`))).toBe("user-approval");
  expect(order(to("Łódź", "90-001"), chat(`${EMAIL}, ul. Warszawska 5, 90-001 w Łodzi`))).toBe("user-approval");
  expect(order(to("Nowy Sącz", "33-300"), chat(`${EMAIL}, ul. Warszawska 5, 33-300 Nowy Sącz`))).toBe("user-approval");
  expect(reason(order(to("Gdańsk"), chat(WRITTEN)))).toContain('the delivery city "Gdańsk"');
  expect(reason(order(to("Białystok", "15-001"), chat(WRITTEN)))).toContain('the postal code "15-001"');
  const newCustomer = { company: "Lipowa Studio", city: "Poznań", contactName: "Jan Nowak" };
  expect(reason(order({ customerId: undefined, newCustomer }, chat(WRITTEN)))).toContain(`the company's city "Poznań"`);
});

test("a street shares a word or the house number with what the customer wrote; the recipient is not checked", () => {
  const street = (value: string) => ({ delivery: { ...DELIVERY, street: value, recipient: "Ktokolwiek" } });
  expect(order(street("Warszawska 5"), chat(WRITTEN))).toBe("user-approval");
  expect(order(street("ul. Warszawskiej 5"), chat(WRITTEN))).toBe("user-approval");
  expect(order(street("ulica Długa 5"), chat(WRITTEN))).toBe("user-approval");
  expect(reason(order(street("ulica Długa 7"), chat(WRITTEN)))).toContain('the street "ulica Długa 7"');
});

test("a phone number must be written; its last nine digits count", () => {
  expect(order({ delivery: { ...DELIVERY, phone: "+48 600 100 200" } }, chat(WRITTEN, "tel. 600-100-200"))).toBe("user-approval");
  expect(reason(order({ delivery: { ...DELIVERY, phone: "600 100 201" } }, chat(WRITTEN, "tel. 600-100-200")))).toContain("the delivery phone number");
});

test("only the first call of a step that passes reaches the customer; a stopped one takes no card", () => {
  const messages = chat(WRITTEN);
  expect(reason(order({ proof: "invented@example.com" }, messages, "call-1"))).toContain("the e-mail address");
  expect(order({}, messages, "call-2")).toBe("user-approval");
  expect(order({}, messages, "call-3")).toEqual({ type: "denied", reason: PARALLEL_DENIAL });
  expect(TOOL_APPROVAL.amendOrderRequest({ requestId: "OR-AAAAAA", proof: EMAIL, lines: LINES }, { toolCallId: "call-4", messages })).toEqual({
    type: "denied",
    reason: PARALLEL_DENIAL,
  });
  expect(order({}, chat(WRITTEN), "call-5")).toBe("user-approval");
});

test("an approved call asked about again after the customer's answer is not a second call of its step", () => {
  const messages: ModelMessage[] = [
    ...chat(WRITTEN),
    { role: "assistant", content: [{ type: "tool-call", toolCallId: "call-1", toolName: "requestOrder", input: {} }] },
  ];
  expect(order({}, messages, "call-1")).toBe("user-approval");
  expect(order({}, messages, "call-1")).toBe("user-approval");
});

test("a change of address is checked like a new one; adding lines needs only the e-mail", () => {
  const amend = (input: Partial<AgentTools["amendOrderRequest"]["input"]>, messages: ModelMessage[]) =>
    TOOL_APPROVAL.amendOrderRequest({ requestId: "OR-AAAAAA", proof: EMAIL, ...input }, { toolCallId: "call-1", messages });
  expect(amend({ lines: LINES }, chat(`Dopiszcie długopisy, ${EMAIL}`))).toBe("user-approval");
  expect(amend({ delivery: DELIVERY }, chat(WRITTEN))).toBe("user-approval");
  expect(reason(amend({ delivery: { ...DELIVERY, city: "Gdańsk" } }, chat(WRITTEN)))).toContain('the delivery city "Gdańsk"');
});

test("a typed postal code that is not in the typed city is stopped, naming both", () => {
  const customer = `${EMAIL}, dostawa ul. Warszawska 5, 15-521 Warszawa`;
  expect(order({ delivery: { ...DELIVERY, postalCode: "15-521", city: "Warszawa" } }, chat(customer))).toEqual({
    type: "denied",
    reason: "Not sent: the postal code 15-521 is not in Warszawa (postal codes there start with 00–04). Ask the customer which of the two is right.",
  });
  expect(order({ delivery: { ...DELIVERY, postalCode: "15-521" } }, chat(`${EMAIL}, ul. Warszawska 5, 15-521 w Białymstoku`))).toBe("user-approval");
  expect(order({ delivery: { ...DELIVERY, postalCode: "15-521", city: "Białymstoku" } }, chat(`${EMAIL}, ul. Warszawska 5, 15-521 w Białymstoku`))).toBe(
    "user-approval",
  );
  expect(order({ delivery: { ...DELIVERY, postalCode: "12-345", city: "Pcim" } }, chat(`${EMAIL}, ul. Warszawska 5, 12-345 Pcim`))).toBe("user-approval");
});

test("the account's own address is not typed, so only the e-mail and a given phone are checked", () => {
  expect(order({ delivery: { accountAddress: true } }, chat(`${EMAIL}, proszę na adres firmy`))).toBe("user-approval");
  expect(reason(order({ delivery: { accountAddress: true, phone: "600 100 201" } }, chat(`${EMAIL}, na adres firmy`)))).toContain(
    'the delivery phone number "600 100 201"',
  );
  expect(reason(order({ proof: "inny@example.com", delivery: { accountAddress: true } }, chat(`${EMAIL}, na adres firmy`)))).toContain(
    'the e-mail address "inny@example.com"',
  );
});
