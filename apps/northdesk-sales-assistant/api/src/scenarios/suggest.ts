import type { AgentTools } from "../../../shared/types.ts";
import { createCatalogueIndex } from "../backoffice/catalogue.ts";
import { tokens } from "../backoffice/catalogueText.ts";
import { PRODUCTS } from "../data.ts";
import { detectLanguage, fold } from "./text.ts";
import type { AvailabilityExpectation, ConversationExpectation, IdentifyExpectation, Suggestion, ToolExpectation } from "./types.ts";
import { createWorld, DEFAULT_TODAY } from "./world.ts";

const words = (...lines: string[]) => new Set(lines.join(" ").split(" "));

const UNIT_WORDS = words(
  "ryza ryzy ryz ryzach ryzami szt sztuk sztuki sztuka sztuke",
  "op opak opakowanie opakowania opakowan karton kartony kartonow kartonu",
  "pudelko pudelka pudelek paczka paczki paczek zestaw zestawy zestawow",
  "komplet komplety kompletow blok bloki blokow rolka rolki rolek",
  "ream reams pcs piece pieces box boxes pack packs unit units",
);

// Words that carry the request, not the product. "do", "z" and "na" stay inside a phrase: catalogue
// phrases such as "papier do drukarki" and "koperta z okienkiem" need them.
const FILLER = words(
  "dzien dobry witam czesc hej halo siema wieczor",
  "prosze poprosze potrzebuje potrzebujemy potrzebowalbym potrzebowalabym chcialbym chcialabym chce chcemy",
  "zamowic zamowienie zamawiam zamawiamy zamowimy zamowilbym wezme wezmiemy biore bierzemy dorzuc dorzucic dodac szukam szukamy",
  "macie masz mozna czy jest sa bedzie beda mamy jeszcze tez takze rowniez jednak wtedy razem tu jestem jestesmy",
  "stanie magazynie dostepne dostepny dostepna dostepnosc reki",
  "nam mi nas dla biura firmy pilnie jutro dzisiaj ile kosztuje kosztuja cena koszt wyjdzie kiedy",
  "a ok okej dzieki dziekuje pozdrawiam super to samo co sie przyda tego",
  "dajcie daj dacie rabat rabatu znizke znizki upust upustu",
  "hi hello please we need i need you have",
);
const EDGE_WORDS = words("do z na w o od dla i a to te ten ta");

const QUANTITY = /^\d{1,5}$/;
const SIZE_AFTER = /^(mm|cm|m|g|gr|gram|ml|mikron\p{L}*|kartek|ark|%|cyfr|x|×)$/u;
const INDEX = createCatalogueIndex(PRODUCTS);

