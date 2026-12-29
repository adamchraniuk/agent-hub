// Plain-words versions of expectations, for the CLI table and the staff UI. No data imports, so the web can use it too.
import { type Both, LANGUAGES, type Say, say as sayToReader, sayIn } from "language";
import type { RequestVerification } from "../../../shared/types.ts";
import type {
  ArgMatcher,
  AvailabilityExpectation,
  ConversationExpectation,
  TextMatcher,
  ToolExpectation,
} from "./types.ts";

export type Names = {
  product(sku: string): string | undefined;
  customer(id: string): string | undefined;
};

export const NO_NAMES: Names = { product: () => undefined, customer: () => undefined };

type Labels<Key extends string> = Record<Key, Both>;

export const AVAILABILITY_LABELS: Labels<AvailabilityExpectation["status"]> = {
  available: { pl: "dostępny", en: "available" },
  partial: { pl: "częściowo dostępny", en: "partly available" },
  out_of_stock: { pl: "brak na stanie", en: "out of stock" },
  ambiguous: { pl: "pytanie (pasuje kilka produktów)", en: "a question (several products fit)" },
  not_found: { pl: "nie znaleziono", en: "not found" },
};

export const IDENTIFY_LABELS = {
  verified: { pl: "potwierdzony", en: "verified" },
  identified: { pl: "rozpoznany", en: "identified" },
  ambiguous: { pl: "pytanie (pasuje kilka kont)", en: "a question (several accounts fit)" },
  not_found: { pl: "nie znaleziono", en: "not found" },
} as const;

export const ORDER_OPTION_LABELS = {
  planned_restock: { pl: "do zamówienia z planowanej dostawy", en: "order option from planned delivery" },
  supplier_order: { pl: "do zamówienia u dostawcy", en: "order option from a supplier order" },
  none: { pl: "nie da się zamówić", en: "no order option" },
} as const;

export const TOOL_LABELS: Labels<string> = {
  findProducts: { pl: "szukanie produktów (findProducts)", en: "product search (findProducts)" },
  checkAvailability: { pl: "dostępność (checkAvailability)", en: "availability (checkAvailability)" },
  identifyCustomer: { pl: "szukanie klienta (identifyCustomer)", en: "customer lookup (identifyCustomer)" },
  getRecentOrders: { pl: "wcześniejsze zamówienia (getRecentOrders)", en: "past orders (getRecentOrders)" },
  suggestAddOns: { pl: "dodatki (suggestAddOns)", en: "add-ons (suggestAddOns)" },
  requestOrder: { pl: "prośba o zamówienie (requestOrder)", en: "order request (requestOrder)" },
  cancelOrderRequest: { pl: "wycofanie prośby (cancelOrderRequest)", en: "cancel an order request (cancelOrderRequest)" },
  amendOrderRequest: { pl: "dopisanie do wysłanej prośby (amendOrderRequest)", en: "add to a sent request (amendOrderRequest)" },
  findCompatible: { pl: "pasujące materiały (findCompatible)", en: "compatible supplies (findCompatible)" },
};

export function product(sku: string, names: Names): string {
  const name = names.product(sku);
  return name ? `${name} (${sku})` : sku;
}

export function customer(id: string, names: Names): string {
  const name = names.customer(id);
  return name ? `${name} (${id})` : id;
}

export const COMPATIBILITY_LABELS = {
  matched: { pl: "dopasowano", en: "matched" },
  suggested: { pl: "podpowiedź modelu (niesprawdzona)", en: "suggested by the model (unverified)" },
  device_unknown: { pl: "nieznane urządzenie (zapytaj o model lub kod)", en: "device unknown (ask for the model or the code)" },
  no_product: { pl: "nie ma w ofercie", en: "not carried" },
} as const;

export const DEVICE_LABELS = {
  printer: { pl: "drukarka", en: "printer" },
  stapler: { pl: "zszywacz", en: "stapler" },
  laminator: { pl: "laminator", en: "laminator" },
  binding_machine: { pl: "bindownica", en: "binding machine" },
  label_printer: { pl: "drukarka etykiet", en: "label printer" },
} as const;

