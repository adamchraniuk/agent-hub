import { say } from "language";
import type { CustomerRef, DeliveryAddress, OrderRequest, OrderRequestLine } from "../../../shared/types.ts";
import { assessAvailability, deliveryDateFor, stockShipDate, totalFor, type AvailabilityContext } from "./availability.ts";
import { grossTotal, piecesPerUnit } from "./catalogue.ts";
import { fold } from "./catalogueText.ts";
import { MESSAGES, Refusal } from "./refusal.ts";
import { normalizeEmail } from "./identity.ts";
import type { OrderRequestDraft, PricedLines, SentRequest, Stock } from "./types.ts";

export const MAX_ORDER_LINES = 20;
export const MAX_LINE_QUANTITY = 10_000;

const thousands = (value: number, separator: string) => String(value).replace(/\B(?=(\d{3})+$)/g, separator);

export type RequestedLine = { sku: string; quantity: number };

export type PricedRequest = Omit<OrderRequestDraft, "contact" | "verification" | "delivery">;

export function draftOrderRequest(
  customer: CustomerRef,
  lines: RequestedLine[],
  inventory: Pick<Stock, "get">,
  context: AvailabilityContext,
): PricedRequest {
  return { customer, ...priceLines(lines, inventory, context) };
}

export function priceLines(
  lines: RequestedLine[],
  inventory: Pick<Stock, "get">,
  context: AvailabilityContext,
): PricedLines {
  if (!lines.length) throw new Refusal("invalid_request", say("Prośba o zamówienie musi zawierać co najmniej jeden produkt.", "An order request must contain at least one product."));
  if (lines.length > MAX_ORDER_LINES) {
    throw new Refusal(
      "invalid_request",
      say(
        `Jedna prośba o zamówienie może zawierać najwyżej ${MAX_ORDER_LINES} produktów. Proszę podzielić ją na kilka.`,
        `One order request can contain at most ${MAX_ORDER_LINES} products. Please split it into several.`,
      ),
    );
  }

  const seen = new Set<string>();
  let expectedDate = stockShipDate(context.today);
  let grosze = 0;
  const drafted: OrderRequestLine[] = lines.map(({ sku, quantity }) => {
    const item = inventory.get(sku);
    if (!item) throw new Refusal("unknown_product", MESSAGES.unknownProduct);
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > MAX_LINE_QUANTITY) {
      throw new Refusal(
        "invalid_request",
        say(
          `Ilość dla pozycji ${item.namePl} musi być liczbą całkowitą od 1 do ${thousands(MAX_LINE_QUANTITY, " ")}.`,
          `The quantity of ${item.name} must be a whole number from 1 to ${thousands(MAX_LINE_QUANTITY, ",")}.`,
        ),
      );
    }
    if (seen.has(item.sku)) {
      throw new Refusal("invalid_request", 
        say(
          `${item.namePl} występuje w prośbie dwa razy. Proszę podać go raz, z łączną ilością.`,
          `${item.name} is in the request twice. Please give it once, with the total quantity.`,
        ),
      );
    }
    seen.add(item.sku);

    const assessed = assessAvailability(item, quantity, context);
    const fromStock = Math.min(item.available, quantity);
    const toOrder = quantity - fromStock;
    // A request staff could not fulfil only creates a broken promise, so a line must be suppliable in full.
    if (toOrder > 0 && !assessed.orderOption) {
      throw new Refusal(
        "cannot_supply",
        fromStock > 0
          ? say(
              `${item.namePl}: możemy dostarczyć najwyżej ${fromStock} (${item.unitPl}); reszty nie da się zamówić u dostawcy.`,
              `${item.name}: we can supply at most ${fromStock} (${item.unit}); the rest cannot be ordered from the supplier.`,
            )
          : say(
              `${item.namePl}: brak na stanie i nie można zamówić u dostawcy.`,
              `${item.name}: out of stock and cannot be ordered from the supplier.`,
            ),
      );
    }
    const lineDate = assessed.shipDate ?? stockShipDate(context.today);
    if (lineDate > expectedDate) expectedDate = lineDate;
    grosze += Math.round(totalFor(quantity, item.unitPrice) * 100);
    const pieces = piecesPerUnit(item.unitPl);
    return {
      sku: item.sku,
      name: item.name,
      namePl: item.namePl,
      unitPl: item.unitPl,
      ...(pieces && { piecesPerUnit: pieces }),
      quantity,
      unitPrice: item.unitPrice,
      fromStock,
      toOrder,
      ...(toOrder > 0 && assessed.orderOption && { toOrderSource: assessed.orderOption.source }),
    };
  });

  const total = grosze / 100;
  return {
    lines: drafted,
    total,
    totalGross: grossTotal(total),
    expectedDate,
    deliveryDate: deliveryDateFor(expectedDate),
  };
}

