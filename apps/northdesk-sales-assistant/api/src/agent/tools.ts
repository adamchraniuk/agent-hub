import { createHash } from "node:crypto";
import { tool, type ModelMessage } from "ai";
import { type Both, say } from "language";
import { z } from "zod";
import type {
  AgentTools,
  AvailabilityResult,
  ChatOrderRequest,
  Customer,
  DeliveryAddress,
  DeviceKind,
  NewCustomer,
  Order,
  OrderRequest,
  RequestContact,
  RequestVerification,
} from "../../../shared/types.ts";
import { assessAvailability, checkAvailability, isoDay, type AvailabilityContext } from "../backoffice/availability.ts";
import { toCatalogueItem } from "../backoffice/catalogue.ts";
import { createCompatibility, type CartridgeHint, type Compatibility } from "../backoffice/compatibility.ts";
import { DEVICES } from "../backoffice/compatibilityData.ts";
import { fold } from "../backoffice/catalogueText.ts";
import { codeKey, deviceKindOf, devicesNamed, isDeviceWord, isModelLike, sizeCode, type DeviceEntry } from "../backoffice/devices.ts";
import { companyNamedIn, identifyCustomer, normalizeEmail, normalizeTaxId, proofMatches, sameCompanyName, toChatCustomer, toCustomerRef } from "../backoffice/identity.ts";
import {
  draftAmendment,
  MAX_LINE_QUANTITY,
  normalizeDelivery,
  sameDelivery,
  MAX_ORDER_LINES,
  priceLines,
} from "../backoffice/orderRequests.ts";
import { customerText } from "./approval.ts";
import type { ProofAttempts } from "./proofAttempts.ts";
import { MESSAGES, Refusal } from "../backoffice/refusal.ts";
import {
  checkAvailabilityForModel,
  findCompatibleForModel,
  findProductsForModel,
  getRecentOrdersForModel,
  identifyCustomerForModel,
  requestOrderForModel,
  forModel,
  suggestAddOnsForModel,
} from "./modelOutput.ts";
import type { Customers, Desk, Inventory, OpeningAccount, OrderRequests, Orders, PurchasePatterns, Stock, Supply } from "../backoffice/types.ts";

export type AgentDeps = {
  inventory: Inventory;
  customers: Customers;
  orders: Orders;
  patterns: PurchasePatterns;
  supply: Supply;
  orderRequests: OrderRequests;
  openingAccount: OpeningAccount;
  /** The device-to-cartridge table; the one in data/compatibility.json when omitted. */
  compatibility?: Compatibility;
};

export type ToolOptions = {
  /** Asked only for a device the table does not know; without it such a device is `device_unknown`. */
  cartridgeHint?: CartridgeHint;
  /** The login of whoever writes. It is kept with an order request and never given back. */
  sentBy?: string;
  /** Stops whoever tries one e-mail after another to find the one of an account. */
  proofs?: ProofAttempts;
};

export type ToolName = keyof AgentTools;

export type ToolCallTrace = {
  tool: ToolName;
  input: unknown;
  durationMs: number;
  ok: boolean;
  /** What went wrong when it was not a refusal; the customer hears only that it did not work. */
  failure?: unknown;
};

export type OnToolCall = (trace: ToolCallTrace) => void;

export const MATCH_LIMIT = 5;
const DEFAULT_ORDER_LIMIT = 5;
const MAX_ORDER_LIMIT = 10;

// An order request, and every change to it later, reaches staff only after the customer confirms it in the chat.
export { TOOL_APPROVAL } from "./approval.ts";
const ADD_ON_LIMIT = 3;
// A stapler, punch or laminator lasts for years: offering one to a customer who bought it within the last
// year reads as not knowing them. After a year the account may well have a new office or new staff.
const OWNED_EQUIPMENT_DAYS = 365;
const MAX_EXCLUDED = 40;

const text = z.string().trim().min(1).max(200);
const sku = z.string().trim().min(1).max(40);
const customerId = z.string().trim().min(1).max(40).describe("Customer id from an identifyCustomer result, e.g. CUS-0003");
const proof = text.describe("The e-mail address registered on the account, as the customer gave it in this conversation; a tax id is not accepted");
const quantity = z.number().int().positive().max(MAX_LINE_QUANTITY);
const requestId = z.string().trim().min(1).max(20).describe("The request id from requestOrder, e.g. OR-7KQ2MD");
const requestProof = text.describe(
  "The e-mail address the customer gave in this conversation: the one registered on the account or the one the request was sent with",
);
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const delivery = z
  .object({
    recipient: text.describe("Who receives the parcel: a person or a company"),
    street: text.describe("Street and house number, e.g. ul. Lipowa 12/3"),
    postalCode: z.string().trim().min(1).max(10).describe("Polish postal code, e.g. 70-001"),
    city: text,
    phone: z.string().trim().min(1).max(40).optional().describe("A phone number for the courier"),
  })
  .describe("Where the request is delivered, as the customer wrote it; it need not be the account's address");
const accountAddress = z
  .object({
    accountAddress: z.literal(true),
    recipient: text.optional().describe("Who receives the parcel; the company when left out"),
    phone: z.string().trim().min(1).max(40).optional().describe("A phone number for the courier"),
  })
  .describe("Deliver to the company's own address on its account, when the customer asked for that; only with customerId");
const orderLines = z.array(z.object({ sku: sku.describe("SKU from a tool result"), quantity })).min(1).max(MAX_ORDER_LINES);

type Sender = { customer: Customer; contact: RequestContact; verification: RequestVerification };
/** A sender whose account is created only once the request itself is valid. */
type Pending = Sender | { account: Omit<Customer, "id">; contact: RequestContact };