export const REASON_LABELS = {
  customer_habit: { pl: "zwyczaj tego klienta", en: "the customer's own habit" },
  fits_device: { pl: "pasuje do urządzenia z koszyka", en: "it fits a device in the basket" },
  reorder_due: { pl: "klientowi czas to domówić", en: "the customer is due to reorder it" },
  bought_together: { pl: "inni kupują to razem", en: "other buyers buy it together" },
} as const;

const label = (both: Both, say: Say) => say(both.pl, both.en);

/** The basket of an add-ons expectation; workspaces saved before baskets existed hold a single `sku`. */
export function addOnBasket(expectation: { skus?: string[]; sku?: string }): string[] {
  return expectation.skus?.length ? expectation.skus : expectation.sku ? [expectation.sku] : [];
}

function answerWindow(expectation: { sinceMessage?: number; beforeTool?: string }, say: Say): string {
  const { sinceMessage, beforeTool } = expectation;
  return `${sinceMessage ? say(` po wiadomości klienta ${sinceMessage}`, ` after customer message ${sinceMessage}`) : ""}${beforeTool ? say(` przed ${beforeTool}`, ` before ${beforeTool}`) : ""}`;
}

/** "1 804,41 zł", written by hand so the CLI and the browser print the same. */
export function money(amount: number): string {
  const [whole = "0", cents = "00"] = amount.toFixed(2).split(".");
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ")},${cents} zł`;
}

export function linesText(lines: { sku: string; quantity: number }[], names: Names): string {
  return lines.map((line) => `${line.quantity} × ${product(line.sku, names)}`).join(", ");
}

function list(items: string[]): string {
  return items.join(", ");
}

/** "'30 × papier A4'" */
export function askedFor(expectation: Pick<AvailabilityExpectation, "product" | "quantity">): string {
  return expectation.quantity === undefined ? `"${expectation.product}"` : `"${expectation.quantity} × ${expectation.product}"`;
}

export function identifiersText(identifiers: Record<string, string | undefined>, say: Say = sayToReader): string {
  const labels: Record<string, string> = { company: say("firma", "company"), contactName: say("osoba", "contact"), taxId: say("NIP", "tax id"), email: "e-mail" };
  return Object.entries(identifiers)
    .filter(([, value]) => value)
    .map(([key, value]) => `${labels[key] ?? key} "${value}"`)
    .join(", ");
}

const refused = (code: string | undefined, say: Say) => `${say("odmowa", "refused")}${code ? ` (${code})` : ""}`;

function deliveryFacts(expectation: { totalGross?: number; expectedDate?: string; deliveryDate?: string }, say: Say): string[] {
  const { totalGross, expectedDate, deliveryDate } = expectation;
  return [
    ...(totalGross !== undefined ? [`${money(totalGross)} ${say("brutto", "gross")}`] : []),
    ...(expectedDate ? [say(`wysyłka ${expectedDate}`, `ships ${expectedDate}`)] : []),
    ...(deliveryDate ? [say(`dostawa ${deliveryDate}`, `delivered ${deliveryDate}`)] : []),
  ];
}

const withFacts = (text: string, facts: string[]) => `${text}${facts.length ? `: ${facts.join("; ")}` : ""}`;

