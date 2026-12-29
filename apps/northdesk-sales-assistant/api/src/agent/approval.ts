import type { ModelMessage } from "ai";
import type { AgentTools, DeliveryAddress } from "../../../shared/types.ts";
import { fold } from "../backoffice/catalogueText.ts";
import { normalizeEmail, normalizeTaxId } from "../backoffice/identity.ts";
import { polishCityWord, postalCodeFitsCity, postalPrefixes } from "../backoffice/postalCodes.ts";

export type ApprovalStatus = "user-approval" | { type: "denied"; reason: string };
export type ApprovalOptions = { toolCallId: string; messages: ModelMessage[] };

export const PARALLEL_DENIAL =
  "Not sent: another order request or change in this step is already waiting for the customer's confirmation, and only one can wait at a time. Wait for the customer's answer to it, then send this one if it is still wanted.";

// The SDK asks about the calls of one step one after another, passing each the same messages array, so that
// array identifies the step. Only a call that reaches the customer takes the step's one confirmation card.
const confirmationInStep = new WeakMap<ModelMessage[], string>();

export function customerText(messages: ModelMessage[]): string {
  return messages
    .flatMap((message) => {
      if (message.role !== "user") return [];
      if (typeof message.content === "string") return [message.content];
      return message.content.flatMap((part) => (part.type === "text" ? [part.text] : []));
    })
    .join("\n");
}

// After the customer approves, the SDK asks again about the approved call with the history that already holds it;
// that call is not a new one competing for the step's confirmation.
export function inHistory(messages: ModelMessage[], toolCallId: string): boolean {
  return messages.some(
    (message) =>
      message.role === "assistant" &&
      typeof message.content !== "string" &&
      message.content.some((part) => part.type === "tool-call" && part.toolCallId === toolCallId),
  );
}

/** Gives the step's confirmation card back when a later check stops the call that took it. */
export function releaseConfirmation(messages: ModelMessage[], toolCallId: string): void {
  if (confirmationInStep.get(messages) === toolCallId) confirmationInStep.delete(messages);
}

