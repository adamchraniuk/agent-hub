import type { ModelMessage } from "ai";
import type { AgentTools, StockItem } from "../../../shared/types.ts";
import { fold } from "../backoffice/catalogueText.ts";
import { namesCompany, proofMatches } from "../backoffice/identity.ts";
import { Refusal } from "../backoffice/refusal.ts";
import type { Inventory } from "../backoffice/types.ts";
import { inHistory, releaseConfirmation, TOOL_APPROVAL, type ApprovalOptions, type ApprovalStatus } from "./approval.ts";
import { createTools, type AgentDeps } from "./tools.ts";

const PACK_WORDS = /\b(opakowa\w*|op|pudel\w*|karton\w*|zestaw\w*|paczk(?!omat)\w*|paczek|komplet\w*|kpl|box(es)?|packs?)\b/;

function textOf(message: ModelMessage): string {
  if (typeof message.content === "string") return message.content;
  return message.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("\n");
}

function mentionsNumber(text: string, value: number): boolean {
  const joined = text.replace(/(?<![a-z\d])(\d{1,3})[\s.](?=\d{3}\b)/g, "$1");
  return new RegExp(`(?<!\\d)${value}(?!\\d)`).test(joined);
}

// "10 długopisów" is not ten boxes of 50, and one box is not what the customer asked for either: whoever counts
// pieces has to hear how the product is sold before a card asks them to confirm a number of packs.
function unexplainedPack(
  lines: { sku: string; quantity: number }[],
  messages: ModelMessage[],
  inventory: Pick<Inventory, "get">,
): string | undefined {
  const lastFromCustomer = messages.findLastIndex((message) => message.role === "user");
  const customer = fold(messages.filter((message) => message.role === "user").map(textOf).join("\n"));
  const answered = fold(messages.slice(0, lastFromCustomer).filter((message) => message.role === "assistant").map(textOf).join("\n"));
  if (PACK_WORDS.test(customer) || PACK_WORDS.test(answered)) return undefined;
  for (const { sku, quantity } of lines) {
    const item = inventory.get(sku);
    const pieces = item && /\((\d+)/.exec(item.unitPl)?.[1];
    if (!item || !pieces || /^(ryza|blok)\b/.test(item.unitPl)) continue;
    if (mentionsNumber(answered, Number(pieces))) continue;
    return `Not sent: ${item.namePl} is sold as ${item.unitPl}, and the customer has not heard that yet. Tell them how it is sold, what ${quantity} of these packs would be in pieces and in price, and wait for their answer.`;
  }
  return undefined;
}

type Said = { customer: string; answered: string; lastAnswer: string; reply: string };

function saidSoFar(messages: ModelMessage[]): Said {
  const lastFromCustomer = messages.findLastIndex((message) => message.role === "user");
  const by = (role: string, until: number) =>
    messages.slice(0, until).filter((message) => message.role === role).map(textOf).join("\n");
  const lastAnswer = messages.slice(0, lastFromCustomer).findLast((message) => message.role === "assistant" && textOf(message).trim());
  return {
    customer: by("user", messages.length),
    answered: by("assistant", lastFromCustomer),
    lastAnswer: lastAnswer ? textOf(lastAnswer) : "",
    reply: messages[lastFromCustomer] ? textOf(messages[lastFromCustomer]) : "",
  };
}

// `customerConfirmed` and `separateCompany` are the model's word for what the customer said, and it has set them
// before the customer said anything. They count only once the customer has answered a message that named the
// company, or named that company themselves and then wrote again.
function unconfirmedCompany(input: AgentTools["requestOrder"]["input"], said: Said, deps: AgentDeps): string | undefined {
  const { customerId, customerConfirmed, newCustomer, proof } = input;
  if (newCustomer?.separateCompany && !namesCompany(said.answered, newCustomer.company)) {
    return `Not sent: the customer has not been asked about the account with the name "${newCustomer.company}". Ask whether that company is theirs or another one of the same name, and wait for their answer.`;
  }
  const account = customerId === undefined ? undefined : deps.customers.get(customerId);
  if (!account || !customerConfirmed || proofMatches(account, proof)) return undefined;
  if (namesCompany(said.answered, account.company)) return undefined;
  if (said.answered && namesCompany(said.customer, account.company)) return undefined;
  return `Not sent: the customer has not confirmed this account. Ask whether they order for ${account.company} (${account.city}), and wait for their answer.`;
}

const CARTRIDGE = "toner\\w*|tusz\\w*|atrament\\w*|beb(en|na|ny|now)\\w*|ink|drum";
const GIVEN_UP = new RegExp(`\\b(bez|without) (\\w+ )?(${CARTRIDGE})|\\b(trudno|rezygnuj\\w*|pomin\\w*|pomij\\w*|nie (trzeba|potrzeb\\w*)|odpusc\\w*|sam\\w* reszt\\w*|skip|never mind)\\b`);

// Asked which printer the toner is for, a customer answered only about pencils, and the card came up without the toner.
function forgottenCartridge(lines: { sku: string }[], said: Said, inventory: Pick<Inventory, "get">): string | undefined {
  const asked = new RegExp(`\\b(${CARTRIDGE})\\b`);
  const [customer, lastAnswer, reply] = [fold(said.customer), fold(said.lastAnswer), fold(said.reply)];
  if (!asked.test(customer) || !asked.test(lastAnswer) || !/\bmodel|\bkod|\bcode/.test(lastAnswer)) return undefined;
  if (GIVEN_UP.test(reply) || new RegExp(`\\b(bez|without) (\\w+ )?(${CARTRIDGE})`).test(lastAnswer)) return undefined;
  if (lines.some((line) => inventory.get(line.sku)?.fitsDevice?.kind === "printer")) return undefined;
  return "Not sent: the customer also asked for a cartridge, you asked for its printer or code, and they have not answered that or given it up. Ask in one sentence for the printer model or the code, or whether to send the request without the cartridge (\"czy wysłać bez tonera?\"), and wait for their answer.";
}

const ADDRESS_WORDS = /\b(adres\w*|siedzib\w*|address|(na|do) (firm|biur)\w*|do nas)\b/;
const OTHER_ADDRESSES = /\badres\w* (e-?)?mail\w*|\be-?mail address\w*|\betykiet\w* adresow\w*|\baddress labels?\b/g;

function assumedAddress(input: AgentTools["requestOrder"]["input"], said: Said): string | undefined {
  const text = fold(`${said.customer}\n${said.answered}`).replace(OTHER_ADDRESSES, " ");
  if (!("accountAddress" in input.delivery) || ADDRESS_WORDS.test(text)) return undefined;
  return "Not sent: the customer has not said where to deliver. Ask for the delivery address, or whether it should go to the company's own address, and wait for their answer.";
}

const NUMBER_WORDS: Record<number, string> = {
  1: "jeden|jedna|jedno|jednego|jednej|one|single",
  2: "dw(a|ie|och|oma|u)|two|pare",
  3: "trzy|trzech|three",
  4: "cztery|czterech|four",
  5: "piec|pieciu|five",
  6: "szesc|szesciu|six",
  7: "siedem|siedmiu|seven",
  8: "osiem|osmiu|eight",
  9: "dziewiec|dziewieciu|nine",
  10: "dziesiec|dziesieciu|ten",
  12: "dwanascie|dwunastu|tuzin|twelve|dozen",
  15: "pietnascie|pietnastu|fifteen",
  20: "dwadziescia|dwudziestu|twenty",
  30: "trzydziesci|trzydziestu|thirty",
  50: "piecdziesiat|piecdziesieciu|fifty",
  100: "sto|stu|hundred",
};
const SAME_AS_BEFORE = /\b(to samo|tyle samo|te same|jak zwykle|jak ostatnio|co ostatnio|poprzedni\w*|same as)\b/;

const MONTHS =
  "stycz|lut(y|ego)|marz|marca|kwie[ct]|maj(a|u)?\\b|czerwc|czerwiec|lipc|lipiec|sierp|wrzes|pazdz|listopad|grud|january|february|march|april|may\\b|june|july|august|september|october|november|december";
const NOT_QUANTITIES = [
  /\S+@\S+/g,
  /\b\d{2}-\d{3}\b/g,
  /\b\d{4}-\d{2}-\d{2}\b/g,
  /(?<![\d.,])\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?(?![\d])/g,
  new RegExp(`\\b\\d{1,2}\\.? (?=${MONTHS})`, "g"),
  /\b(ul|al|os|pl|ulica|aleja|aleje|osiedle|plac)\b\.? (?:[a-z.-]+ ){1,3}\d+[a-z]?(?:\/\d+)?/g,
];

function quantitiesText(text: string, delivery?: AgentTools["requestOrder"]["input"]["delivery"]): string {
  const street = delivery && "street" in delivery ? fold(delivery.street).trim() : "";
  const folded = street ? fold(text).replaceAll(street, " ") : fold(text);
  return NOT_QUANTITIES.reduce((left, pattern) => left.replace(pattern, " "), folded);
}

const numberWord = (value: number) => (NUMBER_WORDS[value] ? `|${NUMBER_WORDS[value]}` : "");
const ANY_NUMBER = `(?<![a-z\\d.,/-])(\\d+${Object.keys(NUMBER_WORDS).map((value) => numberWord(Number(value))).join("")})(?! ?(mm|cm|g|gsm|ml|x|k|kart\\w*|ark\\w*)\\b)(?![\\d/.,])`;
const ADJECTIVE = "(?:(?!(?:i|oraz|a|and|plus)\\b)[a-z]+ )?";

/** Whether the customer gave a number for this product: "2 niszczarki", or in packs when it is sold in packs. */
function countGiven(item: StockItem, customer: string): "one" | "more" | undefined {
  const kind = fold(item.namePl).split(/[^a-z]+/)[0] ?? "";
  const stem = kind.slice(0, Math.max(3, kind.length - 2));
  const pack = `(?:${PACK_WORDS.source}|\\bryz\\w*) `;
  const packs = /\(\d/.test(item.unitPl) ? pack : `(?:${pack})?`;
  const given = [...customer.matchAll(new RegExp(`${ANY_NUMBER} ${ADJECTIVE}${packs}${ADJECTIVE}${stem}`, "g"))].map((match) => match[1] ?? "");
  if (!given.length) return undefined;
  return given.some((number) => number === "1" || new RegExp(`^(${NUMBER_WORDS[1]})$`).test(number)) ? "one" : "more";
}

// Asked for four boxes with three in stock, the model sent a request for three on its own.
function changedQuantity(
  lines: { sku: string; quantity: number }[],
  said: Said,
  inventory: Pick<Inventory, "get">,
  delivery?: AgentTools["requestOrder"]["input"]["delivery"],
): string | undefined {
  const customer = quantitiesText(said.customer, delivery);
  const text = `${customer}\n${quantitiesText(said.answered, delivery)}`;
  const sameAsBefore = SAME_AS_BEFORE.test(customer);
  for (const { sku, quantity } of lines) {
    const word = NUMBER_WORDS[quantity];
    const item = inventory.get(sku);
    const given = item && countGiven(item, customer);
    // One is what a customer means who names a product without a number.
    if ((sameAsBefore && !given) || (quantity === 1 && given !== "more")) continue;
    if (mentionsNumber(text, quantity) || (word && new RegExp(`\\b(${word})\\b`).test(text))) continue;
    return `Not sent: the customer has not agreed to ${quantity} × ${item?.namePl ?? sku}. Say what can be supplied and when, ask whether that quantity is right, and wait for their answer.`;
  }
  return undefined;
}

function withoutWrites(deps: AgentDeps): AgentDeps {
  return {
    ...deps,
    customers: { ...deps.customers, add: (customer) => ({ ...customer, id: "CUS-NEW" }) },
    orderRequests: {
      ...deps.orderRequests,
      add: (draft, createdAt) => ({ ...draft, id: "OR-NEW", status: "open", createdAt: createdAt.toISOString() }),
      amend: (id, amendment) => {
        const request = deps.orderRequests.get(id);
        return request ? { ok: true, request: { ...request, ...amendment } } : { ok: false, reason: "not_found" };
      },
    },
  };
}

/** TOOL_APPROVAL, and then a trial run: the customer never confirms a card for a request the tool would refuse. */
export function createOrderApproval(deps: AgentDeps, today: Date) {
  const trial = createTools(withoutWrites(deps), undefined, today);

  async function check(
    status: ApprovalStatus,
    lines: { sku: string; quantity: number }[],
    run: () => unknown,
    assumed: (said: Said) => string | undefined,
    { toolCallId, messages }: ApprovalOptions,
  ): Promise<ApprovalStatus> {
    if (status !== "user-approval" || inHistory(messages, toolCallId)) return status;
    const deny = (reason: string): ApprovalStatus => {
      releaseConfirmation(messages, toolCallId);
      return { type: "denied", reason };
    };
    try {
      await run();
    } catch (error) {
      if (error instanceof Refusal) return deny(`Not sent, ${error.refusal.code}: ${error.refusal.message}`);
      throw error;
    }
    const guessed = assumed(saidSoFar(messages));
    if (guessed) return deny(guessed);
    const pack = unexplainedPack(lines, messages, deps.inventory);
    return pack ? deny(pack) : status;
  }

  const options = ({ toolCallId, messages }: ApprovalOptions) => ({ toolCallId, messages, context: {} });
  return {
    requestOrder: (input: AgentTools["requestOrder"]["input"], call: ApprovalOptions) =>
      check(TOOL_APPROVAL.requestOrder(input, call), input.lines, () => trial.requestOrder.execute?.(input, options(call)), (said) => unconfirmedCompany(input, said, deps) ?? assumedAddress(input, said) ?? forgottenCartridge(input.lines, said, deps.inventory) ?? changedQuantity(input.lines, said, deps.inventory, input.delivery), call),
    amendOrderRequest: (input: AgentTools["amendOrderRequest"]["input"], call: ApprovalOptions) =>
      check(TOOL_APPROVAL.amendOrderRequest(input, call), input.lines ?? [], () => trial.amendOrderRequest.execute?.(input, options(call)), (said) => changedQuantity(input.lines ?? [], said, deps.inventory), call),
  };
}