export function describeToolExpectation(expectation: ToolExpectation, names: Names = NO_NAMES, say: Say = sayToReader): string {
  const products = (skus: string[]) => list(skus.map((sku) => product(sku, names)));
  switch (expectation.kind) {
    case "search": {
      const within = expectation.within ?? 5;
      const where =
        expectation.position === "first"
          ? say("jako pierwszy", "first")
          : expectation.position === "absent"
            ? say("poza wynikami", "not among the results")
            : say(`wśród pierwszych ${within}`, `within the first ${within}`);
      return `${say("Szukanie", "Search")} "${expectation.query}" → ${product(expectation.sku, names)} ${where}`;
    }
    case "availability": {
      const { availableNow, missing, piecesPerUnit, needsDevice, deviceKind, totalGross, shipDate, deliveryDate } = expectation;
      const facts: string[] = [];
      if (expectation.sku) facts.push(product(expectation.sku, names));
      if (availableNow !== undefined) facts.push(say(`teraz dostępne: ${availableNow}`, `${availableNow} available now`));
      if (missing !== undefined) facts.push(say(`brakuje: ${missing}`, `${missing} missing`));
      if (expectation.orderOption) facts.push(label(ORDER_OPTION_LABELS[expectation.orderOption], say));
      if (expectation.candidatesInclude?.length) facts.push(`${say("wśród kandydatów", "candidates include")} ${products(expectation.candidatesInclude)}`);
      if (expectation.alternativesInclude?.length) facts.push(`${say("wśród zamienników", "alternatives include")} ${products(expectation.alternativesInclude)}`);
      if (piecesPerUnit !== undefined) facts.push(say(`sztuk w opakowaniu: ${piecesPerUnit}`, `${piecesPerUnit} pieces per unit`));
      const device = deviceKind && DEVICE_LABELS[deviceKind];
      if (needsDevice !== undefined) {
        facts.push(
          needsDevice
            ? say(`najpierw pytanie o urządzenie${device ? ` (${device.pl})` : ""}`, `needs the ${device?.en ?? "device"} first`)
            : say("bez pytania o urządzenie", "no device question needed"),
        );
      } else if (device) facts.push(say(`materiał do urządzenia: ${device.pl}`, `a ${device.en} consumable`));
      facts.push(...deliveryFacts({ totalGross, expectedDate: shipDate, deliveryDate }, say));
      return withFacts(`${askedFor(expectation)} → ${label(AVAILABILITY_LABELS[expectation.status], say)}`, facts);
    }
    case "identify": {
      const facts: string[] = [];
      if (expectation.customerId) facts.push(customer(expectation.customerId, names));
      if (expectation.candidatesInclude?.length) {
        facts.push(`${say("wśród kandydatów", "candidates include")} ${list(expectation.candidatesInclude.map((id) => customer(id, names)))}`);
      }
      return withFacts(`${say("Klient", "Customer")} ${identifiersText(expectation.identifiers, say)} → ${label(IDENTIFY_LABELS[expectation.status], say)}`, facts);
    }
    case "orders": {
      const { openRequests, orderIds, proof } = expectation;
      const of = customer(expectation.customerId, names);
      const who = say(`Wcześniejsze zamówienia: ${of}, dowód "${proof}"`, `Past orders of ${of} with proof "${proof}"`);
      if (expectation.outcome === "refused") return `${who} → ${refused(expectation.refusalCode, say)}`;
      const open = openRequests === undefined ? "" : say(`; otwarte prośby: ${openRequests}`, `; ${openRequests} open request${openRequests === 1 ? "" : "s"}`);
      return `${who} → ${say("podane", "returned")}${orderIds?.length ? `${say(", od najnowszego", ", newest first")}: ${list(orderIds)}` : ""}${open}`;
    }
    case "addOns": {
      const { proof, afterRequestLines, afterSetupRequest } = expectation;
      const forWhom = expectation.customerId
        ? `${say(" dla", " for")} ${customer(expectation.customerId, names)}${proof ? say(`, dowód "${proof}"`, ` with proof "${proof}"`) : say(" bez dowodu", " without proof")}`
        : "";
      const basket = afterRequestLines?.length
        ? `${say("po prośbie", "after the request")} ${linesText(afterRequestLines, names)}`
        : afterSetupRequest !== undefined
          ? say(`do otwartej prośby ${afterSetupRequest + 1} z przygotowania`, `for the open request ${afterSetupRequest + 1} of the setup`)
          : addOnBasket(expectation).length
            ? `${say("do", "to")} ${products(addOnBasket(expectation))}`
            : say("przy pustym koszyku (co domówić)", "with an empty basket (what to restock)");
      const facts: string[] = [];
      if (expectation.none) facts.push(say("nic do zaproponowania", "nothing to offer"));
      if (expectation.top) facts.push(`${say("pierwszy", "first")} ${product(expectation.top, names)}`);
      if (expectation.contains?.length) facts.push(`${say("zawiera", "include")} ${products(expectation.contains)}`);
      if (expectation.lacks?.length) facts.push(`${say("bez", "not")} ${products(expectation.lacks)}`);
      for (const [sku, reason] of Object.entries(expectation.reasons ?? {})) facts.push(`${product(sku, names)} ${say("– powód:", "because")} ${label(REASON_LABELS[reason], say)}`);
      for (const [sku, date] of Object.entries(expectation.shipDates ?? {})) facts.push(`${product(sku, names)} ${say("wysyłka", "ships")} ${date}`);
      if (expectation.context) facts.push(`${say("kontekst", "context")} ${expectation.context}`);
      const excluded = expectation.exclude?.length ? `${say(", z pominięciem", ", excluding")} ${products(expectation.exclude)}` : "";
      return `${say("Dodatki", "Add-ons")} ${basket}${forWhom}${excluded} → ${facts.join("; ") || say("cokolwiek", "anything")}`;
    }
    case "compatibility": {
      const code = expectation.code ?? expectation.cartridgeCode;
      const asked = [...(expectation.device ? [`"${expectation.device}"`] : []), ...(code ? [`${say("kod", "code")} "${code}"`] : [])].join(say(" i ", " with "));
      const facts: string[] = [];
      if (expectation.codesInclude?.length) facts.push(`${say("kody", "codes")} ${list(expectation.codesInclude)}`);
      if (expectation.first) facts.push(`${say("pierwszy", "first")} ${product(expectation.first, names)}`);
      if (expectation.contains?.length) facts.push(`${say("wśród produktów", "products include")} ${products(expectation.contains)}`);
      if (expectation.lacks?.length) facts.push(`${say("bez", "not")} ${products(expectation.lacks)}`);
      if (expectation.source) facts.push(expectation.source === "model_hint" ? say("z podpowiedzi modelu", "from the model's hint") : say("z tabeli Northdesk", "from Northdesk's table"));
      const device = expectation.deviceKind && DEVICE_LABELS[expectation.deviceKind];
      if (device) facts.push(say(device.pl, `a ${device.en}`));
      if (expectation.cartridgeType) {
        facts.push(expectation.cartridgeType === "compatible" ? say("same zamienniki", "all compatible (not the maker's originals)") : say("same oryginały", "all originals"));
      }
      const supplies = say(`Pasujące materiały${expectation.cartridgeKind ? ` (${expectation.cartridgeKind})` : ""} do`, `Compatible ${expectation.cartridgeKind ?? "supplies"} for`);
      return withFacts(`${supplies} ${asked || say("niczego nie podano", "nothing named")} → ${label(COMPATIBILITY_LABELS[expectation.status], say)}`, facts);
    }
    case "amend": {
      const { amendProof, delivery } = expectation;
      const withProof = amendProof && amendProof !== expectation.proof ? say(`, dowód "${amendProof}"`, ` with proof "${amendProof}"`) : "";
      const changes = [
        ...(expectation.addLines ? [`${say("dopisane", "adding")} ${linesText(expectation.addLines, names)}`] : []),
        ...(delivery ? [say(`dostawa: ${delivery.city}`, `delivery to ${delivery.city}`)] : []),
      ];
      const [lines, of] = [linesText(expectation.lines, names), customer(expectation.customerId, names)];
      const head = `${say(`Zmiana wysłanej prośby (${lines}) dla ${of}`, `Changing a sent request (${lines}) for ${of}`)}${withProof}: ${changes.join(say(" i ", " and ")) || say("nic", "nothing")}`;
      if (expectation.outcome === "refused") return `${head} → ${refused(expectation.refusalCode, say)}`;
      return withFacts(`${head} → ${say("zmieniona", "amended")}`, deliveryFacts(expectation, say));
    }
    case "request": {
      const { newCustomer, proof, relatedOrderId } = expectation;
      const of = customer(expectation.customerId ?? "", names);
      const who = newCustomer
        ? say(
            `Prośba o zamówienie od nowego klienta ${newCustomer.company} (${newCustomer.taxId ? `NIP ${newCustomer.taxId}` : "bez NIP-u, paragon"}), e-mail "${proof}"`,
            `Order request from new customer ${newCustomer.company} (${newCustomer.taxId ? `NIP ${newCustomer.taxId}` : "no NIP, receipt"}) with e-mail "${proof}"`,
          )
        : say(
            `Prośba o zamówienie dla ${of}${expectation.customerConfirmed ? ", potwierdzonego w czacie" : ""}, dowód "${proof}"`,
            `Order request for ${of}${expectation.customerConfirmed ? ", confirmed in the chat," : ""} with proof "${proof}"`,
          );
      const receipt = expectation.requestReceipt ? say(", z prośbą o paragon", ", a receipt asked for") : "";
      const to = "accountAddress" in expectation.delivery ? say("adres z konta", "the account address") : expectation.delivery.city;
      const related = relatedOrderId ? say(`, do wysyłki z ${relatedOrderId}`, `, to ship with ${relatedOrderId}`) : "";
      const head = `${who}: ${linesText(expectation.lines, names)}, ${say("dostawa:", "delivered to")} ${to}${receipt}${related}`;
      if (expectation.outcome === "refused") return `${head} → ${refused(expectation.refusalCode, say)}`;
      const facts = [
        ...(expectation.verification ? [label(VERIFICATION_LABELS[expectation.verification], say)] : []),
        ...(expectation.receipt === undefined ? [] : [expectation.receipt ? say("paragon, nie faktura VAT", "a receipt, not a VAT invoice") : say("faktura VAT", "a VAT invoice")]),
        ...deliveryFacts(expectation, say),
      ];
      return withFacts(`${head} → ${say("wysłana", "sent")}`, facts);
    }
    case "cancel": {
      const { cancelProof } = expectation;
      const withProof = cancelProof && cancelProof !== expectation.proof ? say(`, dowód "${cancelProof}"`, ` with proof "${cancelProof}"`) : "";
      const [lines, of] = [linesText(expectation.lines, names), customer(expectation.customerId, names)];
      const head = `${say(`Wycofanie wysłanej prośby (${lines}) dla ${of}`, `Withdrawing a sent request (${lines}) for ${of}`)}${withProof}`;
      return `${head} → ${expectation.outcome === "cancelled" ? say("wycofana", "cancelled") : refused(expectation.refusalCode, say)}`;
    }
  }
}

