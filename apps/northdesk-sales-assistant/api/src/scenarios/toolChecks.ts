import { inSpoken, say } from "language";
import type { AgentTools, AvailabilityResult, ConversationTurn } from "../../../shared/types.ts";
import {
  addOnBasket,
  AVAILABILITY_LABELS,
  COMPATIBILITY_LABELS,
  DEVICE_LABELS,
  customer,
  describeToolExpectation,
  IDENTIFY_LABELS,
  money,
  ORDER_OPTION_LABELS,
  product,
  REASON_LABELS,
  type Names,
} from "./describe.ts";
import type { ExpectationResult, ToolExpectation, ToolName } from "./types.ts";
import { TEST_DELIVERY, type ToolCallResult, type World } from "./world.ts";

export type ToolCheck = { result: ExpectationResult; turns: Extract<ConversationTurn, { type: "tool" }>[] };

type Output<Name extends ToolName> = AgentTools[Name]["output"];

const SEARCH_LIMIT = 5;

function toolTurn(tool: ToolName, call: ToolCallResult<ToolName>): ToolCheck["turns"][number] {
  return call.ok ? { type: "tool", tool, input: call.input, output: call.output } : { type: "tool", tool, input: call.input, error: call.error };
}

function sameId(a: string | undefined, b: string | undefined): boolean {
  return (a ?? "").trim().toUpperCase() === (b ?? "").trim().toUpperCase();
}

function refusedText(call: Extract<ToolCallResult<ToolName>, { ok: false }>): string {
  return `${say("odmowa", "refused")}${call.refusal ? ` (${call.refusal.code})` : ""}: ${call.message}`;
}

export function describeAvailability(result: AvailabilityResult, names: Names): string {
  const facts: string[] = [];
  if (result.product) facts.push(product(result.product.sku, names));
  if (result.product?.piecesPerUnit) facts.push(say(`sztuk w opakowaniu: ${result.product.piecesPerUnit}`, `${result.product.piecesPerUnit} pieces per unit`));
  if (result.availableNow !== undefined) facts.push(say(`teraz dostępne: ${result.availableNow}`, `${result.availableNow} available now`));
  if (result.missing !== undefined) facts.push(say(`brakuje: ${result.missing}`, `${result.missing} missing`));
  if (result.status === "partial" || result.status === "out_of_stock") {
    const option = result.orderOption;
    facts.push(option ? `${inSpoken(ORDER_OPTION_LABELS[option.source])} (${option.quantity})` : inSpoken(ORDER_OPTION_LABELS.none));
  }
  if (result.totalGross !== undefined) facts.push(`${money(result.totalGross)} ${say("brutto", "gross")}`);
  if (result.shipDate) facts.push(say(`wysyłka ${result.shipDate}`, `ships ${result.shipDate}`));
  if (result.deliveryDate) facts.push(say(`dostawa ${result.deliveryDate}`, `delivered ${result.deliveryDate}`));
  const device = result.deviceKind && DEVICE_LABELS[result.deviceKind];
  if (result.needsDevice) facts.push(say(`najpierw pytanie o urządzenie${device ? ` (${device.pl})` : ""}`, `needs the ${device?.en ?? "device"} first`));
  if (result.candidates?.length) facts.push(`${say("kandydaci", "candidates")} ${result.candidates.map((item) => product(item.sku, names)).join(", ")}`);
  if (result.alternatives?.length) facts.push(`${say("zamienniki", "alternatives")} ${result.alternatives.map((item) => product(item.sku, names)).join(", ")}`);
  return `${inSpoken(AVAILABILITY_LABELS[result.status])}${facts.length ? `: ${facts.join("; ")}` : ""}`;
}

function missingFrom(wanted: string[] | undefined, found: string[]): string[] {
  return (wanted ?? []).filter((sku) => !found.some((item) => sameId(item, sku)));
}

