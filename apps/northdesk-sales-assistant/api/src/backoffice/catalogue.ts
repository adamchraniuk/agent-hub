import type { CatalogueItem, Product, StockItem } from "../../../shared/types.ts";
import {
  bestMatch,
  correctedToken,
  EXACT,
  fold,
  isAttributeLike,
  isBareNumber,
  isFiller,
  queryTokens,
  tokenMatch,
  tokens,
  type QueryToken,
  type Token,
} from "./catalogueText.ts";
import { DEVICES } from "./compatibilityData.ts";
import { brandNamed, codeKey, deviceKindOf, devicesNamed, isDeviceWord, sizeCode, type DeviceEntry } from "./devices.ts";
import { addWorkingDays } from "./workingDays.ts";

/** Polish VAT on office supplies. */
export const VAT_RATE = 0.23;

const KIND_WEIGHT = 2;

/** `coverage`: how many words of the query the product matches, by what it is or by its name. */
export type Ranked<Item extends Product> = { item: Item; score: number; coverage: number };

export type Resolution<Item extends Product> =
  | { kind: "found"; item: Item }
  | { kind: "ambiguous"; candidates: Item[] }
  /** `candidates`: products of the kind asked for, when none has the format, size or colour asked for. */
  | { kind: "none"; candidates: Item[] };

type Entry<Item extends Product> = {
  item: Item;
  position: number;
  sku: string;
  /** Source of a pattern for the cartridge code in a query, with or without its hyphen: "TN-2420", "tn 2420", "TN2420". */
  code?: string;
  kinds: Token[][];
  attributes: Token[];
};

type Evaluation<Item extends Product> = {
  item: Item;
  position: number;
  score: number;
  coverage: number;
  /** A format, size, colour or other catalogue word asked for that this product does not have. */
  missing: boolean;
  /** A word no product in the catalogue uses ("toaletowy", "stretch"): the customer means something else. */
  unknown: boolean;
};

export type CatalogueIndex<Item extends Product> = {
  rank(query: string): Ranked<Item>[];
  resolve(query: string, limit: number): Resolution<Item>;
};

