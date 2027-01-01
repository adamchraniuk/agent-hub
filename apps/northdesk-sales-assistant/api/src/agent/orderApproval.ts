import type { ModelMessage } from "ai";
import type { AgentTools, StockItem } from "../../../shared/types.ts";
import { englishStem, fold } from "../backoffice/catalogueText.ts";
import { namesCompany, proofMatches } from "../backoffice/identity.ts";
import { alreadySent } from "../backoffice/orderRequests.ts";
import { Refusal } from "../backoffice/refusal.ts";
import type { Desk, Stock } from "../backoffice/types.ts";
import { customerLanguage } from "../scenarios/text.ts";
import { inHistory, releaseConfirmation, TOOL_APPROVAL, type ApprovalOptions, type ApprovalStatus } from "./approval.ts";
import { alreadyOpenNote } from "./modelOutput.ts";
import type { ProofAttempts } from "./proofAttempts.ts";
import { createTools, type AgentDeps } from "./tools.ts";

const PACK_WORDS = /\b(opakowa\w*|op|pudel\w*|karton\w*|zestaw\w*|paczk(?!omat)\w*|paczek|komplet\w*|kpl|box(es)?|packs?|packets?|packages?|cartons?|bundles?)\b/;

function textOf(message: ModelMessage): string {
  if (typeof message.content === "string") return message.content;
  return message.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("\n");
}

function mentionsNumber(text: string, value: number): boolean {
  const joined = text.replace(/(?<![a-z\d])(\d{1,3})[\s.](?=\d{3}\b)/g, "$1");
  const english = joined.replace(/(?<![a-z\d.,])(\d{1,3}),(?=\d{3}\b)/g, "$1");
  return [joined, english].some((written) => new RegExp(`(?<!\\d)${value}(?!\\d)`).test(written));
}