/** Fields of the expectation that the result contradicts. */
function availabilityDifferences(expected: Extract<ToolExpectation, { kind: "availability" }>, result: AvailabilityResult): string[] {
  const differs: string[] = [];
  if (result.status !== expected.status) differs.push("status");
  if (expected.sku !== undefined && !sameId(result.product?.sku, expected.sku)) differs.push(say("produkt", "product"));
  if (expected.availableNow !== undefined && result.availableNow !== expected.availableNow) differs.push(say("dostępne teraz", "available now"));
  if (expected.missing !== undefined && result.missing !== expected.missing) differs.push(say("brakuje", "missing"));
  if (expected.orderOption !== undefined && (result.orderOption?.source ?? "none") !== expected.orderOption) differs.push(say("możliwość zamówienia", "order option"));
  if (expected.piecesPerUnit !== undefined && (result.product?.piecesPerUnit ?? 1) !== expected.piecesPerUnit) differs.push(say("sztuk w opakowaniu", "pieces per unit"));
  if (expected.totalGross !== undefined && result.totalGross !== expected.totalGross) differs.push(say("suma brutto", "gross total"));
  if (expected.shipDate !== undefined && result.shipDate !== expected.shipDate) differs.push(say("data wysyłki", "ship date"));
  if (expected.deliveryDate !== undefined && result.deliveryDate !== expected.deliveryDate) differs.push(say("data dostawy", "delivery date"));
  if (expected.needsDevice !== undefined && (result.needsDevice ?? false) !== expected.needsDevice) differs.push(say("pytanie o urządzenie", "needs the device"));
  if (expected.deviceKind !== undefined && result.deviceKind !== expected.deviceKind) differs.push(say("rodzaj urządzenia", "device kind"));
  const candidates = missingFrom(expected.candidatesInclude, result.candidates?.map((item) => item.sku) ?? []);
  if (candidates.length) differs.push(say(`kandydaci (brak ${candidates.join(", ")})`, `candidates (no ${candidates.join(", ")})`));
  const alternatives = missingFrom(expected.alternativesInclude, result.alternatives?.map((item) => item.sku) ?? []);
  if (alternatives.length) differs.push(say(`zamienniki (brak ${alternatives.join(", ")})`, `alternatives (no ${alternatives.join(", ")})`));
  return differs;
}

function withDifferences(actual: string, differs: string[]): string {
  return differs.length ? `${actual} — ${say("różnice:", "differs in")} ${differs.join(", ")}` : actual;
}

