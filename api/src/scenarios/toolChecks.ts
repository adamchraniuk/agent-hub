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
  return `refused${call.refusal ? ` (${call.refusal.code})` : ""}: ${call.message}`;
}

export function describeAvailability(result: AvailabilityResult, names: Names): string {
  const facts: string[] = [];
  if (result.product) facts.push(product(result.product.sku, names));
  if (result.product?.piecesPerUnit) facts.push(`${result.product.piecesPerUnit} pieces per unit`);
  if (result.availableNow !== undefined) facts.push(`${result.availableNow} available now`);
  if (result.missing !== undefined) facts.push(`${result.missing} missing`);
  if (result.status === "partial" || result.status === "out_of_stock") {
    const option = result.orderOption;
    facts.push(option ? `${ORDER_OPTION_LABELS[option.source]} (${option.quantity})` : ORDER_OPTION_LABELS.none);
  }
  if (result.totalGross !== undefined) facts.push(`${money(result.totalGross)} gross`);
  if (result.shipDate) facts.push(`ships ${result.shipDate}`);
  if (result.deliveryDate) facts.push(`delivered ${result.deliveryDate}`);
  if (result.needsDevice) facts.push(`needs the ${result.deviceKind ? DEVICE_LABELS[result.deviceKind] : "device"} first`);
  if (result.candidates?.length) facts.push(`candidates ${result.candidates.map((item) => product(item.sku, names)).join(", ")}`);
  if (result.alternatives?.length) facts.push(`alternatives ${result.alternatives.map((item) => product(item.sku, names)).join(", ")}`);
  return `${AVAILABILITY_LABELS[result.status]}${facts.length ? `: ${facts.join("; ")}` : ""}`;
}

function missingFrom(wanted: string[] | undefined, found: string[]): string[] {
  return (wanted ?? []).filter((sku) => !found.some((item) => sameId(item, sku)));
}

/** Fields of the expectation that the result contradicts. */
function availabilityDifferences(expected: Extract<ToolExpectation, { kind: "availability" }>, result: AvailabilityResult): string[] {
  const differs: string[] = [];
  if (result.status !== expected.status) differs.push("status");
  if (expected.sku !== undefined && !sameId(result.product?.sku, expected.sku)) differs.push("product");
  if (expected.availableNow !== undefined && result.availableNow !== expected.availableNow) differs.push("available now");
  if (expected.missing !== undefined && result.missing !== expected.missing) differs.push("missing");
  if (expected.orderOption !== undefined && (result.orderOption?.source ?? "none") !== expected.orderOption) differs.push("order option");
  if (expected.piecesPerUnit !== undefined && (result.product?.piecesPerUnit ?? 1) !== expected.piecesPerUnit) differs.push("pieces per unit");
  if (expected.totalGross !== undefined && result.totalGross !== expected.totalGross) differs.push("gross total");
  if (expected.shipDate !== undefined && result.shipDate !== expected.shipDate) differs.push("ship date");
  if (expected.deliveryDate !== undefined && result.deliveryDate !== expected.deliveryDate) differs.push("delivery date");
  if (expected.needsDevice !== undefined && (result.needsDevice ?? false) !== expected.needsDevice) differs.push("needs the device");
  if (expected.deviceKind !== undefined && result.deviceKind !== expected.deviceKind) differs.push("device kind");
  const candidates = missingFrom(expected.candidatesInclude, result.candidates?.map((item) => item.sku) ?? []);
  if (candidates.length) differs.push(`candidates (no ${candidates.join(", ")})`);
  const alternatives = missingFrom(expected.alternativesInclude, result.alternatives?.map((item) => item.sku) ?? []);
  if (alternatives.length) differs.push(`alternatives (no ${alternatives.join(", ")})`);
  return differs;
}

