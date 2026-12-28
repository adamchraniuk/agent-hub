<script lang="ts">
import type { AgentTools } from "../../../../shared/types.ts";

type Outputs = { [Name in keyof AgentTools]: AgentTools[Name]["output"] };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

const SHAPES: { [Name in keyof AgentTools]: (output: Record<string, unknown>) => boolean } = {
  findProducts: (output) => Array.isArray(output.matches),
  checkAvailability: (output) => typeof output.status === "string",
  findCompatible: (output) => typeof output.status === "string" && Array.isArray(output.products),
  identifyCustomer: (output) => typeof output.status === "string",
  getRecentOrders: (output) => isObject(output.customer) && Array.isArray(output.orders),
  // Archived conversations carry the earlier single-product shape (`product`, `ordersWithProduct`) and
  // an empty list renders nothing; both fall back to the transcript's field list.
  suggestAddOns: (output) =>
    Array.isArray(output.basket) && Array.isArray(output.suggestions) && output.suggestions.length > 0,
  requestOrder: (output) => isObject(output.request) && Array.isArray(output.request.lines),
  amendOrderRequest: (output) => isObject(output.request) && Array.isArray(output.request.lines),
  cancelOrderRequest: (output) => isObject(output.request) && Array.isArray(output.request.lines),
};

/** True when `ToolOutput` can render this tool's output as a customer-facing card. */
export function hasToolView(tool: string, output: unknown): boolean {
  return tool in SHAPES && isObject(output) && SHAPES[tool as keyof AgentTools](output);
}
</script>

<script setup lang="ts">
import type { CatalogueItem } from "../../../../shared/types.ts";
import AddOnsResult from "../AddOnsResult.vue";
import AvailabilityCard from "./AvailabilityCard.vue";
import CompatibilityCard from "./CompatibilityCard.vue";
import CustomerMatch from "./CustomerMatch.vue";
import OrderRequestResult from "./OrderRequestResult.vue";
import OrdersResult from "./OrdersResult.vue";
import ProductsResult from "./ProductsResult.vue";

const props = defineProps<{
  tool: string;
  output: unknown;
  input?: unknown;
  /** Products seen earlier in the conversation; gives order lines their Polish names. */
  catalogue?: Map<string, CatalogueItem>;
}>();

function outputOf<Name extends keyof AgentTools>(_name: Name): Outputs[Name] {
  return props.output as Outputs[Name];
}

function query(key: "query" | "product"): string | undefined {
  const value = isObject(props.input) ? props.input[key] : undefined;
  return typeof value === "string" ? value : undefined;
}
</script>

<template>
  <template v-if="hasToolView(tool, output)">
    <ProductsResult v-if="tool === 'findProducts'" :result="outputOf('findProducts')" :query="query('query')" />
    <AvailabilityCard
      v-else-if="tool === 'checkAvailability'"
      :result="outputOf('checkAvailability')"
      :query="query('product')"
    />
    <CompatibilityCard v-else-if="tool === 'findCompatible'" :result="outputOf('findCompatible')" />
    <CustomerMatch v-else-if="tool === 'identifyCustomer'" :result="outputOf('identifyCustomer')" />
    <OrdersResult v-else-if="tool === 'getRecentOrders'" :result="outputOf('getRecentOrders')" />
    <AddOnsResult v-else-if="tool === 'suggestAddOns'" :result="outputOf('suggestAddOns')" />
    <OrderRequestResult
      v-else-if="tool === 'requestOrder'"
      :result="outputOf('requestOrder')"
      :catalogue="catalogue"
    />
    <OrderRequestResult
      v-else-if="tool === 'amendOrderRequest'"
      :result="outputOf('amendOrderRequest')"
      :catalogue="catalogue"
      amended
    />
    <OrderRequestResult
      v-else-if="tool === 'cancelOrderRequest'"
      :result="outputOf('cancelOrderRequest')"
      :catalogue="catalogue"
    />
  </template>
</template>