// Search decision: a product is found by what it is, not by any word in its name. What it is: its head
// noun (the first word of its Polish name, written to start with it) and its keywords, each of which
// names the product ("papier ksero", "toner czarny", "flamastry"). A kind must start in the part of the
// query before the first preposition, so "etykiety do drukarki etykiet" asks for labels, not the printer.
// Every other word of the query must then be explained by the product's name or keywords, compared by
// stem only (no shared prefixes, no category). A word it cannot explain rules the product out: a format,
// size or colour, or a word other products use, means another variant, and when that rules out the whole
// kind the answer is "not found" with that kind's products as candidates ("papier A5", "długopis
// zielony"); a word no product uses means another product altogether ("papier toaletowy"), with no
// candidates. Words after a preposition that other products use are context ("toner do drukarki"),
// unless they name another product specifically ("etykiety do drukarki etykiet": labels for the label
// printer, which are not the A4 sheets); requests, units and bare quantities are ignored. Products that remain are scored by the query words
// their kinds cover (2 each) plus the words their names explain (1 each); one top score is a clear
// winner, a tie is a question for the customer. A keyword such as "papier a4" on the plain white paper is
// how a family gets its default.
export function createCatalogueIndex<Item extends Product>(items: Item[], devices: DeviceEntry[] = DEVICES): CatalogueIndex<Item> {
  const entries: Entry<Item>[] = items.map((item, position) => {
    const head = tokens(item.namePl).slice(0, 1);
    const keywordKinds = item.keywords.map(tokens).filter((kind) => kind.length > 0);
    return {
      item,
      position,
      sku: fold(item.sku),
      ...(item.cartridgeCode && { code: codePattern(item.cartridgeCode) }),
      kinds: head.length ? [head, ...keywordKinds] : keywordKinds,
      attributes: [...tokens(item.name), ...tokens(item.namePl), ...keywordKinds.flat()],
    };
  });
  const vocabulary = new Set(
    entries.flatMap((entry) => [...entry.attributes, ...entry.kinds.flat()]).flatMap((word) => word.forms),
  );
  const spelled = entries.flatMap((entry) => [...entry.attributes, ...entry.kinds.flat()]);
  const known = (word: Token) => word.forms.some((form) => vocabulary.has(form));

  // "do drukarki etykiet" and "do drukarki termicznej" name another product by its kind and at least one
  // more of its own words, so they say what the product must be for; a bare "do drukarki" is only context.
  function qualifiers(asked: QueryToken[]): Set<Entry<Item>> {
    const complement = asked.filter((word) => word.complement);
    const named = new Set<Entry<Item>>();
    for (const entry of entries) {
      const ownKind = entry.kinds.some((kind) =>
        kind.every((part) => complement.some((word) => tokenMatch(word, part) === EXACT)),
      );
      if (!ownKind) continue;
      const described = complement.filter(
        (word) =>
          entry.kinds.some((kind) => kind.some((part) => tokenMatch(word, part) === EXACT)) ||
          bestMatch(word, entry.attributes) > 0,
      );
      if (described.length >= 2) named.add(entry);
    }
    return named;
  }

  // A toner, ink or drum asked for with a printer brand or model ("toner czarny do brother", "tusz do Epson
  // L3250") is a compatibility question names cannot answer: every cartridge of that kind stays a candidate,
  // so the answer is "not found as asked, but we sell these" and never "we do not sell toners".
  function evaluate(
    entry: Entry<Item>,
    asked: QueryToken[],
    named: Set<Entry<Item>>,
    forDevice: boolean,
  ): Evaluation<Item> | undefined {
    const matched = entry.kinds.filter(
      (kind) =>
        kind.every((part) => asked.some((word) => tokenMatch(word, part) === EXACT)) &&
        asked.some((word) => !word.complement && tokenMatch(word, kind[0] as Token) === EXACT),
    );
    if (!matched.length) return undefined;
    const kindWords = matched.flat();
    let covered = 0;
    let explained = 0;
    let missing = false;
    let unknown = false;
    for (const word of asked) {
      if (kindWords.some((part) => tokenMatch(word, part) === EXACT)) {
        covered += 1;
        continue;
      }
      if (bestMatch(word, entry.attributes) > 0) {
        explained += 1;
        continue;
      }
      if (isBareNumber(word)) continue;
      if (forDevice && entry.code) missing = true;
      else if (isAttributeLike(word)) missing = true;
      else if (!known(word)) unknown = true;
      else if (!word.purpose || [...named].some((other) => other !== entry)) missing = true;
    }
    return {
      item: entry.item,
      position: entry.position,
      score: KIND_WEIGHT * covered + explained,
      coverage: covered + explained,
      missing,
      unknown,
    };
  }

  const printers = devices.filter((device) => deviceKindOf(device) === "printer");
  const tableBrands = [...new Set(printers.map((device) => device.brand))];
  const tableCodes = [...new Set(printers.flatMap((device) => Object.values(device.cartridges).flat()).map(codeKey))];

  // A cartridge code, model or brand the compatibility table knows narrows cartridges to those codes, so
  // "toner hp" or "toner CF259A" does not list Brother replacements; a brand the table does not know
  // leaves them all.
  function codesForDevices(query: string, asked: QueryToken[]): Set<string> | undefined {
    const size = sizeCode(query);
    if (size) return new Set([codeKey(size)]);
    const compact = codeKey(query);
    const codes = tableCodes.filter((code) => compact.includes(code));
    if (codes.length) return new Set(codes);
    const models = devicesNamed(query, devices);
    const brands = new Set(asked.flatMap((word) => brandNamed(word.forms[0] ?? "", tableBrands) ?? []));
    const chosen = models.length ? models : printers.filter((device) => brands.has(device.brand));
    if (!chosen.length) return undefined;
    return new Set(chosen.flatMap((device) => Object.values(device.cartridges).flat()).map(codeKey));
  }

  // Spelling is corrected only when the words as typed match nothing at all, so a correct word for something
  // Northdesk does not sell is compared as it is first.
  function evaluateAll(query: string) {
    const asked = queryTokens(query).filter((word) => !isFiller(word));
    const result = evaluateWords(query, asked);
    if (result.otherVariants.length) return result;
    const corrected = asked.map((word) => {
      const fixed = known(word) || isAttributeLike(word) ? undefined : correctedToken(word, spelled);
      return fixed ? { ...word, forms: fixed.forms } : word;
    });
    return corrected.some((word, index) => word !== asked[index]) ? evaluateWords(query, corrected) : result;
  }

  function evaluateWords(query: string, asked: QueryToken[]) {
    const named = qualifiers(asked);
    const compact = codeKey(query);
    const forDevice = asked.some((word) => word.forms.some(isDeviceWord)) || tableCodes.some((code) => compact.includes(code));
    const allowed = forDevice || sizeCode(query) ? codesForDevices(query, asked) : undefined;
    const evaluations = (asked.length ? entries.flatMap((entry) => evaluate(entry, asked, named, forDevice) ?? []) : []).filter(
      (hit) => !allowed || !hit.item.fitsDevice || allowed.has(codeKey(hit.item.fitsDevice.code)),
    );
    const order = (a: Evaluation<Item>, b: Evaluation<Item>) => b.score - a.score || a.position - b.position;
    return {
      full: evaluations.filter((hit) => !hit.missing && !hit.unknown).sort(order),
      otherVariants: evaluations.filter((hit) => !hit.unknown).sort(order),
    };
  }

  function named(query: string): { items: Item[]; rest: string } {
    let rest = fold(query);
    const items: Item[] = [];
    for (const entry of entries) {
      const pattern = new RegExp(`(^|[^a-z0-9-])${entry.sku}(?=$|[^a-z0-9-])`, "g");
      if (!pattern.test(rest)) continue;
      items.push(entry.item);
      rest = rest.replace(pattern, "$1 ");
    }
    for (const entry of entries) {
      if (!entry.code || items.includes(entry.item)) continue;
      const pattern = new RegExp(entry.code, "g");
      if (!pattern.test(rest)) continue;
      items.push(entry.item);
      rest = rest.replace(pattern, "$1 ");
    }
    return { items, rest };
  }

  return {
    rank(query) {
      const { items: bySku, rest } = named(query);
      const { full, otherVariants } = evaluateAll(rest);
      const byWords = (full.length ? full : otherVariants).filter((hit) => !bySku.includes(hit.item));
      return [
        ...bySku.map((item) => ({ item, score: Number.POSITIVE_INFINITY, coverage: Number.POSITIVE_INFINITY })),
        ...byWords.map(({ item, score, coverage }) => ({ item, score, coverage })),
      ];
    },
    resolve(query, limit) {
      const { items: bySku } = named(query);
      if (bySku.length === 1 && bySku[0]) return { kind: "found", item: bySku[0] };
      if (bySku.length > 1) return { kind: "ambiguous", candidates: bySku.slice(0, limit) };
      const { full, otherVariants } = evaluateAll(query);
      const [top] = full;
      if (!top) return { kind: "none", candidates: otherVariants.slice(0, limit).map((hit) => hit.item) };
      const tied = full.filter((hit) => hit.score === top.score);
      if (tied.length === 1) return { kind: "found", item: top.item };
      return { kind: "ambiguous", candidates: tied.slice(0, limit).map((hit) => hit.item) };
    },
  };
}