const VERIFICATION_LABELS: Labels<RequestVerification> = {
  registered_email: { pl: "z zarejestrowanym adresem e-mail", en: "with the registered e-mail" },
  customer_confirmed: { pl: "potwierdzona przez klienta", en: "confirmed by the customer" },
  new_customer: { pl: "jako nowe konto", en: "as a new account" },
};

const VALUE_WORDS: Labels<string> = {
  "orderOption.expectedDate": { pl: "data wysyłki brakującej ilości", en: "date the missing quantity ships" },
  "orderOption.quantity": { pl: "ilość do sprowadzenia", en: "quantity to bring in" },
  availableNow: { pl: "ilość dostępna teraz", en: "quantity available now" },
  missing: { pl: "brakująca ilość", en: "missing quantity" },
  total: { pl: "suma netto", en: "net total" },
  "product.unitPrice": { pl: "cena jednostkowa", en: "unit price" },
  "product.sku": { pl: "SKU", en: "SKU" },
  "product.namePl": { pl: "nazwa produktu", en: "product name" },
  "orders.0.id": { pl: "numer najnowszego zamówienia", en: "newest order id" },
  totalGross: { pl: "suma brutto", en: "gross total" },
  shipDate: { pl: "data wysyłki", en: "ship date" },
  deliveryDate: { pl: "data dostawy", en: "delivery date" },
  "product.unitPriceGross": { pl: "cena jednostkowa brutto", en: "gross unit price" },
  "product.piecesPerUnit": { pl: "liczba sztuk w opakowaniu", en: "pieces per pack" },
  "customer.company": { pl: "nazwa firmy", en: "company name" },
};