// Lines already sent keep the split and price the customer confirmed; only the new lines are assessed
// against today's stock, and the whole request ships with its latest line, so an added line can move it later.
export function draftAmendment(
  request: OrderRequest,
  lines: RequestedLine[],
  inventory: Pick<Stock, "get">,
  context: AvailabilityContext,
  addedAt: Date,
): PricedLines {
  if (request.lines.length + lines.length > MAX_ORDER_LINES) {
    throw new Refusal(
      "invalid_request",
      say(
        `Jedna prośba o zamówienie może zawierać najwyżej ${MAX_ORDER_LINES} produktów, a ta ma już ${request.lines.length}. Pozostałe proszę wysłać w nowej prośbie.`,
        `One order request can contain at most ${MAX_ORDER_LINES} products, and this one already has ${request.lines.length}. Please send the others in a new request.`,
      ),
    );
  }
  for (const { sku } of lines) {
    const item = inventory.get(sku);
    if (!item) throw new Refusal("unknown_product", MESSAGES.unknownProduct);
    if (request.lines.some((line) => line.sku === item.sku)) {
      throw new Refusal(
        "invalid_request",
        say(
          `${item.namePl} jest już w tej prośbie. Dopisać można tylko nowe produkty; aby zmienić ilość, trzeba wycofać tę prośbę i wysłać nową z poprawionymi ilościami.`,
          `${item.name} is already in this request. Only new products can be added; to change a quantity, withdraw this request and send a new one with the right quantities.`,
        ),
      );
    }
  }

  const added = priceLines(lines, inventory, context);
  const expectedDate = added.expectedDate > request.expectedDate ? added.expectedDate : request.expectedDate;
  const total = (Math.round(request.total * 100) + Math.round(added.total * 100)) / 100;
  return {
    lines: [...request.lines, ...added.lines.map((line) => ({ ...line, addedAt: addedAt.toISOString() }))],
    total,
    totalGross: grossTotal(total),
    expectedDate,
    deliveryDate: deliveryDateFor(expectedDate),
  };
}

export function sameLines(a: Pick<OrderRequestLine, "sku" | "quantity">[], b: Pick<OrderRequestLine, "sku" | "quantity">[]): boolean {
  const key = (lines: typeof a) =>
    lines
      .map((line) => `${line.sku.toUpperCase()}:${line.quantity}`)
      .sort()
      .join(",");
  return key(a) === key(b);
}

type Asked = Pick<OrderRequestDraft, "customer" | "contact" | "lines" | "relatedOrderId" | "delivery">;

/** Of the same sender only: somebody else who guesses what a company ordered must not get its request back. */
export function findOpenDuplicate(requests: OrderRequest[], draft: Asked): OrderRequest | undefined {
  return requests.find(
    (request) =>
      request.status === "open" &&
      request.customer.id === draft.customer.id &&
      normalizeEmail(request.contact.email) === normalizeEmail(draft.contact.email) &&
      request.relatedOrderId === draft.relatedOrderId &&
      sameDelivery(request.delivery, draft.delivery) &&
      sameLines(request.lines, draft.lines),
  );
}

/**
 * What a customer who sends this gets instead of a new request. The click they already made, in whatever state its
 * request is now, is not news to them; the same order under another click is, unless they asked for a second one.
 */
export function alreadySent(requests: OrderRequest[], draft: Asked & Pick<OrderRequestDraft, "click">, second = false): SentRequest | undefined {
  const delivered = draft.click && requests.find((request) => request.click === draft.click && request.customer.id === draft.customer.id);
  if (delivered) return { request: delivered };
  const open = second ? undefined : findOpenDuplicate(requests, draft);
  return open && { request: open, alreadyOpen: true };
}

const POSTAL_CODE = /^(\d{2})-?(\d{3})$/;

function tidy(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

/** Trims every field and writes the postal code as NN-NNN; refuses one that is not a Polish postal code. */
export function normalizeDelivery(delivery: DeliveryAddress): DeliveryAddress {
  const code = POSTAL_CODE.exec(delivery.postalCode.replace(/\s+/g, ""));
  if (!code) throw new Refusal("invalid_request", MESSAGES.invalidPostalCode);
  const phone = delivery.phone === undefined ? "" : tidy(delivery.phone);
  return {
    recipient: tidy(delivery.recipient),
    street: tidy(delivery.street),
    postalCode: `${code[1]}-${code[2]}`,
    city: tidy(delivery.city),
    ...(phone && { phone }),
  };
}

export function sameDelivery(a: DeliveryAddress, b: DeliveryAddress): boolean {
  const key = (delivery: DeliveryAddress) =>
    [delivery.recipient, delivery.street, delivery.postalCode, delivery.city, delivery.phone ?? ""]
      .map((field) => fold(field).replace(/[^a-z0-9]+/g, ""))
      .join("|");
  return key(a) === key(b);
}