function bare(word: string): string {
  return fold(word).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

export type Request = { product: string; quantity?: number };

/** The product words and the quantity in one part of a customer's message, as written; sizes such as "75 mm" stay in the product. */
export function readRequest(segment: string): { product?: string; quantity?: number; unit?: string } {
  const all = segment.replace(/\bdo you have\b/giu, " ").split(/\s+/).filter(Boolean);
  let quantity: number | undefined;
  let unit: string | undefined;
  const kept: string[] = [];
  for (let index = 0; index < all.length; index += 1) {
    const word = all[index] ?? "";
    const plain = bare(word);
    const next = bare(all[index + 1] ?? "");
    const previous = bare(all[index - 1] ?? "");
    const number = word.replace(/[.,;:!?]+$/u, "");
    if (quantity === undefined && QUANTITY.test(number) && !SIZE_AFTER.test(next) && !/^[x×]$/.test(previous)) {
      quantity = Number(plain);
      if (UNIT_WORDS.has(next)) {
        unit = next;
        index += 1;
      }
      continue;
    }
    if (!plain || word.includes("%") || FILLER.has(plain) || (UNIT_WORDS.has(plain) && plain !== "x")) continue;
    kept.push(word.replace(/^[„"'(]+|[?!.,;:)"'”]+$/gu, ""));
  }
  while (kept.length && EDGE_WORDS.has(bare(kept[0] ?? ""))) kept.shift();
  while (kept.length && EDGE_WORDS.has(bare(kept.at(-1) ?? ""))) kept.pop();
  const product = kept.join(" ").trim();
  return {
    ...(product && /\p{L}/u.test(product) && { product }),
    ...(quantity !== undefined && quantity > 0 && { quantity }),
    ...(unit && { unit }),
  };
}

/** A message split into the parts that each name one product: "30 ryz A4, 5 tonerów i koperty DL" is three. */
export function splitRequests(message: string): string[] {
  return message
    .split(/[\n;+]|[.?!]+(?=\s+\p{Lu}|\s*$)|(?<!\d),|,(?!\d)|\s(?:i|oraz|plus|and|a\s+tak[zż]e|a\s+te[zż])\s/u)
    .map((part) => part?.trim() ?? "")
    .filter(Boolean);
}

/**
 * True when a catalogue product matches at least half of the words exactly; a match on a word's start
 * or on the category alone is noise, and so is one product word in a sentence about something else.
 */
export function namesAProduct(product: string): boolean {
  const coverage = INDEX.rank(product)[0]?.coverage ?? 0;
  return coverage >= 1 && coverage >= tokens(product).length / 2;
}

const TAX_ID = /(?<![\d])(?:PL\s?)?(\d{3}[-\s]?\d{3}[-\s]?\d{2}[-\s]?\d{2}|\d{10})(?!\d)/iu;
const EMAIL = /(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+/u;

function identifiersIn(message: string): IdentifyExpectation["identifiers"] | undefined {
  const taxId = TAX_ID.exec(message)?.[0]?.trim();
  const email = EMAIL.exec(message)?.[0];
  if (!taxId && !email) return undefined;
  return { ...(taxId && { taxId }), ...(email && { email }) };
}

function stripIdentifiers(message: string): string {
  return message.replace(EMAIL, " ").replace(new RegExp(TAX_ID.source, "giu"), " ").replace(/\bNIP\b:?/giu, " ");
}

export function proposeAvailability(
  request: Request,
  result: AgentTools["checkAvailability"]["output"],
): Omit<AvailabilityExpectation, "id" | "turn"> {
  const expectation: Omit<AvailabilityExpectation, "id" | "turn"> = {
    kind: "availability",
    product: request.product,
    ...(request.quantity !== undefined && { quantity: request.quantity }),
    status: result.status,
  };
  if (result.product) expectation.sku = result.product.sku;
  if (result.status === "partial" || result.status === "out_of_stock") {
    if (result.availableNow !== undefined) expectation.availableNow = result.availableNow;
    if (result.missing !== undefined) expectation.missing = result.missing;
    if (request.quantity !== undefined) expectation.orderOption = result.orderOption?.source ?? "none";
  }
  // A not_found with candidates means the kind exists but not the variant asked for; the question has to offer them.
  if (result.candidates?.length) expectation.candidatesInclude = result.candidates.map((item) => item.sku);
  return expectation;
}

function soldIn(product: string, unit: string): boolean {
  const item = INDEX.rank(product)[0]?.item;
  if (!item || unit === "x") return false;
  return fold(item.unitPl).startsWith(unit.slice(0, Math.min(3, unit.length)));
}

/** Product requests in each message. A bare quantity ("2 szt.", "a jednak 60") belongs to the product just named. */
export function readRequests(turns: { text: string }[]): { turn: number; request: Request }[] {
  const found: { turn: number; request: Request }[] = [];
  for (const [turn, { text }] of turns.entries()) {
    const own: Request[] = [];
    for (const segment of splitRequests(stripIdentifiers(text))) {
      const { product, quantity, unit } = readRequest(segment);
      // With a quantity, words the catalogue does not know are still a product request ("3 opakowania kawy").
      if (product && (namesAProduct(product) || quantity !== undefined)) {
        const same = own.findIndex((item) => fold(item.product) === fold(product));
        if (same >= 0) own.splice(same, 1);
        own.push({ product, ...(quantity !== undefined && { quantity }) });
        continue;
      }
      if (quantity === undefined) continue;
      const last = own.at(-1);
      if (last && last.quantity === undefined) {
        last.quantity = quantity;
        continue;
      }
      const before = [...found].reverse().filter((item) => item.turn < turn).map((item) => item.request);
      // "a jednak 40 ryz" after paper and toner means the paper: the unit names the product.
      const earlier = last ?? before.find((item) => unit !== undefined && soldIn(item.product, unit)) ?? before[0];
      if (!earlier) continue;
      if (last) last.quantity = quantity;
      else own.push({ product: earlier.product, quantity });
    }
    for (const request of own) found.push({ turn, request });
  }
  return found;
}

/**
 * Proposes tool-level expectations for a draft from what the tools actually find for each customer
 * message: every product request becomes an availability expectation, a tax id or e-mail a customer
 * lookup. Everything comes back marked `suggested` for a person to confirm, edit or remove. No model.
 */
export async function suggestExpectations(turns: { text: string }[], today = DEFAULT_TODAY): Promise<Suggestion> {
  const world = createWorld(today);
  const tools: ToolExpectation[] = [];
  let next = 1;
  const id = () => `s${next++}`;

  for (const [turn, { text }] of turns.entries()) {
    const identifiers = identifiersIn(text);
    if (!identifiers) continue;
    const call = await world.call("identifyCustomer", identifiers);
    if (!call.ok) continue;
    const output = call.output as AgentTools["identifyCustomer"]["output"];
    tools.push({
      id: id(),
      kind: "identify",
      identifiers,
      status: output.status,
      ...(output.customer && { customerId: output.customer.id }),
      ...(output.candidates?.length && { candidatesInclude: output.candidates.map((item) => item.id) }),
      suggested: true,
      turn,
    });
  }

  for (const { turn, request } of readRequests(turns)) {
    const call = await world.call("checkAvailability", request);
    if (!call.ok) continue;
    const result = call.output as AgentTools["checkAvailability"]["output"];
    tools.push({ id: id(), ...proposeAvailability(request, result), suggested: true, turn });
  }
  tools.sort((a, b) => (a.turn ?? 0) - (b.turn ?? 0));

  const language = detectLanguage(turns.map((turn) => turn.text).join("\n"));
  const conversation: ConversationExpectation[] = language ? [{ id: id(), kind: "language", language, suggested: true }] : [];
  return { tools, conversation };
}