const WITHDRAW: Both = { pl: "wycofać", en: "withdrawn" };
const CHANGE: Both = { pl: "zmienić", en: "changed" };

function notOpen(request: OrderRequest, verb: Both): string {
  if (request.status === "accepted") {
    return say(
      `Ta prośba została już przyjęta przez Northdesk, więc nie można jej ${verb.pl} w czacie. Prosimy o kontakt z działem sprzedaży.`,
      `Northdesk has already accepted this request, so it cannot be ${verb.en} in the chat. Please contact the sales team.`,
    );
  }
  if (request.status === "cancelled") {
    return say(
      "Ta prośba została wycofana, więc nie można jej zmienić. Możemy wysłać nową prośbę.",
      "This request was withdrawn, so it cannot be changed. We can send a new one.",
    );
  }
  return say(
    `Ta prośba została już rozpatrzona przez Northdesk, więc nie można jej ${verb.pl}.`,
    `Northdesk has already decided on this request, so it cannot be ${verb.en}.`,
  );
}

const REFUSALS =
  "When it refuses, the error is JSON { code, message } with a message that is safe to show the customer.";

const LABEL_ROLLS = "etykiety w rolce";

const squash = (text: string) => text.toLowerCase().replace(/[^\p{L}\d]/gu, "");

// The id alone is not enough: the model's provider makes it, and nothing promises that it is unique between chats.
const clickOf = (toolCallId: string, input: unknown) => createHash("sha256").update(JSON.stringify([toolCallId, input])).digest("base64url");