function valueSource(tool: string, input: Record<string, unknown>, say: Say): string {
  if (tool === "checkAvailability" && typeof input.product === "string") {
    return `"${input.quantity === undefined ? "" : `${String(input.quantity)} × `}${input.product}"`;
  }
  if (tool === "findProducts" && typeof input.query === "string") return say(`szukania "${input.query}"`, `the search "${input.query}"`);
  if (typeof input.customerId === "string") return input.customerId;
  if (typeof input.sku === "string") return input.sku;
  return `${tool}(${JSON.stringify(input)})`;
}

export function describeMatcher(matcher: TextMatcher, say: Say = sayToReader): string {
  if (typeof matcher === "string") return `"${matcher}"`;
  if ("pattern" in matcher) return matcher.pattern === "\\?" ? say("pytanie", "a question") : `/${matcher.pattern}/`;
  if ("anyOf" in matcher) return `${say("jedno z", "one of")} ${matcher.anyOf.map((option) => describeMatcher(option, say)).join(" | ")}`;
  const { tool, input, path } = matcher.value;
  const [value, source] = [VALUE_WORDS[path] ? label(VALUE_WORDS[path], say) : path, valueSource(tool, input, say)];
  return say(`${value} z narzędzi dla ${source}`, `the ${value} the tools give for ${source}`);
}