function codePattern(code: string): string {
  const parts = fold(code).match(/[a-z]+|\d+/g) ?? [];
  return `(^|[^a-z0-9])${parts.join("[\\s-]?")}(?=$|[^a-z0-9])`;
}

/** VAT on a net amount, rounded to the grosz once, on the total, as on an invoice. */
export function grossTotal(net: number): number {
  return Math.round(Math.round(net * 100) * (1 + VAT_RATE)) / 100;
}

// Reams and pads are what customers count; inside any other pack they count pieces, rolls or sheets.
export function piecesPerUnit(unitPl: string): number | undefined {
  if (/^(ryza|blok)\b/.test(unitPl)) return undefined;
  const match = /\((\d+)(?:\s*x\s*(\d+))?\s*(szt\.|bloczków|rolek|ark\.)\)/.exec(unitPl);
  if (!match) return undefined;
  const pieces = Number(match[1]) * (match[2] ? Number(match[2]) : 1);
  return pieces > 1 ? pieces : undefined;
}

/** The first working day a delivery can ship from: it has to be received first, and one already due counts as arriving today. */
export function restockShipDate(arrival: string, today: string): string {
  return addWorkingDays(arrival < today ? today : arrival, 1);
}

// The boundary between the warehouse and the customer: physical counts, reservations, count dates and
// shortfall stay on the server. A delivery first covers reservations the count does not, so only the
// rest of it is promised.
export function toCatalogueItem(item: StockItem, today: string): CatalogueItem {
  const pieces = piecesPerUnit(item.unitPl);
  const catalogueItem: CatalogueItem = {
    sku: item.sku,
    name: item.name,
    namePl: item.namePl,
    category: item.category,
    unit: item.unit,
    unitPl: item.unitPl,
    ...(pieces && { piecesPerUnit: pieces }),
    ...(item.cartridgeCode && { cartridgeCode: item.cartridgeCode }),
    ...(item.cartridgeType && { cartridgeType: item.cartridgeType }),
    ...(item.fitsDevice && { fitsDevice: { ...item.fitsDevice } }),
    unitPrice: item.unitPrice,
    unitPriceGross: grossTotal(item.unitPrice),
    available: item.available,
  };
  const promisable = item.restock ? item.restock.quantity - item.shortfall : 0;
  if (item.restock && promisable > 0) {
    catalogueItem.restock = { date: restockShipDate(item.restock.date, today), quantity: promisable };
  }
  return catalogueItem;
}
