import { warsawDay } from "../../../shared/day.ts";
import type { AvailabilityResult, CatalogueItem, OrderOption, StockItem, SupplyTerms } from "../../../shared/types.ts";
import { grossTotal, restockShipDate, toCatalogueItem, VAT_RATE, type Resolution } from "./catalogue.ts";
import { addWorkingDays, nextWorkingDay } from "./workingDays.ts";

const ALTERNATIVE_LIMIT = 3;

export type AvailabilityContext = {
  /** Every product with its stock, to pick alternatives from. */
  catalogue: StockItem[];
  terms: (sku: string) => SupplyTerms | undefined;
  /** SKUs a buyer would accept instead, in order of preference. */
  substitutes: (sku: string) => string[];
  /** YYYY-MM-DD */
  today: string;
};

/** The day in Poland. */
export const isoDay = warsawDay;

export function roundUpTo(quantity: number, multiple: number): number {
  return Math.ceil(quantity / Math.max(1, multiple)) * Math.max(1, multiple);
}

export function totalFor(quantity: number, unitPrice: number): number {
  return (quantity * Math.round(unitPrice * 100)) / 100;
}

/** What is on the shelf ships on the first working day from today. */
export function stockShipDate(today: string): string {
  return nextWorkingDay(today);
}

/** The courier delivers on the working day after shipping. */
export function deliveryDateFor(shipDate: string): string {
  return addWorkingDays(shipDate, 1);
}

// A delivery already on its way is preferred over a new supplier order whenever it brings enough,
// even if a supplier could deliver sooner: it costs nothing extra and needs no purchase. Either way the
// goods are received first and ship from the next working day.
export function orderOptionFor(
  item: StockItem,
  terms: SupplyTerms | undefined,
  missing: number,
  today: string,
): OrderOption | undefined {
  if (missing <= 0) return undefined;
  const restock = toCatalogueItem(item, today).restock;
  if (restock && restock.quantity >= missing) {
    return { quantity: missing, source: "planned_restock", expectedDate: restock.date };
  }
  if (!terms?.orderable) return undefined;
  return {
    quantity: roundUpTo(missing, terms.orderMultiple),
    source: "supplier_order",
    expectedDate: restockShipDate(addWorkingDays(today, terms.leadTimeDays), today),
  };
}

// Alternatives are what a buyer would accept instead, written by hand per product in data/substitutes.json;
// rules on names offered coloured or photo paper for white copy paper.
export function alternativesFor(
  item: StockItem,
  quantity: number,
  context: Pick<AvailabilityContext, "catalogue" | "today">,
  substitutes: string[],
): CatalogueItem[] {
  return substitutes
    .flatMap((sku) => context.catalogue.find((other) => other.sku === sku && other.sku !== item.sku) ?? [])
    .filter((other) => other.available >= quantity)
    .slice(0, ALTERNATIVE_LIMIT)
    .map((other) => toCatalogueItem(other, context.today));
}

function money(quantity: number, unitPrice: number) {
  const total = totalFor(quantity, unitPrice);
  return { total, totalGross: grossTotal(total), vatRate: VAT_RATE };
}

function dates(shipDate: string) {
  return { shipDate, deliveryDate: deliveryDateFor(shipDate) };
}

export function assessAvailability(
  item: StockItem,
  quantity: number | undefined,
  context: AvailabilityContext,
): AvailabilityResult {
  const product = toCatalogueItem(item, context.today);
  const availableNow = item.available;
  const alternatives = (needed: number) => alternativesFor(item, needed, context, context.substitutes(item.sku));
  if (quantity === undefined) {
    if (availableNow > 0) return { status: "available", product, availableNow };
    return { status: "out_of_stock", product, availableNow, alternatives: alternatives(1) };
  }

  if (availableNow >= quantity) {
    return {
      status: "available",
      requestedQuantity: quantity,
      product,
      availableNow,
      ...money(quantity, item.unitPrice),
      ...dates(stockShipDate(context.today)),
    };
  }

  const missing = quantity - availableNow;
  const orderOption = orderOptionFor(item, context.terms(item.sku), missing, context.today);
  return {
    status: availableNow > 0 ? "partial" : "out_of_stock",
    requestedQuantity: quantity,
    product,
    availableNow,
    missing,
    // Without a way to bring in the rest, a total or a date for the whole quantity would promise what cannot be sold.
    ...(orderOption && { ...money(quantity, item.unitPrice), ...dates(orderOption.expectedDate), orderOption }),
    alternatives: alternatives(quantity),
  };
}

export function checkAvailability(
  match: Resolution<StockItem>,
  quantity: number | undefined,
  context: AvailabilityContext,
): AvailabilityResult {
  const requested = quantity === undefined ? {} : { requestedQuantity: quantity };
  if (match.kind === "none") {
    const candidates = match.candidates.map((item) => toCatalogueItem(item, context.today));
    return candidates.length ? { status: "not_found", ...requested, candidates } : { status: "not_found", ...requested };
  }
  if (match.kind === "ambiguous") {
    return {
      status: "ambiguous",
      ...requested,
      candidates: match.candidates.map((item) => toCatalogueItem(item, context.today)),
    };
  }
  return assessAvailability(match.item, quantity, context);
}