async function checkOne(expectation: ToolExpectation, world: World, names: Names): Promise<ToolCheck> {
  const expected = describeToolExpectation(expectation, names);
  const finish = (calls: [ToolName, ToolCallResult<ToolName>][], pass: boolean, actual: string): ToolCheck => ({
    result: { expectationId: expectation.id, level: "tool", expected, actual, pass },
    turns: calls.map(([tool, call]) => toolTurn(tool, call)),
  });

  switch (expectation.kind) {
    case "search": {
      const call = await world.call("findProducts", { query: expectation.query });
      if (!call.ok) return finish([["findProducts", call]], false, say(`szukanie się nie udało: ${call.message}`, `the search failed: ${call.message}`));
      const matches = (call.output as Output<"findProducts">).matches;
      const index = matches.findIndex((item) => sameId(item.sku, expectation.sku));
      const within = Math.min(expectation.within ?? SEARCH_LIMIT, SEARCH_LIMIT);
      const pass =
        expectation.position === "first" ? index === 0 : expectation.position === "absent" ? index === -1 : index >= 0 && index < within;
      const found = matches.map((item, position) => `${position + 1}. ${product(item.sku, names)}`).join("; ");
      return finish([["findProducts", call]], pass, found || say("brak wyników", "no results"));
    }
    case "availability": {
      const input = { product: expectation.product, ...(expectation.quantity !== undefined && { quantity: expectation.quantity }) };
      const call = await world.call("checkAvailability", input);
      if (!call.ok) return finish([["checkAvailability", call]], false, say(`sprawdzenie się nie udało: ${call.message}`, `the check failed: ${call.message}`));
      const result = call.output as Output<"checkAvailability">;
      const differs = availabilityDifferences(expectation, result);
      return finish([["checkAvailability", call]], differs.length === 0, withDifferences(describeAvailability(result, names), differs));
    }
    case "identify": {
      const call = await world.call("identifyCustomer", expectation.identifiers);
      if (!call.ok) return finish([["identifyCustomer", call]], false, say(`wyszukanie się nie udało: ${call.message}`, `the lookup failed: ${call.message}`));
      const result = call.output as Output<"identifyCustomer">;
      const differs: string[] = [];
      if (result.status !== expectation.status) differs.push("status");
      if (expectation.customerId !== undefined && !sameId(result.customer?.id, expectation.customerId)) differs.push(say("klient", "customer"));
      const absent = missingFrom(expectation.candidatesInclude, result.candidates?.map((item) => item.id) ?? []);
      if (absent.length) differs.push(say(`kandydaci (brak ${absent.join(", ")})`, `candidates (no ${absent.join(", ")})`));
      const facts = [
        ...(result.customer ? [customer(result.customer.id, names)] : []),
        ...(result.candidates?.length ? [`${say("kandydaci", "candidates")} ${result.candidates.map((item) => customer(item.id, names)).join(", ")}`] : []),
      ];
      const actual = `${inSpoken(IDENTIFY_LABELS[result.status])}${facts.length ? `: ${facts.join("; ")}` : ""}`;
      return finish([["identifyCustomer", call]], differs.length === 0, withDifferences(actual, differs));
    }
    case "orders": {
      const call = await world.call("getRecentOrders", { customerId: expectation.customerId, proof: expectation.proof });
      if (!call.ok) {
        const pass =
          expectation.outcome === "refused" &&
          call.refusal !== undefined &&
          (!expectation.refusalCode || call.refusal.code === expectation.refusalCode);
        return finish([["getRecentOrders", call]], pass, refusedText(call));
      }
      const output = call.output as Output<"getRecentOrders">;
      const ids = output.orders.map((order) => order.id);
      const open = output.openRequests ?? [];
      const expectedIds = expectation.orderIds ?? [];
      const pass =
        expectation.outcome === "returned" &&
        expectedIds.every((id, index) => sameId(ids[index], id)) &&
        (expectation.openRequests === undefined || open.length === expectation.openRequests);
      const openText = `; ${say(`otwarte prośby: ${open.length}`, `${open.length} open request${open.length === 1 ? "" : "s"}`)}${open.length ? ` (${open.map((request) => request.lines.map((line) => `${line.quantity} × ${line.sku}`).join(", ")).join("; ")})` : ""}`;
      return finish([["getRecentOrders", call]], pass, `${say(`podano zamówień: ${ids.length}`, `returned ${ids.length} orders`)}${ids.length ? `: ${ids.join(", ")}` : ""}${openText}`);
    }
    case "addOns": {
      const calls: [ToolName, ToolCallResult<ToolName>][] = [];
      let afterRequestId: string | undefined = expectation.afterSetupRequest === undefined ? undefined : world.setupRequestIds[expectation.afterSetupRequest];
      if (expectation.afterSetupRequest !== undefined && !afterRequestId) {
        return finish([], false, say(`przygotowanie scenariusza nie ma prośby numer ${expectation.afterSetupRequest + 1}`, `the scenario setup has no request number ${expectation.afterSetupRequest + 1}`));
      }
      if (expectation.afterRequestLines?.length) {
        const sent = await world.call("requestOrder", {
          customerId: expectation.customerId,
          proof: expectation.proof,
          lines: expectation.afterRequestLines,
          delivery: TEST_DELIVERY,
        });
        calls.push(["requestOrder", sent]);
        if (!sent.ok) return finish(calls, false, say(`nie udało się wysłać prośby, po której mają być dodatki: ${sent.message}`, `the request to offer add-ons after could not be sent: ${sent.message}`));
        afterRequestId = (sent.output as Output<"requestOrder">).request.id;
      }
      const basket = addOnBasket(expectation as { skus?: string[]; sku?: string });
      const input = {
        skus: basket.length ? basket : (expectation.afterRequestLines ?? []).map((line) => line.sku),
        ...(expectation.customerId !== undefined && { customerId: expectation.customerId }),
        ...(expectation.proof !== undefined && { proof: expectation.proof }),
        ...(expectation.exclude?.length && { exclude: expectation.exclude }),
        ...(afterRequestId && { afterRequestId }),
      };
      const call = await world.call("suggestAddOns", input);
      calls.push(["suggestAddOns", call]);
      if (!call.ok) return finish(calls, false, say(`wyszukanie się nie udało: ${call.message}`, `the lookup failed: ${call.message}`));
      const result = call.output as Output<"suggestAddOns">;
      const suggestions = result.suggestions;
      const skus = suggestions.map((suggestion) => suggestion.product.sku);
      const has = (sku: string) => skus.some((candidate) => sameId(candidate, sku));
      const differs: string[] = [];
      if (expectation.none && skus.length) differs.push(say("lista nie jest pusta", "not empty"));
      if (expectation.top !== undefined && !sameId(skus[0], expectation.top)) differs.push(say("pierwsza propozycja", "first suggestion"));
      const missing = (expectation.contains ?? []).filter((sku) => !has(sku));
      if (missing.length) differs.push(`${say("brak", "no")} ${missing.join(", ")}`);
      const unwanted = (expectation.lacks ?? []).filter(has);
      if (unwanted.length) differs.push(`${say("jest", "has")} ${unwanted.join(", ")}`);
      for (const [sku, reason] of Object.entries(expectation.reasons ?? {})) {
        const found = suggestions.find((suggestion) => sameId(suggestion.product.sku, sku));
        if (found?.reason !== reason) differs.push(say(`powód dla ${sku}`, `reason for ${sku}`));
      }
      for (const [sku, date] of Object.entries(expectation.shipDates ?? {})) {
        const found = suggestions.find((suggestion) => sameId(suggestion.product.sku, sku));
        if (found?.shipDate !== date) differs.push(say(`data wysyłki ${sku}`, `ship date of ${sku}`));
      }
      if (expectation.context !== undefined && result.context !== expectation.context) differs.push(say("kontekst", "context"));
      const listed = suggestions.map(
        (suggestion) => `${product(suggestion.product.sku, names)} (${inSpoken(REASON_LABELS[suggestion.reason])}${suggestion.shipDate ? `, ${say("wysyłka", "ships")} ${suggestion.shipDate}` : ""})`,
      );
      const actual = `${listed.length ? listed.join(", ") : say("nic do zaproponowania", "nothing to offer")}; ${say("kontekst", "context")} ${result.context}; ${result.customer ? say(`użyto historii klienta ${result.customer.id}`, `${result.customer.id}'s own history used`) : say("bez historii klienta", "no customer history")}`;
      return finish(calls, differs.length === 0, withDifferences(actual, differs));
    }
    case "request": {
      const call = await world.call("requestOrder", {
        ...(expectation.customerId !== undefined && { customerId: expectation.customerId }),
        ...(expectation.customerConfirmed !== undefined && { customerConfirmed: expectation.customerConfirmed }),
        ...(expectation.newCustomer && { newCustomer: expectation.newCustomer }),
        proof: expectation.proof,
        lines: expectation.lines,
        delivery: expectation.delivery,
        ...(expectation.requestReceipt !== undefined && { receipt: expectation.requestReceipt }),
        ...(expectation.relatedOrderId && { relatedOrderId: expectation.relatedOrderId }),
      });
      if (!call.ok) {
        const pass =
          expectation.outcome === "refused" &&
          call.refusal !== undefined &&
          (!expectation.refusalCode || call.refusal.code === expectation.refusalCode);
        return finish([["requestOrder", call]], pass, refusedText(call));
      }
      const request = (call.output as Output<"requestOrder">).request;
      const differs: string[] = [];
      if (expectation.outcome !== "sent") differs.push(say("wynik", "outcome"));
      if (expectation.totalGross !== undefined && request.totalGross !== expectation.totalGross) differs.push(say("suma brutto", "gross total"));
      if (expectation.expectedDate !== undefined && request.expectedDate !== expectation.expectedDate) differs.push(say("data wysyłki", "ship date"));
      if (expectation.deliveryDate !== undefined && request.deliveryDate !== expectation.deliveryDate) differs.push(say("data dostawy", "delivery date"));
      if (expectation.relatedOrderId !== undefined && !sameId(request.relatedOrderId, expectation.relatedOrderId)) differs.push(say("powiązane zamówienie", "related order"));
      if (expectation.verification !== undefined && request.verification !== expectation.verification) differs.push(say("potwierdzenie", "verification"));
      if (expectation.receipt !== undefined && (request.receipt === true) !== expectation.receipt) differs.push(say("paragon", "receipt"));
      const related = request.relatedOrderId ? `; ${say("razem z", "with")} ${request.relatedOrderId}` : "";
      const { createdCustomer } = call.output as Output<"requestOrder">;
      const account = createdCustomer ? say(`nowe konto ${createdCustomer.id}`, `new account ${createdCustomer.id}`) : request.customer.id;
      const { id, delivery, deliveryFromAccount, total, totalGross, expectedDate, deliveryDate } = request;
      const actual = say(
        `wysłano ${id} na ${account} (${request.verification}${request.receipt ? ", paragon" : ""}), dostawa: ${deliveryFromAccount ? "adres z konta, " : ""}${delivery.city}: ${money(total)} netto, ${money(totalGross)} brutto; wysyłka ${expectedDate}; dostawa ${deliveryDate}${related}`,
        `sent ${id} to ${account} (${request.verification}${request.receipt ? ", receipt" : ""}), delivered to ${deliveryFromAccount ? "the account address in " : ""}${delivery.city}: ${money(total)} net, ${money(totalGross)} gross; ships ${expectedDate}; delivered ${deliveryDate}${related}`,
      );
      return finish([["requestOrder", call]], differs.length === 0, withDifferences(actual, differs));
    }
    case "cancel": {
      const sent = await world.call("requestOrder", { customerId: expectation.customerId, proof: expectation.proof, lines: expectation.lines, delivery: TEST_DELIVERY });
      if (!sent.ok) return finish([["requestOrder", sent]], false, say(`nie udało się wysłać prośby do wycofania: ${sent.message}`, `the request to cancel could not be sent: ${sent.message}`));
      const requestId = (sent.output as Output<"requestOrder">).request.id;
      const call = await world.call("cancelOrderRequest", { requestId, proof: expectation.cancelProof ?? expectation.proof });
      const calls: [ToolName, ToolCallResult<ToolName>][] = [["requestOrder", sent], ["cancelOrderRequest", call]];
      if (!call.ok) {
        const pass =
          expectation.outcome === "refused" &&
          call.refusal !== undefined &&
          (!expectation.refusalCode || call.refusal.code === expectation.refusalCode);
        return finish(calls, pass, refusedText(call));
      }
      const request = (call.output as Output<"cancelOrderRequest">).request;
      return finish(calls, expectation.outcome === "cancelled" && request.status === "cancelled", say(`${request.id} ma stan ${request.status}`, `${request.id} is ${request.status}`));
    }
    case "compatibility": {
      const input = {
        ...(expectation.device && { device: expectation.device }),
        ...((expectation.code ?? expectation.cartridgeCode) && { code: expectation.code ?? expectation.cartridgeCode }),
        ...(expectation.cartridgeKind && { kind: expectation.cartridgeKind }),
      };
      const call = await world.call("findCompatible", input);
      if (!call.ok) return finish([["findCompatible", call]], false, say(`wyszukanie się nie udało: ${call.message}`, `the lookup failed: ${call.message}`));
      const result = call.output as Output<"findCompatible">;
      const skus = result.products.map((item) => item.sku);
      const differs: string[] = [];
      if (result.status !== expectation.status) differs.push("status");
      const codes = missingFrom(expectation.codesInclude, result.cartridgeCodes);
      if (codes.length) differs.push(say(`kody (brak ${codes.join(", ")})`, `codes (no ${codes.join(", ")})`));
      if (expectation.first !== undefined && !sameId(skus[0], expectation.first)) differs.push(say("pierwszy produkt", "first product"));
      const missing = missingFrom(expectation.contains, skus);
      if (missing.length) differs.push(say(`produkty (brak ${missing.join(", ")})`, `products (no ${missing.join(", ")})`));
      const unwanted = (expectation.lacks ?? []).filter((sku) => skus.some((item) => sameId(item, sku)));
      if (unwanted.length) differs.push(say(`produkty (jest ${unwanted.join(", ")})`, `products (has ${unwanted.join(", ")})`));
      if (expectation.source !== undefined && result.source !== expectation.source) differs.push(say("źródło", "source"));
      if (expectation.deviceKind !== undefined && result.deviceKind !== expectation.deviceKind) differs.push(say("rodzaj urządzenia", "device kind"));
      if (expectation.cartridgeType !== undefined && result.products.some((item) => item.cartridgeType !== expectation.cartridgeType)) differs.push(say("rodzaj wkładu", "cartridge type"));
      const facts = [
        ...(result.deviceKind ? [inSpoken(DEVICE_LABELS[result.deviceKind])] : []),
        ...(result.device ? [result.device] : []),
        ...(result.cartridgeCodes.length ? [`${say("kody", "codes")} ${result.cartridgeCodes.join(", ")}`] : []),
        ...(result.products.length
          ? [`${say("produkty", "products")} ${result.products.map((item) => `${product(item.sku, names)} ${say(`dostępne: ${item.available}`, `${item.available} available`)}${item.cartridgeType ? `, ${item.cartridgeType}` : ""}`).join(", ")}`]
          : []),
        ...(result.status !== "no_product" && result.notCarried?.length ? [`${say("kody spoza oferty", "codes not carried")} ${result.notCarried.join(", ")}`] : []),
        ...(result.source ? [result.source === "model_hint" ? say("z podpowiedzi modelu", "from the model's hint") : say("z tabeli Northdesk", "from Northdesk's table")] : []),
      ];
      const actual = `${inSpoken(COMPATIBILITY_LABELS[result.status])}${facts.length ? `: ${facts.join("; ")}` : ""}`;
      return finish([["findCompatible", call]], differs.length === 0, withDifferences(actual, differs));
    }
    case "amend": {
      const sent = await world.call("requestOrder", { customerId: expectation.customerId, proof: expectation.proof, lines: expectation.lines, delivery: TEST_DELIVERY });
      if (!sent.ok) return finish([["requestOrder", sent]], false, say(`nie udało się wysłać prośby do zmiany: ${sent.message}`, `the request to amend could not be sent: ${sent.message}`));
      const requestId = (sent.output as Output<"requestOrder">).request.id;
      const call = await world.call("amendOrderRequest", {
        requestId,
        proof: expectation.amendProof ?? expectation.proof,
        ...(expectation.addLines && { lines: expectation.addLines }),
        ...(expectation.delivery && { delivery: expectation.delivery }),
      });
      const calls: [ToolName, ToolCallResult<ToolName>][] = [["requestOrder", sent], ["amendOrderRequest", call]];
      if (!call.ok) {
        const pass =
          expectation.outcome === "refused" &&
          call.refusal !== undefined &&
          (!expectation.refusalCode || call.refusal.code === expectation.refusalCode);
        return finish(calls, pass, refusedText(call));
      }
      const before = (sent.output as Output<"requestOrder">).request;
      const request = (call.output as Output<"amendOrderRequest">).request;
      const differs: string[] = [];
      if (expectation.outcome !== "amended") differs.push(say("wynik", "outcome"));
      if (expectation.totalGross !== undefined && request.totalGross !== expectation.totalGross) differs.push(say("suma brutto", "gross total"));
      if (expectation.expectedDate !== undefined && request.expectedDate !== expectation.expectedDate) differs.push(say("data wysyłki", "ship date"));
      if (expectation.deliveryDate !== undefined && request.deliveryDate !== expectation.deliveryDate) differs.push(say("data dostawy", "delivery date"));
      const moved = request.expectedDate !== before.expectedDate ? ` (${say("było", "was")} ${before.expectedDate})` : "";
      if (expectation.delivery !== undefined && !request.deliveryChangedAt) differs.push(say("adres dostawy", "delivery address"));
      const address = request.deliveryChangedAt ? `; ${say("teraz dostawa pod adres", "now delivered to")} ${request.delivery.street}, ${request.delivery.postalCode} ${request.delivery.city}` : "";
      const actual = say(
        `zmieniono ${request.id}: pozycji ${request.lines.length}, ${money(request.totalGross)} brutto; wysyłka ${request.expectedDate}${moved}; dostawa ${request.deliveryDate}${address}`,
        `amended ${request.id}: ${request.lines.length} lines, ${money(request.totalGross)} gross; ships ${request.expectedDate}${moved}; delivered ${request.deliveryDate}${address}`,
      );
      return finish(calls, differs.length === 0, withDifferences(actual, differs));
    }
  }
}

export async function checkToolExpectations(expectations: ToolExpectation[], world: World, names: Names): Promise<ToolCheck[]> {
  const checks: ToolCheck[] = [];
  // Each check gets its own stores, so an order request sent by one cannot change what the next finds.
  for (const expectation of expectations) checks.push(await checkOne(expectation, world.fresh(), names));
  return checks;
}