// "10 długopisów" is not ten boxes of 50, and one box is not what the customer asked for either: whoever counts
// pieces has to hear how the product is sold before a card asks them to confirm a number of packs.
function unexplainedPack(
  lines: { sku: string; quantity: number }[],
  messages: ModelMessage[],
  stock: Pick<Stock, "get">,
): string | undefined {
  const lastFromCustomer = messages.findLastIndex((message) => message.role === "user");
  const customer = fold(messages.filter((message) => message.role === "user").map(textOf).join("\n"));
  const answered = fold(messages.slice(0, lastFromCustomer).filter((message) => message.role === "assistant").map(textOf).join("\n"));
  if (PACK_WORDS.test(customer) || PACK_WORDS.test(answered)) return undefined;
  for (const { sku, quantity } of lines) {
    const item = stock.get(sku);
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
async function unconfirmedCompany(input: AgentTools["requestOrder"]["input"], said: Said, deps: AgentDeps): Promise<string | undefined> {
  const { customerId, customerConfirmed, newCustomer, proof } = input;
  if (newCustomer?.separateCompany && !namesCompany(said.answered, newCustomer.company)) {
    return `Not sent: the customer has not been asked about the account with the name "${newCustomer.company}". Ask whether that company is theirs or another one of the same name, and wait for their answer.`;
  }
  const account = customerId === undefined ? undefined : await deps.customers.get(customerId);
  if (!account || !customerConfirmed || proofMatches(account, proof)) return undefined;
  if (namesCompany(said.answered, account.company)) return undefined;
  if (said.answered && namesCompany(said.customer, account.company)) return undefined;
  return `Not sent: the customer has not confirmed this account. Ask whether they order for ${account.company} (${account.city}), and wait for their answer.`;
}

const CARTRIDGE = "toner\\w*|tusz\\w*|atrament\\w*|beb(en|na|ny|now)\\w*|inks?|drums?|cartridges?";
// "Don't forget the toner" and "no need to hurry" give nothing up, so in English the cartridge has to be named.
const GIVEN_UP_EN = `\\bleave out ((the|that|any) )?(\\w+ )?(${CARTRIDGE})|\\bleave ((the|that) )?(\\w+ )?(${CARTRIDGE}) out|\\b(do not|don['’]?t|no longer) (need|want) ((the|that|any) )?(\\w+ )?(${CARTRIDGE})\\b(?! (model|code|number))`;
const GIVEN_UP = new RegExp(`${GIVEN_UP_EN}|\\b(bez|without) (\\w+ )?(${CARTRIDGE})|\\b(trudno|rezygnuj\\w*|pomin\\w*|pomij\\w*|nie (trzeba|potrzeb\\w*)|odpusc\\w*|sam\\w* reszt\\w*|skip|never mind|(just|only) the rest)\\b`);

// Asked which printer the toner is for, a customer answered only about pencils, and the card came up without the toner.
function forgottenCartridge(lines: { sku: string }[], said: Said, stock: Pick<Stock, "get">): string | undefined {
  const asked = new RegExp(`\\b(${CARTRIDGE})\\b`);
  const [customer, lastAnswer, reply] = [fold(said.customer), fold(said.lastAnswer), fold(said.reply)];
  if (!asked.test(customer) || !asked.test(lastAnswer) || !/\bmodel|\bkod|\bcode/.test(lastAnswer)) return undefined;
  if (GIVEN_UP.test(reply) || new RegExp(`\\b(bez|without) (\\w+ )?(${CARTRIDGE})`).test(lastAnswer)) return undefined;
  if (lines.some((line) => stock.get(line.sku)?.fitsDevice?.kind === "printer")) return undefined;
  return "Not sent: the customer also asked for a cartridge, you asked for its printer or code, and they have not answered that or given it up. Ask in one sentence for the printer model or the code, or whether to send the request without the cartridge (\"czy wysłać bez tonera?\"), and wait for their answer.";
}

const ADDRESS_WORDS = /\b(adres\w*|siedzib\w*|address|(to|at) (our|the|your) (office|company|premises)|head ?office|headquarters|to us|(na|do) (firm|biur)\w*|do nas)\b/;
const OTHER_ADDRESSES = /\badres\w* (e-?)?mail\w*|\be-?mail address\w*|\betykiet\w* adresow\w*|\baddress labels?\b/g;

function assumedAddress(input: AgentTools["requestOrder"]["input"], said: Said): string | undefined {
  const text = fold(`${said.customer}\n${said.answered}`).replace(OTHER_ADDRESSES, " ");
  if (!("accountAddress" in input.delivery) || ADDRESS_WORDS.test(text)) return undefined;
  return "Not sent: the customer has not said where to deliver. Ask for the delivery address, or whether it should go to the company's own address, and wait for their answer.";
}

const NUMBER_WORDS: Record<number, string> = {
  1: "jeden|jedna|jedno|jednego|jednej|one|single",
  2: "dw(a|ie|och|oma|u)|two|pare|couple",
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
const SAME_AS_BEFORE = /\b(to samo|tyle samo|te same|jak zwykle|jak ostatnio|co ostatnio|poprzedni\w*|same (as|again|order|things?)|as (last time|before|usual)|like (last time|before)|(last|previous|usual) order)\b/;

const MONTHS =
  "stycz|lut(y|ego)|marz|marca|kwie[ct]|maj(a|u)?\\b|czerwc|czerwiec|lipc|lipiec|sierp|wrzes|pazdz|listopad|grud|january|february|march|april|may\\b|june|july|august|september|october|november|december";
const NOT_QUANTITIES = [
  /\S+@\S+/g,
  /\b\d{2}-\d{3}\b/g,
  /\b\d{4}-\d{2}-\d{2}\b/g,
  /(?<![\d.,])\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?(?![\d])/g,
  new RegExp(`\\b\\d{1,2}\\.? (?=${MONTHS})`, "g"),
  /\b\d{1,2}(st|nd|rd|th)\b/g,
  /\b(january|february|march|april|june|july|august|september|october|november|december) \d{1,2}\b/g,
  /\b(street|avenue|road|square) \d+[a-z]?(?:\/\d+)?/g,
  /\b(ul|al|os|pl|ulica|aleja|aleje|osiedle|plac)\b\.? (?:[a-z.-]+ ){1,3}\d+[a-z]?(?:\/\d+)?/g,
];

function quantitiesText(text: string, delivery?: AgentTools["requestOrder"]["input"]["delivery"]): string {
  const street = delivery && "street" in delivery ? fold(delivery.street).trim() : "";
  const folded = street ? fold(text).replaceAll(street, " ") : fold(text);
  return NOT_QUANTITIES.reduce((left, pattern) => left.replace(pattern, " "), folded);
}

const numberWord = (value: number) => (NUMBER_WORDS[value] ? `|${NUMBER_WORDS[value]}` : "");
const ANY_NUMBER = `(?<![a-z\\d.,/-])(\\d+${Object.keys(NUMBER_WORDS).map((value) => numberWord(Number(value))).join("")})(?! ?(mm|cm|g|gsm|ml|x|k|kart\\w*|ark\\w*|sheets?|pages?|mic|microns?)\\b)(?![\\d/.,])`;
const ADJECTIVE = "(?:(?!(?:i|oraz|a|and|plus)\\b)[a-z]+ )?";

// "Copy paper A4 80 g, white" is paper, "Envelope DL with window" an envelope.
function countInEnglish(item: StockItem, customer: string): string[] {
  const named = item.name.split(/,| with | up to /)[0]?.split(/\s+/).filter((word) => /^[A-Za-z]?[a-z]{2,}$/.test(word) && !/^(mm|cm|unit)$/.test(word)) ?? [];
  const kind = englishStem(fold(named.at(-1) ?? ""));
  if (!kind) return [];
  const pack = `(?:${PACK_WORDS.source}|\\b(?:reams?|sets?)\\b) (?:of )?`;
  const packs = /\(\d/.test(item.unitPl) ? pack : `(?:${pack})?`;
  const between = "(?:(?!(?:and|plus|or|for|to|with|in)\\b)[a-z\\d-]+ ){0,3}";
  return [...customer.matchAll(new RegExp(`${ANY_NUMBER} ${packs}${between}${kind}`, "g"))].map((match) => match[1] ?? "");
}

/** Whether the customer gave a number for this product: "2 niszczarki", or in packs when it is sold in packs. */
function countGiven(item: StockItem, customer: string): "one" | "more" | undefined {
  const kind = fold(item.namePl).split(/[^a-z]+/)[0] ?? "";
  const stem = kind.slice(0, Math.max(3, kind.length - 2));
  const pack = `(?:${PACK_WORDS.source}|\\bryz\\w*) `;
  const packs = /\(\d/.test(item.unitPl) ? pack : `(?:${pack})?`;
  const given = [...customer.matchAll(new RegExp(`${ANY_NUMBER} ${ADJECTIVE}${packs}${ADJECTIVE}${stem}`, "g"))].map((match) => match[1] ?? "");
  if (customerLanguage(customer) === "en") given.push(...countInEnglish(item, customer));
  if (!given.length) return undefined;
  return given.some((number) => number === "1" || new RegExp(`^(${NUMBER_WORDS[1]})$`).test(number)) ? "one" : "more";
}

// Asked for four boxes with three in stock, the model sent a request for three on its own.
function changedQuantity(
  lines: { sku: string; quantity: number }[],
  said: Said,
  stock: Pick<Stock, "get">,
  delivery?: AgentTools["requestOrder"]["input"]["delivery"],
): string | undefined {
  const customer = quantitiesText(said.customer, delivery);
  const text = `${customer}\n${quantitiesText(said.answered, delivery)}`;
  const sameAsBefore = SAME_AS_BEFORE.test(customer);
  for (const { sku, quantity } of lines) {
    const word = NUMBER_WORDS[quantity];
    const item = stock.get(sku);
    const given = item && countGiven(item, customer);
    // One is what a customer means who names a product without a number.
    if ((sameAsBefore && !given) || (quantity === 1 && given !== "more")) continue;
    if (mentionsNumber(text, quantity) || (word && new RegExp(`\\b(${word})\\b`).test(text))) continue;
    return `Not sent: the customer has not agreed to ${quantity} × ${item?.namePl ?? sku}. Say what can be supplied and when, ask whether that quantity is right, and wait for their answer.`;
  }
  return undefined;
}

function withoutWrites(deps: AgentDeps): AgentDeps {
  const desk: Desk = {
    customers: { ...deps.customers, add: async (customer) => ({ ...customer, id: "CUS-NEW" }) },
    orderRequests: {
      ...deps.orderRequests,
      send: async (draft, createdAt) =>
        alreadySent(await deps.orderRequests.ofCustomer(draft.customer.id), draft) ?? {
          request: { ...draft, id: "OR-NEW", status: "open", createdAt: createdAt.toISOString() },
        },
      amend: async (id, change) => {
        const request = await deps.orderRequests.get(id);
        return request ? { ok: true, request: { ...request, ...change(request) } } : { ok: false, reason: "not_found" };
      },
    },
  };
  return { ...deps, ...desk, openingAccount: (work) => work(desk) };
}

// `secondRequest` is the model's word for what the customer said, so it counts only once they have written after
// this chat named the open request.
function unwantedSecond(input: AgentTools["requestOrder"]["input"], output: AgentTools["requestOrder"]["output"], messages: ModelMessage[]): string | undefined {
  if (!output.alreadyOpen) return undefined;
  const reply = messages.findLastIndex((message) => message.role === "user");
  const told = messages.slice(0, reply).some((message) => message.role !== "user" && JSON.stringify(message.content).includes(output.request.id));
  return input.secondRequest && told ? undefined : `Not sent: ${alreadyOpenNote(output.request)}`;
}

/** TOOL_APPROVAL, and then a trial run: the customer never confirms a card for a request the tool would refuse. */
export function createOrderApproval(deps: AgentDeps, today: Date, proofs?: ProofAttempts) {
  const trial = createTools(withoutWrites(deps), undefined, today, { proofs });

  async function check<Output>(
    status: ApprovalStatus,
    lines: { sku: string; quantity: number }[],
    run: () => Promise<Output>,
    refused: (output: Output) => string | undefined,
    assumed: (said: Said, stock: Stock) => string | undefined | Promise<string | undefined>,
    { toolCallId, messages }: ApprovalOptions,
  ): Promise<ApprovalStatus> {
    if (status !== "user-approval" || inHistory(messages, toolCallId)) return status;
    const deny = (reason: string): ApprovalStatus => {
      releaseConfirmation(messages, toolCallId);
      return { type: "denied", reason };
    };
    let output: Output;
    try {
      output = await run();
    } catch (error) {
      if (error instanceof Refusal) return deny(`Not sent, ${error.refusal.code}: ${error.refusal.message}`);
      throw error;
    }
    const reason = refused(output);
    if (reason) return deny(reason);
    const stock = await deps.inventory.stock();
    const guessed = await assumed(saidSoFar(messages), stock);
    if (guessed) return deny(guessed);
    const pack = unexplainedPack(lines, messages, stock);
    return pack ? deny(pack) : status;
  }

  const tryOut = <Name extends "requestOrder" | "amendOrderRequest">(name: Name, input: AgentTools[Name]["input"], { toolCallId, messages }: ApprovalOptions) =>
    (trial[name].execute as unknown as (input: unknown, options: object) => Promise<AgentTools[Name]["output"]>)(input, { toolCallId, messages, context: {} });
  return {
    requestOrder: (input: AgentTools["requestOrder"]["input"], call: ApprovalOptions) =>
      check(TOOL_APPROVAL.requestOrder(input, call), input.lines, () => tryOut("requestOrder", input, call), (output) => unwantedSecond(input, output, call.messages), async (said, stock) => (await unconfirmedCompany(input, said, deps)) ?? assumedAddress(input, said) ?? forgottenCartridge(input.lines, said, stock) ?? changedQuantity(input.lines, said, stock, input.delivery), call),
    amendOrderRequest: (input: AgentTools["amendOrderRequest"]["input"], call: ApprovalOptions) =>
      check(TOOL_APPROVAL.amendOrderRequest(input, call), input.lines ?? [], () => tryOut("amendOrderRequest", input, call), () => undefined, (said, stock) => changedQuantity(input.lines ?? [], said, stock), call),
  };
}