export function createTools(
  { inventory, customers, orders, patterns, supply, orderRequests, openingAccount, compatibility = createCompatibility(DEVICES) }: AgentDeps,
  onToolCall?: OnToolCall,
  today = new Date(),
  { cartridgeHint, sentBy, proofs }: ToolOptions = {},
) {
  const day = isoDay(today);

  function contextOf(stock: Stock): AvailabilityContext {
    return {
      catalogue: stock.list(),
      terms: (code) => supply.terms(code),
      substitutes: (code) => supply.substitutes(code),
      today: day,
    };
  }

  function proves(customer: Customer | undefined, given: string): boolean {
    proofs?.check();
    const right = customer !== undefined && proofMatches(customer, given);
    if (!right) proofs?.wrong(given);
    return right;
  }

  // One refusal for an unknown account and a wrong proof, so the tools do not tell which accounts exist.
  async function provenCustomer(id: string, given: string): Promise<Customer> {
    const customer = await customers.get(id);
    const proven = proves(customer, given);
    if (!customer || !proven) throw new Refusal("proof_required", MESSAGES.proofRequired);
    return customer;
  }

  // Whoever sent a request may change or withdraw it with the e-mail they sent it with, so a request sent
  // without the registered e-mail stays theirs to manage; the account's owner keeps the same right.
  async function ownRequest(id: string, given: string): Promise<{ request: OrderRequest; accountProven: boolean }> {
    proofs?.check();
    const request = await orderRequests.get(id);
    if (!request) throw new Refusal("not_found", MESSAGES.requestNotFound);
    const account = await customers.get(request.customer.id);
    const email = normalizeEmail(given);
    const sentWith = email.includes("@") && email === normalizeEmail(request.contact.email);
    const accountProven = sentWith ? account !== undefined && proofMatches(account, given) : proves(account, given);
    if (!sentWith && !accountProven) throw new Refusal("proof_required", MESSAGES.requestProofRequired);
    return { request, accountProven };
  }

  // The sender and the account's owner may both manage a request, and the chat gives each back only what they wrote.
  // The company's address is account data: it is shown to someone who proved the account with its registered e-mail.
  // Anyone else sees the city; staff always see all of it.
  function forChat({ contact, version, click, deliveryChangedBy, ...request }: OrderRequest, given: string, accountProven: boolean): ChatOrderRequest {
    const email = normalizeEmail(given);
    const sender = normalizeEmail(contact.email) === email;
    const wroteDelivery = request.deliveryChangedAt ? deliveryChangedBy === email : sender;
    const { recipient, street, postalCode, city, phone } = request.delivery;
    const seesAddress = request.deliveryFromAccount ? accountProven : wroteDelivery;
    return {
      ...request,
      ...(sender && { contact: request.verification === "new_customer" ? contact : { email: contact.email } }),
      delivery: {
        recipient: wroteDelivery ? recipient : "",
        street: seesAddress ? street : "",
        postalCode: seesAddress ? postalCode : "",
        city,
        ...(wroteDelivery && phone && { phone }),
      },
    };
  }

  function accountDelivery(customer: Customer, asked: { recipient?: string; phone?: string }): DeliveryAddress {
    if (!customer.address) throw new Refusal("invalid_request", MESSAGES.accountAddressMissing);
    return normalizeDelivery({
      recipient: asked.recipient ?? customer.company,
      street: customer.address.street,
      postalCode: customer.address.postalCode,
      city: customer.city,
      ...(asked.phone && { phone: asked.phone }),
    });
  }

  function registered(customer: Customer, email: string): Sender {
    return { customer, contact: { name: customer.contact.name, email }, verification: "registered_email" };
  }

  // One refusal for an unknown account and an unconfirmed one, so the tool does not tell which accounts exist.
  async function existingSender(id: string, email: string, confirmed: boolean): Promise<Sender> {
    const customer = await customers.get(id);
    const proven = proves(customer, email);
    if (customer && proven) return registered(customer, email);
    if (customer && confirmed) return { customer, contact: { email }, verification: "customer_confirmed" };
    throw new Refusal("confirmation_required", MESSAGES.confirmationRequired);
  }

  // A tax id or e-mail that already belongs to an account never opens a second one: the assistant has to ask
  // whether that company is the customer's. The registered e-mail of the account with that tax id proves it,
  // which also makes a retried call land on the account the first call created; without a tax id the same
  // holds for an account that has none either.
  async function newCustomerSender(accounts: Customers, input: NewCustomer, email: string): Promise<Pending> {
    const taxId = input.taxId === undefined ? "" : normalizeTaxId(input.taxId);
    if (input.taxId !== undefined && !/^\d{10}$/.test(taxId)) throw new Refusal("invalid_request", MESSAGES.invalidTaxId);
    const all = await accounts.list();
    const sameAccount = taxId
      ? all.find((customer) => normalizeTaxId(customer.taxId) === taxId)
      : all.find((customer) => !customer.taxId.trim() && proofMatches(customer, email));
    const sameName = (company: string) => fold(company).trim() === fold(input.company).trim() || sameCompanyName(company, input.company);
    if (sameAccount && proofMatches(sameAccount, email) && (taxId || sameName(sameAccount.company))) return registered(sameAccount, email);
    if (sameAccount && taxId) throw new Refusal("account_exists", MESSAGES.accountExists);
    if (all.some((customer) => proofMatches(customer, email))) throw new Refusal("account_exists", MESSAGES.emailOfAnother);
    // Two different tax ids are two companies; without them only the customer can say whether the name is a coincidence.
    const namesake = all.find(
      (customer) => sameCompanyName(customer.company, input.company) && !(taxId && customer.taxId.trim()),
    );
    if (namesake && input.separateCompany !== true) throw new Refusal("account_exists", MESSAGES.companyNameExists);
    return {
      account: {
        company: input.company,
        taxId,
        city: input.city,
        contact: { name: input.contactName, email, phone: input.phone ?? "" },
        customerSince: day,
        createdFromChat: today.toISOString(),
      },
      contact: { name: input.contactName, email, ...(input.phone && { phone: input.phone }) },
    };
  }

  async function senderFor(accounts: Customers, { customerId, customerConfirmed, newCustomer }: AgentTools["requestOrder"]["input"], email: string): Promise<Pending> {
    if (customerId !== undefined && newCustomer === undefined) return existingSender(customerId, email, customerConfirmed === true);
    if (newCustomer !== undefined && customerId === undefined) return newCustomerSender(accounts, newCustomer, email);
    throw new Refusal("invalid_request", MESSAGES.oneAccount);
  }

  // A top-up ships with the order it belongs to, so that order must be the customer's own and still in the warehouse.
  function placedOrder(customerId: string, orderId: string) {
    const order = orders
      .recent(customerId, Number.MAX_SAFE_INTEGER)
      .find((candidate) => candidate.id.toUpperCase() === orderId.trim().toUpperCase());
    if (!order) throw new Refusal("not_found", say("Nie znaleźliśmy zamówienia o tym numerze na tym koncie.", "We did not find an order with this number on this account."));
    if (order.status === "cancelled") {
      throw new Refusal(
        "invalid_request",
        say(
          "To zamówienie zostało anulowane, więc nie można do niego nic dołączyć. Możemy wysłać nową prośbę.",
          "This order was cancelled, so nothing can be added to it. We can send a new request.",
        ),
      );
    }
    if (order.status === "shipped" || order.status === "delivered") {
      throw new Refusal(
        "invalid_request",
        say(
          "To zamówienie zostało już wysłane, więc nie da się dołączyć do niego nowych pozycji. Możemy wysłać osobną prośbę.",
          "This order has already been shipped, so nothing can be added to it. We can send a separate request.",
        ),
      );
    }
    return order;
  }

  function takes(device: DeviceEntry, fits: { kind: DeviceKind; code: string }): boolean {
    return deviceKindOf(device) === fits.kind && Object.values(device.cartridges).flat().some((code) => codeKey(code) === codeKey(fits.code));
  }

  // A consumable that must fit a device (toner, staples, laminating pouches) cannot be chosen from names when
  // it is asked for by kind, colour or brand alone: the customer has to name the model, or the code or size
  // printed on what they use now. A SKU, a code, a size or a model in the words already says which one.
  // Returns the kind of device to ask about, or undefined when no question is needed.
  function deviceNeeded(stock: Stock, query: string, result: AvailabilityResult): DeviceKind | undefined {
    const words = fold(query).split(/[^a-z0-9]+/).filter(Boolean);
    if (words.some(isModelLike) || sizeCode(query)) return undefined;
    if (query.split(/[\s,;]+/).some((token) => token && stock.get(token))) return undefined;
    if (devicesNamed(query, DEVICES).length) return undefined;
    const compact = codeKey(query);
    const codes = [
      ...DEVICES.flatMap((device) => Object.values(device.cartridges).flat()),
      ...stock.list().flatMap((item) => item.fitsDevice?.code ?? []),
    ];
    if (codes.some((code) => /[A-Z]/.test(codeKey(code)) && compact.includes(codeKey(code)))) return undefined;

    const kindOf = (items: { fitsDevice?: { kind: DeviceKind } }[]) =>
      items.length > 0 && items.every((item) => item.fitsDevice) ? items[0]?.fitsDevice?.kind : undefined;
    const shown = result.product ? [result.product] : (result.candidates ?? []);
    if (shown.length) return kindOf(shown);
    // "toner hp" lists nothing, because Northdesk sells no HP code, but it is still a question about a toner.
    const withoutBrand = words.filter((word) => !isDeviceWord(word)).join(" ");
    if (!withoutBrand || withoutBrand === words.join(" ")) return undefined;
    const kind = stock.resolve(withoutBrand, MATCH_LIMIT);
    return kindOf(kind.kind === "found" ? [kind.item] : kind.candidates);
  }

  function traced<Name extends ToolName>(
    name: Name,
    run: (input: AgentTools[Name]["input"], messages: ModelMessage[], toolCallId?: string) => AgentTools[Name]["output"] | Promise<AgentTools[Name]["output"]>,
  ) {
    return async (input: AgentTools[Name]["input"], call?: { messages?: ModelMessage[]; toolCallId?: string }): Promise<AgentTools[Name]["output"]> => {
      const startedAt = performance.now();
      const trace = (rest: Pick<ToolCallTrace, "ok" | "failure">) =>
        onToolCall?.({ tool: name, input, durationMs: Math.round(performance.now() - startedAt), ...rest });
      let output: AgentTools[Name]["output"];
      try {
        output = await run(input, call?.messages ?? [], call?.toolCallId);
      } catch (error) {
        if (error instanceof Refusal) {
          trace({ ok: false });
          throw error;
        }
        trace({ ok: false, failure: error });
        // The chat shows a tool's error as it is, and an error of the database may name its address.
        throw new Error(say("Nie udało się tego teraz zrobić. Prosimy spróbować ponownie za chwilę.", "This did not work just now. Please try again in a moment."), { cause: error });
      }
      trace({ ok: true });
      return output;
    };
  }

  const tools = {
    findProducts: tool({
      description:
        "Searches the Northdesk catalogue by Polish or English words or a SKU and returns up to 5 products, best match first, each with its Polish and English name, unit (and pieces per pack) and net and gross unit price in PLN; it gives no quantities, totals or dates. Words for something Northdesk does not sell return no products. Use it only to browse or compare several products. For one named product ('do you have…', 'I need N of…', with or without a quantity) call checkAvailability straight away instead.",
      inputSchema: z.object({ query: text.describe("Product words as the customer wrote them, or a SKU") }),
      execute: traced("findProducts", async ({ query }) => ({
        matches: (await inventory.stock()).search(query, MATCH_LIMIT).map((item) => toCatalogueItem(item, day)),
      })),
    }),
    findCompatible: tool({
      description: `Finds the consumables Northdesk sells that fit a device: toners, inks and drums for a printer, staples for a stapler, pouches for a laminator, combs for a binding machine, labels for a label printer. Give the device model as the customer wrote it (or the catalogue name or SKU of a device bought from Northdesk), the code or size printed on the consumable they use now (TN-2420, 24/6, A4 80 mic), or both; \`kind\` narrows it. Returns \`matched\` (Northdesk's table knows the device or the code; \`products\` fit it), \`suggested\` (a printer not in the table, for which a language model named the cartridge code it usually takes; unverified, the customer must check the code on their current cartridge), \`device_unknown\` (no model given, e.g. a brand or "zszywacz" alone, or nobody could name a code: ask for the model or the code or size on the current consumable) or \`no_product\` (the codes are known, but Northdesk sells none of them). \`deviceKind\` says which kind of device it is about; \`notCarried\` lists the codes the device takes that Northdesk does not sell. The language model is asked only about printers. Products come with stock, available first. ${REFUSALS}`,
      inputSchema: z.object({
        device: z
          .string()
          .trim()
          .min(1)
          .max(80)
          .optional()
          .describe("The device model as the customer wrote it, e.g. Brother HL-L2350DW, or a device bought from Northdesk, e.g. Zszywacz do 25 kartek"),
        code: z
          .string()
          .trim()
          .min(1)
          .max(30)
          .optional()
          .describe("The code or size printed on the consumable the customer uses now, e.g. TN-2420, 24/6, A4 80 mic"),
        cartridgeCode: z.string().trim().min(1).max(30).optional().describe("Older name of `code`; give `code` instead"),
        kind: z.enum(["toner", "ink", "drum", "staples", "pouches", "binding_combs", "labels"]).optional(),
      }),
      execute: traced("findCompatible", async ({ device, code, cartridgeCode, kind }) => {
        const catalogue = (await inventory.stock()).list();
        const sellsRolls = catalogue.some((item) => item.fitsDevice?.kind === "label_printer");
        const noRolls = { status: "no_product" as const, deviceKind: "label_printer" as const, cartridgeCodes: [LABEL_ROLLS], notCarried: [LABEL_ROLLS], products: [] };
        if (kind === "labels" && !sellsRolls) return { ...noRolls, ...(device && { device }) };
        if (!device && !code && !cartridgeCode) {
          throw new Refusal(
            "invalid_request",
            say(
              "Proszę podać model urządzenia albo kod lub rozmiar z obecnego wkładu, zszywek czy folii, aby sprawdzić, co do niego pasuje.",
              "Please give the device model, or the code or size on the current cartridge, staples or pouches, so that we can check what fits.",
            ),
          );
        }
        const printed = code ?? cartridgeCode;
        const isModel = device !== undefined && printed !== undefined && !compatibility.kindOfCode(printed) && squash(device).includes(squash(printed));
        const found = await compatibility.find(
          { device, code: isModel ? undefined : printed, kind },
          { catalogue, today: day, hint: cartridgeHint },
        );
        // Which label printer it is changes nothing while Northdesk sells no rolls, so the customer is not asked.
        return found.status === "device_unknown" && found.deviceKind === "label_printer" && !sellsRolls ? { ...noRolls, ...(device && { device }) } : found;
      }),
    }),
    checkAvailability: tool({
      description:
        "Checks whether one product can be supplied. `product` is a SKU or the customer's words for it: the kind of product and the format, size or colour they asked for, without quantities, brands or printer models. Returns `ambiguous` with candidates when the words fit several products; `not_found` when Northdesk does not sell it, with candidates when it sells that kind of product but not in the format, size or colour asked for; otherwise `available`, `partial` or `out_of_stock`. With a quantity (in the product's units) it also gives the net and gross totals, the VAT rate, the missing quantity, an orderOption when the rest can be brought in, shipDate and deliveryDate for the whole quantity, and alternatives a buyer would accept that cover the whole quantity today.",
      inputSchema: z.object({
        product: text.describe("A SKU or the product words, without the quantity"),
        quantity: quantity.optional().describe("How many units (packs, reams, pieces as the product is sold); leave out when unclear"),
      }),
      execute: traced("checkAvailability", async ({ product, quantity }) => {
        const stock = await inventory.stock();
        const result = checkAvailability(stock.resolve(product, MATCH_LIMIT), quantity, contextOf(stock));
        const needed = deviceNeeded(stock, product, result);
        const deviceKind = needed ?? result.product?.fitsDevice?.kind;
        return { ...result, ...(needed && { needsDevice: true }), ...(deviceKind && { deviceKind }) };
      }),
    }),
    identifyCustomer: tool({
      description:
        "Finds the customer's Northdesk account from what they told you: company name, contact person's full name, tax id (NIP) or e-mail. Pass every identifier they gave. A matching tax id or registered e-mail decides on its own as long as the other identifiers do not point to another account. Returns `verified` when the registered e-mail matched, `identified` when the account is known (by name, contact or tax id) but not proven, `ambiguous` with candidates (company and city) to ask about, or `not_found`.",
      inputSchema: z
        .object({
          company: text.optional(),
          contactName: text.optional().describe("The person's full name"),
          taxId: text.optional().describe("NIP, with or without PL, spaces or dashes"),
          email: text.optional(),
        })
        .refine((input) => Object.values(input).some(Boolean), "Give at least one identifier"),
      execute: traced("identifyCustomer", async (identifiers, messages) => {
        const accounts = await customers.list();
        if (identifiers.email) proofs?.check();
        const found = identifyCustomer(accounts, identifiers);
        if (identifiers.email && found.status !== "verified") proofs?.wrong(identifiers.email);
        if (found.status !== "not_found" || identifiers.company) return found;
        // The model sometimes passes only the e-mail of a customer who also wrote their company's name (SCN-099).
        const company = companyNamedIn(customerText(messages), accounts);
        return company ? identifyCustomer(accounts, { ...identifiers, company }) : found;
      }),
    }),
    getRecentOrders: tool({
      description: `Returns the customer's most recent orders, newest first, with status, lines (with Polish names) and net total in PLN. Needs the customer id from identifyCustomer and, as proof, the e-mail address registered on the account, as the customer gave it in this conversation; a tax id is public and is refused. ${REFUSALS}`,
      inputSchema: z.object({
        customerId,
        proof,
        limit: z
          .number()
          .int()
          .min(1)
          .max(MAX_ORDER_LIMIT)
          .optional()
          .describe(`How many orders to return, ${DEFAULT_ORDER_LIMIT} when omitted`),
      }),
      execute: traced("getRecentOrders", async ({ customerId, proof, limit }) => {
        const customer = await provenCustomer(customerId, proof);
        const stock = await inventory.stock();
        const recent = orders.recent(customer.id, limit ?? DEFAULT_ORDER_LIMIT).map((order) => ({
          ...order,
          lines: order.lines.map((line) => {
            const namePl = stock.get(line.sku)?.namePl;
            return namePl ? { ...line, namePl } : line;
          }),
        }));
        const openRequests = (await orderRequests.open(customer.id)).map((request) => forChat(request, proof, true));
        return { customer: toChatCustomer(customer), orders: recent, openRequests };
      }),
    }),
    suggestAddOns: tool({
      description: `Returns up to 3 products worth offering next to a basket, strongest first, each with its reason: \`customer_habit\` (this customer bought it together with \`anchorSku\` on \`customerBoughtTogether\` of their orders), \`reorder_due\` (this customer buys it regularly, last on \`lastBoughtAt\`, usually every \`usualIntervalDays\` days, and that interval has passed; after an order it ranks after the suggestions that belong with the basket) or \`bought_together\` (Northdesk customers often buy it on the same order as \`anchorSku\`: \`boughtTogether\` of the \`ordersWithAnchor\` orders with it; never a toner, ink or drum, which must fit the customer's own printer). \`skus\` is the basket: the product being discussed, or every line of a request just sent; empty, with the customer id and a matching proof, it answers "what do we need to restock?" with \`reorder_due\` only; right after requestOrder also pass its id as \`afterRequestId\`, so the request's lines count as the basket and \`context\` is \`after_order\`. Pass in \`exclude\` every product already offered in this conversation. Never returns a basket product, an excluded one or one not available today; an empty list means there is nothing worth offering. The customer's habits and reorders need the customer id and a matching proof (the registered e-mail); without them only \`bought_together\` is returned, and \`customerHistory\` says whether the history was \`used\`, no proof was given (\`no_proof\`) or the proof was not the registered e-mail (\`proof_rejected\`). ${REFUSALS}`,
      inputSchema: z.object({
        skus: z
          .array(sku)
          .max(MAX_ORDER_LINES)
          .describe("SKUs of the basket, from findProducts, checkAvailability or requestOrder results"),
        customerId: customerId.optional(),
        proof: proof.optional(),
        exclude: z
          .array(sku)
          .max(MAX_EXCLUDED)
          .optional()
          .describe("SKUs already offered or declined in this conversation"),
        afterRequestId: requestId.optional().describe("The id of the request requestOrder just sent, when offering add-ons after it"),
      }),
      execute: traced("suggestAddOns", async ({ skus, customerId, proof, exclude, afterRequestId }) => {
        const account = customerId === undefined ? undefined : await customers.get(customerId);
        const customer = account && proof !== undefined && proves(account, proof) ? account : undefined;
        // Only the proven customer's own request makes it an after-order offer; any other id is ignored, so the
        // answer says nothing about whose request it is.
        const request = afterRequestId === undefined || !customer ? undefined : await orderRequests.get(afterRequestId);
        const sent = request?.customer.id === customer?.id ? request : undefined;
        if (!skus.length && !sent && !customer) {
          throw new Refusal(
            "invalid_request",
            say(
              "Aby sprawdzić, co warto domówić, potrzebujemy adresu e-mail zarejestrowanego na koncie w Northdesk.",
              "To check what is worth restocking, we need the e-mail address registered on the account at Northdesk.",
            ),
          );
        }
        const stock = await inventory.stock();
        const basket = [
          ...new Map(
            [...skus, ...(sent?.lines.map((line) => line.sku) ?? [])].map((asked) => {
              const item = stock.get(asked);
              if (!item) throw new Refusal("unknown_product", MESSAGES.unknownProduct);
              return [item.sku, item] as const;
            }),
          ).values(),
        ];
        // A consumable that must fit a device may also come from other buyers' pairings when the customer
        // bought a device of ours that takes it.
        const ownedDevices = customer
          ? patterns.skusBought(customer.id).flatMap((sku) => compatibility.ownDevice(sku) ?? [])
          : [];
        const basketKinds = new Set(basket.flatMap((item) => item.fitsDevice?.kind ?? []));
        const ownedSince = new Date(Date.parse(day) - OWNED_EQUIPMENT_DAYS * 86_400_000).toISOString().slice(0, 10);
        const ownedEquipment = customer
          ? patterns.skusBought(customer.id, ownedSince).filter((sku) => stock.get(sku)?.consumable !== true)
          : [];
        const found = patterns.addOns(
          basket.map((item) => item.sku),
          {
            customerId: customer?.id,
            exclude: [...(exclude ?? []), ...ownedEquipment],
            today: day,
            reorderable: (sku) => stock.get(sku)?.consumable === true,
            pairable: (sku) => {
              // Staples bought for the customer's own staplers say they have one; a stapler is then no pairing.
              const device = compatibility.ownDevice(sku);
              if (device && basketKinds.has(deviceKindOf(device))) return false;
              const fits = stock.get(sku)?.fitsDevice;
              return !fits || ownedDevices.some((owned) => takes(owned, fits));
            },
            fitting: (sku) => {
              const device = compatibility.ownDevice(sku);
              if (!device) return [];
              return stock.list().flatMap((item) => (item.fitsDevice && takes(device, item.fitsDevice) ? [item.sku] : []));
            },
            afterOrder: sent !== undefined,
          },
        );
        return {
          context: sent ? ("after_order" as const) : ("product" as const),
          basket: basket.map(({ sku, name, namePl }) => ({ sku, name, namePl })),
          ...(customer && { customer: toChatCustomer(customer) }),
          customerHistory: customer ? ("used" as const) : proof === undefined ? ("no_proof" as const) : ("proof_rejected" as const),
          suggestions: found
            .flatMap(({ sku, share, ...pattern }) => {
              // Archived orders can pair the product with one that has left the catalogue; that one cannot be offered.
              const item = stock.get(sku);
              if (!item) return [];
              // A device is no use without what it takes, so only its consumable may be offered when it has to be
              // brought in first; then the day it can ship goes with it. Everything else must be on the shelf.
              let shipDate: string | undefined;
              if (item.available <= 0) {
                if (pattern.reason !== "fits_device") return [];
                shipDate = assessAvailability(item, 1, contextOf(stock)).orderOption?.expectedDate;
                if (!shipDate) return [];
              }
              return [
                {
                  product: toCatalogueItem(item, day),
                  ...pattern,
                  ...(share !== undefined && { share: Math.round(share * 100) / 100 }),
                  ...(shipDate && { shipDate }),
                },
              ];
            })
            .slice(0, ADD_ON_LIMIT),
        };
      }),
    }),
    requestOrder: tool({
      description: `Sends the customer's order request to Northdesk staff, who accept or reject it; it is not an order and reserves nothing. \`proof\` is the e-mail address the customer gave in this conversation for contact about this order; a tax id or anything else that is not an e-mail address is refused. Give exactly one of \`customerId\` and \`newCustomer\`. With \`customerId\` (from identifyCustomer) the request goes to that account when \`proof\` is the e-mail registered on it, or when the customer confirmed in this conversation that this account is their company: then pass \`customerConfirmed: true\`. Without either it is refused with \`confirmation_required\`. A confirmation sends the request only; it does not unlock the account's orders or history, which still need the registered e-mail. \`newCustomer\` is for someone with no account: company, tax id (NIP, 10 digits) when they have one, city, their full name and optionally a phone; it creates the account, with \`proof\` as its registered e-mail, and returns it as \`createdCustomer\`. Without a tax id the customer gets a receipt (paragon) instead of a VAT invoice: every request under an account without a tax id has \`receipt: true\`. When that tax id or e-mail already belongs to an account it is refused with \`account_exists\`, unless \`proof\` is the e-mail registered on the account with that tax id, which sends the request to that account; after \`account_exists\` find the account with identifyCustomer (company and tax id) and ask whether that company is theirs. It is also refused when an account has the same company name; if the customer then says that company is not theirs, pass \`separateCompany: true\`. Call it only when this conversation already has an identifyCustomer result for what the customer gave and a checkAvailability result for every line with this exact SKU and quantity; re-check any line whose quantity or product changed. \`delivery\` is where the request goes: recipient, street with house number, postal code (00-000) and city, as the customer wrote them; it may differ from the account's city, e.g. when they order for someone else. When the customer asks for delivery to their company's address ("na adres firmy"), pass \`delivery: { accountAddress: true }\` instead, with \`recipient\` or \`phone\` only if they gave one; it works only with \`customerId\`, never with \`newCustomer\`, and the request then has \`deliveryFromAccount: true\`. Its \`delivery\` shows the street and postal code only when \`proof\` is the account's registered e-mail; otherwise they are empty and only the city is shown, so never read out, guess or type the company's address yourself. Pass \`receipt: true\` when the customer asked for a receipt (paragon) instead of a VAT invoice; the request then has \`receipt: true\`, as does every request under an account without a tax id. The e-mail, the NIP, the postal code, the city and the street must all be written by the customer in this conversation; the app stops a call with anything else before the customer sees it and tells you what is missing, and it also stops a typed address whose postal code does not belong to its city. Send one request at a time: a second requestOrder or amendOrderRequest in the same step is stopped, so wait for the customer's answer to the first. Every line must be suppliable in full, from stock or through its orderOption; a line that is not is refused, so offer the available quantity instead. The whole request ships on one day, the latest line's. The app asks the customer to confirm before it is sent and builds that confirmation from those results. Each line is split into what ships from stock and what has to be brought in, with the shipping and delivery dates and the net and gross totals. When the same sender already has an identical open request, nothing is sent and that request comes back with \`alreadyOpen: true\`: tell the customer since when it is open and ask whether they want a second one; only after they say yes call again with \`secondRequest: true\`. To top up an order the customer already placed (ORD-…, from getRecentOrders, not yet shipped), pass it as \`relatedOrderId\`: the order itself cannot be changed, but staff ship this request with it; it needs the registered e-mail as \`proof\`. ${REFUSALS}`,
      inputSchema: z.object({
        customerId: customerId.optional().describe("Customer id from an identifyCustomer result, e.g. CUS-0003; leave out with newCustomer"),
        customerConfirmed: z
          .boolean()
          .optional()
          .describe("true only when the customer confirmed in this conversation that the account with customerId is their company"),
        newCustomer: z
          .object({
            company: text,
            taxId: z
              .string()
              .trim()
              .min(1)
              .max(30)
              .optional()
              .describe("NIP, with or without PL, spaces or dashes; leave out when the customer has none"),
            city: text,
            contactName: text.describe("The full name of the person ordering"),
            phone: z.string().trim().min(1).max(40).optional(),
            separateCompany: z
              .boolean()
              .optional()
              .describe("true only when the customer said in this conversation that the account with the same company name is not theirs"),
          })
          .optional()
          .describe("For a customer with no Northdesk account; leave out with customerId"),
        proof: text.describe("The e-mail address the customer gave in this conversation for contact about this order"),
        lines: orderLines,
        delivery: z.union([delivery, accountAddress]),
        receipt: z.boolean().optional().describe("true when the customer asked for a receipt (paragon) instead of a VAT invoice"),
        relatedOrderId: z
          .string()
          .trim()
          .min(1)
          .max(20)
          .optional()
          .describe("The customer's order already placed (ORD-…) this request should ship with"),
        secondRequest: z
          .boolean()
          .optional()
          .describe("true only when the customer was told that the same request is already open and said they want a second one"),
      }),
      execute: traced("requestOrder", async (input, _messages, toolCallId) => {
        const email = normalizeEmail(input.proof);
        if (!EMAIL.test(email)) throw new Refusal("proof_required", MESSAGES.contactEmailRequired);
        const fromAccount = "accountAddress" in input.delivery;
        if (fromAccount && input.newCustomer) throw new Refusal("invalid_request", MESSAGES.accountAddressMissing);
        const stock = await inventory.stock();
        const send = async (desk: Desk) => {
          const pending = await senderFor(desk.customers, input, email);
          let related: Order | undefined;
          if (input.relatedOrderId !== undefined) {
            if (!("customer" in pending) || pending.verification !== "registered_email") {
              throw new Refusal("proof_required", MESSAGES.proofRequired);
            }
            related = placedOrder(pending.customer.id, input.relatedOrderId);
          }
          let address: DeliveryAddress;
          if (!("accountAddress" in input.delivery)) address = normalizeDelivery(input.delivery);
          else if ("customer" in pending) address = accountDelivery(pending.customer, input.delivery);
          else throw new Refusal("invalid_request", MESSAGES.accountAddressMissing);
          const priced = priceLines(input.lines, stock, contextOf(stock));
          const sender: Sender =
            "customer" in pending
              ? pending
              : { customer: await desk.customers.add(pending.account), contact: pending.contact, verification: "new_customer" };
          const draft = {
            customer: toCustomerRef(sender.customer),
            contact: sender.contact,
            verification: sender.verification,
            delivery: address,
            ...(fromAccount && { deliveryFromAccount: true as const }),
            ...((input.receipt === true || !sender.customer.taxId.trim()) && { receipt: true as const }),
            ...priced,
            ...(related && { relatedOrderId: related.id }),
            ...(toolCallId && { click: clickOf(toolCallId, input) }),
          };
          const { request, alreadyOpen } = await desk.orderRequests.send(draft, today, input.secondRequest === true, sentBy);
          return {
            request: forChat(request, email, sender.verification === "registered_email"),
            ...(alreadyOpen && { alreadyOpen }),
            ...("account" in pending && { createdCustomer: toChatCustomer(sender.customer) }),
          };
        };
        return input.newCustomer ? openingAccount(send) : send({ customers, orderRequests });
      }),
    }),
    amendOrderRequest: tool({
      description: `Adds new products to one of the customer's open order requests, e.g. an add-on they accepted after it was sent, or changes where it is delivered: give \`lines\`, \`delivery\` (the whole new address, written by the customer in this conversation) or both. A new address keeps the lines, totals and dates as they are, and staff see that it changed. Needs the request id; as \`proof\`, the e-mail registered on the request's account or the e-mail the request was sent with, as the customer gave it in this conversation (anything else is refused with \`proof_required\`); and, for \`lines\`, products that are not on the request yet; call it only when this conversation has a checkAvailability result for every new line with this exact SKU and quantity. Lines follow the requestOrder rules (suppliable in full, at most 20 lines in the whole request). The lines already sent stay as they are; the totals and dates are recomputed, and since the whole request ships on its latest line's day, a line that has to be brought in moves the whole request later: compare the request's expectedDate with \`previousExpectedDate\`. The app asks the customer to confirm before it runs. To change the quantity of a line already sent, cancel the request and send a new one instead. A request staff already accepted or rejected, or one that was withdrawn, cannot be changed. ${REFUSALS}`,
      inputSchema: z.object({
        requestId,
        proof: requestProof,
        lines: orderLines.optional().describe("New products to add; leave out when only the address changes"),
        delivery: delivery.optional().describe("The whole new delivery address; leave out when only lines are added"),
      }),
      execute: traced("amendOrderRequest", async ({ requestId, proof, lines, delivery: newDelivery }) => {
        if (!lines && !newDelivery) throw new Refusal("invalid_request", MESSAGES.amendmentEmpty);
        const { request, accountProven } = await ownRequest(requestId, proof);
        if (request.status !== "open") throw new Refusal("invalid_request", notOpen(request, CHANGE));
        const address = newDelivery && normalizeDelivery(newDelivery);
        const stock = await inventory.stock();
        let previousExpectedDate = request.expectedDate;
        const result = await orderRequests.amend(request.id, (current) => {
          const sameAddress = address !== undefined && sameDelivery(address, current.delivery);
          if (sameAddress && !lines) throw new Refusal("invalid_request", MESSAGES.sameDelivery);
          previousExpectedDate = current.expectedDate;
          return {
            ...(lines && draftAmendment(current, lines, stock, contextOf(stock), today)),
            ...(address && !sameAddress && { delivery: address, deliveryChangedBy: normalizeEmail(proof) }),
          };
        }, today);
        if (!result.ok) throw new Refusal("invalid_request", notOpen((await orderRequests.get(request.id)) ?? request, CHANGE));
        return { request: forChat(result.request, proof, accountProven), previousExpectedDate };
      }),
    }),
    cancelOrderRequest: tool({
      description: `Withdraws one of the customer's open order requests before staff decide on it. Needs the request id and the same proof as amendOrderRequest: the e-mail registered on the request's account or the e-mail the request was sent with. To change a quantity or remove a line of a sent request, cancel it and send a new one once the customer has confirmed the corrected lines; to add a new product, use amendOrderRequest instead. A request staff already accepted or rejected cannot be withdrawn here. ${REFUSALS}`,
      inputSchema: z.object({
        requestId,
        proof: requestProof,
      }),
      execute: traced("cancelOrderRequest", async ({ requestId, proof }) => {
        const { request, accountProven } = await ownRequest(requestId, proof);
        const result = await orderRequests.cancel(request.id, today);
        if (!result.ok) throw new Refusal("invalid_request", notOpen((await orderRequests.get(request.id)) ?? request, WITHDRAW));
        return { request: forChat(result.request, proof, accountProven) };
      }),
    }),
  };
  return {
    ...tools,
    findProducts: {
      ...tools.findProducts,
      toModelOutput: forModel((output: AgentTools["findProducts"]["output"]) => findProductsForModel(output, inventory.products)),
    },
    findCompatible: { ...tools.findCompatible, toModelOutput: forModel((output: AgentTools["findCompatible"]["output"]) => findCompatibleForModel(output, inventory.products)) },
    checkAvailability: {
      ...tools.checkAvailability,
      toModelOutput: ({ input, output }: { input: AgentTools["checkAvailability"]["input"]; output: AvailabilityResult }) =>
        checkAvailabilityForModel(output, inventory.products, input.product),
    },
    identifyCustomer: {
      ...tools.identifyCustomer,
      toModelOutput: ({ input, output }: { input: AgentTools["identifyCustomer"]["input"]; output: AgentTools["identifyCustomer"]["output"] }) =>
        identifyCustomerForModel(output, input),
    },
    requestOrder: { ...tools.requestOrder, toModelOutput: forModel(requestOrderForModel) },
    getRecentOrders: { ...tools.getRecentOrders, toModelOutput: forModel(getRecentOrdersForModel) },
    suggestAddOns: { ...tools.suggestAddOns, toModelOutput: forModel(suggestAddOnsForModel) },
  };
}

export type SalesTools = ReturnType<typeof createTools>;