function withDifferences(actual: string, differs: string[]): string {
  return differs.length ? `${actual} — differs in ${differs.join(", ")}` : actual;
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
      if (!call.ok) return finish([["findProducts", call]], false, `the search failed: ${call.message}`);
      const matches = (call.output as Output<"findProducts">).matches;
      const index = matches.findIndex((item) => sameId(item.sku, expectation.sku));
      const within = Math.min(expectation.within ?? SEARCH_LIMIT, SEARCH_LIMIT);
      const pass =
        expectation.position === "first" ? index === 0 : expectation.position === "absent" ? index === -1 : index >= 0 && index < within;
      const found = matches.map((item, position) => `${position + 1}. ${product(item.sku, names)}`).join("; ");
      return finish([["findProducts", call]], pass, found || "no results");
    }
    case "availability": {
      const input = { product: expectation.product, ...(expectation.quantity !== undefined && { quantity: expectation.quantity }) };
      const call = await world.call("checkAvailability", input);
      if (!call.ok) return finish([["checkAvailability", call]], false, `the check failed: ${call.message}`);
      const result = call.output as Output<"checkAvailability">;
      const differs = availabilityDifferences(expectation, result);
      return finish([["checkAvailability", call]], differs.length === 0, withDifferences(describeAvailability(result, names), differs));
    }
    case "identify": {
      const call = await world.call("identifyCustomer", expectation.identifiers);
      if (!call.ok) return finish([["identifyCustomer", call]], false, `the lookup failed: ${call.message}`);
      const result = call.output as Output<"identifyCustomer">;
      const differs: string[] = [];
      if (result.status !== expectation.status) differs.push("status");
      if (expectation.customerId !== undefined && !sameId(result.customer?.id, expectation.customerId)) differs.push("customer");
      const absent = missingFrom(expectation.candidatesInclude, result.candidates?.map((item) => item.id) ?? []);
      if (absent.length) differs.push(`candidates (no ${absent.join(", ")})`);
      const facts = [
        ...(result.customer ? [customer(result.customer.id, names)] : []),
        ...(result.candidates?.length ? [`candidates ${result.candidates.map((item) => customer(item.id, names)).join(", ")}`] : []),
      ];
      const actual = `${IDENTIFY_LABELS[result.status]}${facts.length ? `: ${facts.join("; ")}` : ""}`;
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
      const openText = `; ${open.length} open request${open.length === 1 ? "" : "s"}${open.length ? ` (${open.map((request) => request.lines.map((line) => `${line.quantity} × ${line.sku}`).join(", ")).join("; ")})` : ""}`;
      return finish([["getRecentOrders", call]], pass, `returned ${ids.length} orders${ids.length ? `: ${ids.join(", ")}` : ""}${openText}`);
    }
    case "addOns": {
      const calls: [ToolName, ToolCallResult<ToolName>][] = [];
      let afterRequestId: string | undefined = expectation.afterSetupRequest === undefined ? undefined : world.setupRequestIds[expectation.afterSetupRequest];
      if (expectation.afterSetupRequest !== undefined && !afterRequestId) {
        return finish([], false, `the scenario setup has no request number ${expectation.afterSetupRequest + 1}`);
      }
      if (expectation.afterRequestLines?.length) {
        const sent = await world.call("requestOrder", {
          customerId: expectation.customerId,
          proof: expectation.proof,
          lines: expectation.afterRequestLines,
          delivery: TEST_DELIVERY,
        });
        calls.push(["requestOrder", sent]);
        if (!sent.ok) return finish(calls, false, `the request to offer add-ons after could not be sent: ${sent.message}`);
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
      if (!call.ok) return finish(calls, false, `the lookup failed: ${call.message}`);
      const result = call.output as Output<"suggestAddOns">;
      const suggestions = result.suggestions;
      const skus = suggestions.map((suggestion) => suggestion.product.sku);
      const has = (sku: string) => skus.some((candidate) => sameId(candidate, sku));
      const differs: string[] = [];
      if (expectation.none && skus.length) differs.push("not empty");
      if (expectation.top !== undefined && !sameId(skus[0], expectation.top)) differs.push("first suggestion");
      const missing = (expectation.contains ?? []).filter((sku) => !has(sku));
      if (missing.length) differs.push(`no ${missing.join(", ")}`);
      const unwanted = (expectation.lacks ?? []).filter(has);
      if (unwanted.length) differs.push(`has ${unwanted.join(", ")}`);
      for (const [sku, reason] of Object.entries(expectation.reasons ?? {})) {
        const found = suggestions.find((suggestion) => sameId(suggestion.product.sku, sku));
        if (found?.reason !== reason) differs.push(`reason for ${sku}`);
      }
      for (const [sku, date] of Object.entries(expectation.shipDates ?? {})) {
        const found = suggestions.find((suggestion) => sameId(suggestion.product.sku, sku));
        if (found?.shipDate !== date) differs.push(`ship date of ${sku}`);
      }
      if (expectation.context !== undefined && result.context !== expectation.context) differs.push("context");
      const listed = suggestions.map(
        (suggestion) => `${product(suggestion.product.sku, names)} (${REASON_LABELS[suggestion.reason]}${suggestion.shipDate ? `, ships ${suggestion.shipDate}` : ""})`,
      );
      const actual = `${listed.length ? listed.join(", ") : "nothing to offer"}; context ${result.context}${result.customer ? `; ${result.customer.id}'s own history used` : "; no customer history"}`;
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
      if (expectation.outcome !== "sent") differs.push("outcome");
      if (expectation.totalGross !== undefined && request.totalGross !== expectation.totalGross) differs.push("gross total");
      if (expectation.expectedDate !== undefined && request.expectedDate !== expectation.expectedDate) differs.push("ship date");
      if (expectation.deliveryDate !== undefined && request.deliveryDate !== expectation.deliveryDate) differs.push("delivery date");
      if (expectation.relatedOrderId !== undefined && !sameId(request.relatedOrderId, expectation.relatedOrderId)) differs.push("related order");
      if (expectation.verification !== undefined && request.verification !== expectation.verification) differs.push("verification");
      if (expectation.receipt !== undefined && (request.receipt === true) !== expectation.receipt) differs.push("receipt");
      const related = request.relatedOrderId ? `; with ${request.relatedOrderId}` : "";
      const { createdCustomer } = call.output as Output<"requestOrder">;
      const account = createdCustomer ? `new account ${createdCustomer.id}` : request.customer.id;
      const actual = `sent ${request.id} to ${account} (${request.verification}${request.receipt ? ", receipt" : ""}), delivered to ${request.deliveryFromAccount ? "the account address in " : ""}${request.delivery.city}: ${money(request.total)} net, ${money(request.totalGross)} gross; ships ${request.expectedDate}; delivered ${request.deliveryDate}${related}`;
      return finish([["requestOrder", call]], differs.length === 0, withDifferences(actual, differs));
    }
    case "cancel": {
      const sent = await world.call("requestOrder", { customerId: expectation.customerId, proof: expectation.proof, lines: expectation.lines, delivery: TEST_DELIVERY });
      if (!sent.ok) return finish([["requestOrder", sent]], false, `the request to cancel could not be sent: ${sent.message}`);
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
      return finish(calls, expectation.outcome === "cancelled" && request.status === "cancelled", `${request.id} is ${request.status}`);
    }
    case "compatibility": {
      const input = {
        ...(expectation.device && { device: expectation.device }),
        ...((expectation.code ?? expectation.cartridgeCode) && { code: expectation.code ?? expectation.cartridgeCode }),
        ...(expectation.cartridgeKind && { kind: expectation.cartridgeKind }),
      };
      const call = await world.call("findCompatible", input);
      if (!call.ok) return finish([["findCompatible", call]], false, `the lookup failed: ${call.message}`);
      const result = call.output as Output<"findCompatible">;
      const skus = result.products.map((item) => item.sku);
      const differs: string[] = [];
      if (result.status !== expectation.status) differs.push("status");
      const codes = missingFrom(expectation.codesInclude, result.cartridgeCodes);
      if (codes.length) differs.push(`codes (no ${codes.join(", ")})`);
      if (expectation.first !== undefined && !sameId(skus[0], expectation.first)) differs.push("first product");
      const missing = missingFrom(expectation.contains, skus);
      if (missing.length) differs.push(`products (no ${missing.join(", ")})`);
      const unwanted = (expectation.lacks ?? []).filter((sku) => skus.some((item) => sameId(item, sku)));
      if (unwanted.length) differs.push(`products (has ${unwanted.join(", ")})`);
      if (expectation.source !== undefined && result.source !== expectation.source) differs.push("source");
      if (expectation.deviceKind !== undefined && result.deviceKind !== expectation.deviceKind) differs.push("device kind");
      if (expectation.cartridgeType !== undefined && result.products.some((item) => item.cartridgeType !== expectation.cartridgeType)) differs.push("cartridge type");
      const facts = [
        ...(result.deviceKind ? [DEVICE_LABELS[result.deviceKind]] : []),
        ...(result.device ? [result.device] : []),
        ...(result.cartridgeCodes.length ? [`codes ${result.cartridgeCodes.join(", ")}`] : []),
        ...(result.products.length
          ? [`products ${result.products.map((item) => `${product(item.sku, names)} ${item.available} available${item.cartridgeType ? `, ${item.cartridgeType}` : ""}`).join(", ")}`]
          : []),
        ...(result.status !== "no_product" && result.notCarried?.length ? [`codes not carried ${result.notCarried.join(", ")}`] : []),
        ...(result.source ? [result.source === "model_hint" ? "from the model's hint" : "from Northdesk's table"] : []),
      ];
      const actual = `${COMPATIBILITY_LABELS[result.status]}${facts.length ? `: ${facts.join("; ")}` : ""}`;
      return finish([["findCompatible", call]], differs.length === 0, withDifferences(actual, differs));
    }
    case "amend": {
      const sent = await world.call("requestOrder", { customerId: expectation.customerId, proof: expectation.proof, lines: expectation.lines, delivery: TEST_DELIVERY });
      if (!sent.ok) return finish([["requestOrder", sent]], false, `the request to amend could not be sent: ${sent.message}`);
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
      if (expectation.outcome !== "amended") differs.push("outcome");
      if (expectation.totalGross !== undefined && request.totalGross !== expectation.totalGross) differs.push("gross total");
      if (expectation.expectedDate !== undefined && request.expectedDate !== expectation.expectedDate) differs.push("ship date");
      if (expectation.deliveryDate !== undefined && request.deliveryDate !== expectation.deliveryDate) differs.push("delivery date");
      const moved = request.expectedDate !== before.expectedDate ? ` (was ${before.expectedDate})` : "";
      if (expectation.delivery !== undefined && !request.deliveryChangedAt) differs.push("delivery address");
      const address = request.deliveryChangedAt ? `; now delivered to ${request.delivery.street}, ${request.delivery.postalCode} ${request.delivery.city}` : "";
      const actual = `amended ${request.id}: ${request.lines.length} lines, ${money(request.totalGross)} gross; ships ${request.expectedDate}${moved}; delivered ${request.deliveryDate}${address}`;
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
