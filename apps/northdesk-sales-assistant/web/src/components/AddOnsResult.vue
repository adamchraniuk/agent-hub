<script setup lang="ts">
import { say } from "language";
import { computed } from "vue";
import type { AddOnSuggestion, AgentTools } from "../../../shared/types.ts";
import { plural } from "../format.ts";
import { date, percent, productName } from "../localFormat.ts";
import ProductRows from "./customer/ProductRows.vue";
import ResultCard from "./customer/ResultCard.vue";

const props = defineProps<{ result: AgentTools["suggestAddOns"]["output"] }>();

// Without a matched proof the result carries no customer history, so customer-specific wording would be invented.
const personal = computed(() =>
  props.result.customerHistory ? props.result.customerHistory === "used" : props.result.customer !== undefined,
);

const heading = computed(() => {
  const reorderOnly =
    props.result.basket.length === 0 &&
    props.result.suggestions.every((suggestion) => suggestion.reason === "reorder_due");
  if (reorderOnly) return say("Czas uzupełnić", "Time to restock");
  return props.result.context === "after_order" ? say("Może się przydać", "May be useful") : say("Często kupowane razem", "Often bought together");
});

function anchor(sku: string | undefined): string {
  const item = props.result.basket.find((entry) => entry.sku === sku);
  return item ? say(`„${productName(item)}”`, `“${productName(item)}”`) : say("tym produktem", "this product");
}

function share(suggestion: AddOnSuggestion): number | undefined {
  if (suggestion.share !== undefined) return suggestion.share;
  const { boughtTogether, ordersWithAnchor } = suggestion;
  return boughtTogether !== undefined && ordersWithAnchor ? boughtTogether / ordersWithAnchor : undefined;
}

function generalReason(suggestion: AddOnSuggestion): string {
  const value = share(suggestion);
  if (value !== undefined) return say(`w ${percent(value)} zamówień z ${anchor(suggestion.anchorSku)}`, `in ${percent(value)} of orders with ${anchor(suggestion.anchorSku)}`);
  return suggestion.anchorSku ? say(`często kupowane razem z ${anchor(suggestion.anchorSku)}`, `often bought together with ${anchor(suggestion.anchorSku)}`) : say("często kupowane razem", "often bought together");
}

// Compared as a string so this compiles both before and after `fits_device` joins AddOnReason.
function fitsDevice(suggestion: AddOnSuggestion): boolean {
  return (suggestion.reason as string) === "fits_device";
}

// Read through an intersection so this compiles both before and after `shipDate` joins AddOnSuggestion.
function shipDate(suggestion: AddOnSuggestion): string | undefined {
  return (suggestion as AddOnSuggestion & { shipDate?: string }).shipDate;
}

function reason(suggestion: AddOnSuggestion): string {
  const { lastBoughtAt, usualIntervalDays, customerBoughtTogether: times } = suggestion;
  if (fitsDevice(suggestion)) {
    const device = props.result.basket.find((entry) => entry.sku === suggestion.anchorSku);
    const name = device && productName(device);
    return name ? say(`pasuje do: ${name}`, `fits: ${name}`) : say("pasuje do wybranego urządzenia", "fits the chosen device");
  }
  if (!personal.value) return generalReason(suggestion);
  switch (suggestion.reason) {
    case "customer_habit":
      return times
        ? say(`zamawiali Państwo razem z ${anchor(suggestion.anchorSku)} ${times} ${plural(times, "raz", "razy", "razy")}`, `you ordered it with ${anchor(suggestion.anchorSku)} ${times} ${plural(times, "time", "times", "times")}`)
        : say(`zamawiali Państwo razem z ${anchor(suggestion.anchorSku)}`, `you ordered it with ${anchor(suggestion.anchorSku)}`);
    case "reorder_due": {
      const parts: string[] = [];
      if (lastBoughtAt) parts.push(say(`ostatnio kupione ${date(lastBoughtAt)}`, `last bought ${date(lastBoughtAt)}`));
      if (usualIntervalDays) {
        parts.push(say(`zwykle co ok. ${usualIntervalDays} ${plural(usualIntervalDays, "dzień", "dni", "dni")}`, `usually every ${usualIntervalDays} ${plural(usualIntervalDays, "day", "days", "days")} or so`));
      }
      return parts.length > 0 ? parts.join(", ") : say("kupowane przez Państwa regularnie", "you buy it regularly");
    }
    default:
      return generalReason(suggestion);
  }
}
</script>

<template>
  <ResultCard v-if="result.suggestions.length > 0" :title="heading">
    <ProductRows :items="result.suggestions.map((suggestion) => ({ item: suggestion.product, ships: shipDate(suggestion), reason: reason(suggestion) }))" />
  </ResultCard>
</template>