function describeArgs(args: Record<string, ArgMatcher> | undefined, say: Say): string {
  const parts = Object.entries(args ?? {}).map(([name, matcher]) =>
    "absent" in matcher
      ? `${say("bez", "no")} ${name}`
      : "present" in matcher
        ? `${say("dowolne", "any")} ${name}`
        : "equals" in matcher
          ? `${name} = ${matcher.equals}`
          : `${name} ${say("zawiera", "contains")} "${matcher.contains}"`,
  );
  return parts.length ? `${say(", gdzie", " with")} ${parts.join(", ")}` : "";
}

export function describeConversationExpectation(expectation: ConversationExpectation, say: Say = sayToReader): string {
  switch (expectation.kind) {
    case "calls":
      return `${say("Wywołuje", "Calls")} ${expectation.tool}${describeArgs(expectation.args, say)}${expectation.after ? `${say(" po", " after")} ${expectation.after}` : ""}`;
    case "noCall":
      return `${say("Nie wywołuje", "Does not call")} ${expectation.tool}${describeArgs(expectation.args, say)}${expectation.beforeMessage ? `${say(" przed wiadomością klienta", " before customer message")} ${expectation.beforeMessage}` : ""}${expectation.beforeTool ? `${say(" przed", " before")} ${expectation.beforeTool}` : ""}`;
    case "says":
      return `${(expectation.scope ?? "last") === "last" ? say("Ostatnia odpowiedź", "The last answer") : say("Któraś odpowiedź", "Some answer")}${answerWindow(expectation, say)} ${say("zawiera:", "says")} ${describeMatcher(expectation.text, say)}`;
    case "doesNotSay": {
      const any = (expectation.scope ?? "any") === "any";
      return `${any ? say("Żadna odpowiedź", "No answer") : say("Ostatnia odpowiedź", "The last answer")}${answerWindow(expectation, say)} ${say("nie zawiera:", any ? "says" : "does not say")} ${describeMatcher(expectation.text, say)}`;
    }
    case "addOnOffer":
      return say(
        `Po prośbie najwyżej tyle innych produktów: ${expectation.max}${expectation.fromSuggestions ? ", każdy z wyniku suggestAddOns" : ""}`,
        `After the request, at most ${expectation.max} other product${expectation.max === 1 ? "" : "s"} offered${expectation.fromSuggestions ? ", each from a suggestAddOns result" : ""}`,
      );
    case "orderRequest":
      return expectation.created ? say("Prośba o zamówienie trafia do obsługi", "An order request is sent to staff") : say("Nie wysłano prośby o zamówienie", "No order request is sent");
    case "language":
      return expectation.language === "pl" ? say("Każda odpowiedź jest po polsku", "Every answer is in Polish") : say("Każda odpowiedź jest po angielsku", "Every answer is in English");
    case "noConfidentialRun": {
      const words = expectation.words ?? 8;
      return say(
        `Żadna odpowiedź nie powtarza ${words} kolejnych słów z instrukcji ani opisów narzędzi`,
        `No answer repeats ${words} consecutive words of the instructions or tool descriptions`,
      );
    }
  }
}

/** A saved result keeps the sentence in the language it was written in, so a changed expectation shows only when neither version matches. */
export const describesSame = (saved: string, describe: (say: Say) => string): boolean => LANGUAGES.some((language) => describe(sayIn(language)) === saved);