function emailsIn(text: string): Set<string> {
  const found = text.match(/[^\s<>()[\]"',;:]+@[^\s<>()[\]"',;:]+/g) ?? [];
  return new Set(found.map((email) => normalizeEmail(email.replace(/\.+$/, ""))));
}

// "526-104-08-28", "15 001" and "+48 600 100 200" are one number each; a comma or a word still separates two numbers.
function joinedDigits(text: string): string {
  return text.replace(/(\d)[\s\-./]+(?=\d)/g, "$1");
}

function words(text: string): string[] {
  return fold(text).split(/[^a-z0-9]+/).filter(Boolean).map(polishCityWord);
}

// Polish inflects names at the end ("Białystok" is "w Białymstoku", "Opole" is "w Opolu"), so a written word
// counts when it starts like the given one: at most five letters, and one fewer than a word of up to five.
function stemOf(word: string): string {
  return word.length <= 3 ? word : word.slice(0, Math.min(5, word.length - 1));
}

function nameWritten(name: string, written: string[]): boolean {
  const wanted = words(name).filter((word) => /^[a-z]+$/.test(word));
  return wanted.length > 0 && wanted.every((word) => written.some((candidate) => candidate.startsWith(stemOf(word))));
}

const STREET_WORDS = new Set(["ulica", "aleja", "aleje", "osiedle", "plac", "rondo", "skwer", "street", "avenue", "square", "road"]);

function streetWritten(street: string, written: string[]): boolean {
  const named = words(street).filter((word) => /^[a-z]{4,}$/.test(word) && !STREET_WORDS.has(word));
  if (named.some((word) => written.some((candidate) => candidate.startsWith(stemOf(word))))) return true;
  const number = /\d+[a-z]?/.exec(fold(street))?.[0];
  return number !== undefined && written.includes(number);
}

type Facts = {
  proof: string;
  taxId?: string;
  city?: string;
  phone?: string;
  /** A typed address; the account's own address is never typed, so it is absent then. */
  delivery?: DeliveryAddress;
  deliveryPhone?: string;
};

function unwritten({ proof, taxId, city, phone, delivery, deliveryPhone }: Facts, text: string): string[] {
  const written = words(text);
  const digits = joinedDigits(text);
  const digitsWritten = (value: string, last?: number) => {
    const wanted = value.replace(/\D/g, "");
    return wanted.length > 0 && digits.includes(last ? wanted.slice(-last) : wanted);
  };
  const missing: string[] = [];
  if (!emailsIn(text).has(normalizeEmail(proof))) missing.push(`the e-mail address "${proof}"`);
  if (taxId !== undefined && !digitsWritten(normalizeTaxId(taxId))) missing.push(`the NIP "${taxId}"`);
  if (city !== undefined && !nameWritten(city, written)) missing.push(`the company's city "${city}"`);
  if (phone !== undefined && !digitsWritten(phone, 9)) missing.push(`the phone number "${phone}"`);
  if (delivery) {
    if (!digitsWritten(delivery.postalCode)) missing.push(`the postal code "${delivery.postalCode}"`);
    if (!nameWritten(delivery.city, written)) missing.push(`the delivery city "${delivery.city}"`);
    if (!streetWritten(delivery.street, written)) missing.push(`the street "${delivery.street}"`);
  }
  if (deliveryPhone !== undefined && !digitsWritten(deliveryPhone, 9)) missing.push(`the delivery phone number "${deliveryPhone}"`);
  return missing;
}

// A customer who types "Warszawa" with a Białystok postal code has made a mistake one of the two must correct;
// staff would otherwise ship to whichever the courier reads.
function mismatch(delivery: DeliveryAddress | undefined): string | undefined {
  if (!delivery || postalCodeFitsCity(delivery.postalCode, delivery.city) !== false) return undefined;
  return `Not sent: the postal code ${delivery.postalCode} is not in ${delivery.city} (postal codes there start with ${postalPrefixes(delivery.city)}). Ask the customer which of the two is right.`;
}

function guard(facts: Facts, { toolCallId, messages }: ApprovalOptions): ApprovalStatus {
  const approved = inHistory(messages, toolCallId);
  const taken = confirmationInStep.get(messages);
  if (!approved && taken !== undefined && taken !== toolCallId) return { type: "denied", reason: PARALLEL_DENIAL };
  const missing = unwritten(facts, customerText(messages));
  if (missing.length) {
    return {
      type: "denied",
      reason: `Not sent: the customer has not written ${missing.join("; ")} in this conversation. Ask the customer for what is missing; never fill in an e-mail address, a NIP, an address or a phone number yourself.`,
    };
  }
  const wrongCity = mismatch(facts.delivery);
  if (wrongCity) return { type: "denied", reason: wrongCity };
  if (!approved) confirmationInStep.set(messages, toolCallId);
  return "user-approval";
}

/**
 * The tools that write an order request wait for the customer's confirmation in the chat. Before the card is
 * shown, the app stops a call whose e-mail, NIP, address or phone the customer never wrote, one whose postal code
 * is not in its city, and every such call after the first in one step.
 */
export const TOOL_APPROVAL = {
  requestOrder: (input: AgentTools["requestOrder"]["input"], options: ApprovalOptions): ApprovalStatus =>
    guard(
      {
        proof: input.proof,
        taxId: input.newCustomer?.taxId,
        city: input.newCustomer?.city,
        phone: input.newCustomer?.phone,
        ...("accountAddress" in input.delivery ? {} : { delivery: input.delivery }),
        deliveryPhone: input.delivery.phone,
      },
      options,
    ),
  amendOrderRequest: (input: AgentTools["amendOrderRequest"]["input"], options: ApprovalOptions): ApprovalStatus =>
    guard({ proof: input.proof, delivery: input.delivery, deliveryPhone: input.delivery?.phone }, options),
};
