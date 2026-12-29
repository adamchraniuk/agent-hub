<script setup lang="ts">
import { say } from "language";
import { computed } from "vue";
import type { AddOnSuggestion, AgentTools } from "../../../shared/types.ts";
import { fitsLabel } from "./customer/deviceWords.ts";
import { plural } from "../format.ts";
import { date, money, percent, productName, quantity, unitLabel } from "../localFormat.ts";

const props = defineProps<{ result: AgentTools["suggestAddOns"]["output"] }>();

// Without a matched proof the result carries no customer history, so customer-specific wording would be invented.
const personal = computed(() =>
  props.result.customerHistory ? props.result.customerHistory === "used" : props.result.customer !== undefined,
);

const heading = computed(() => {
  const reorderOnly =
    props.result.basket.length === 0 &&
    props.result.suggestions.every((suggestion) => suggestion.reason === "reorder_due");
  if (reorderOnly) return say("Czas uzupełnić:", "Time to restock:");
  return props.result.context === "after_order" ? say("Do tego zamówienia mogą się przydać:", "May be useful with this order:") : say("Często kupowane razem:", "Often bought together:");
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
  <section v-if="result.suggestions.length > 0" class="add-ons">
    <p class="lead">{{ heading }}</p>
    <ul class="list">
      <li v-for="suggestion in result.suggestions" :key="suggestion.product.sku">
        <div class="top">
          <span class="name">
            {{ productName(suggestion.product) }}
            <span v-if="suggestion.product.cartridgeCode" class="code">{{ suggestion.product.cartridgeCode }}</span>
            <span v-else-if="!fitsDevice(suggestion) && fitsLabel(suggestion.product)" class="code">{{ fitsLabel(suggestion.product) }}</span>
          </span>
          <span class="price">
            <strong>{{ money(suggestion.product.unitPrice) }}</strong>
            <span class="per"> {{ say(`netto / ${unitLabel(suggestion.product)}`, `net / ${unitLabel(suggestion.product)}`) }}</span>
          </span>
        </div>
        <p class="meta">
          <span v-if="shipDate(suggestion)" class="avail later">
            {{ say(`do wysłania ${date(shipDate(suggestion)!)}`, `ships ${date(shipDate(suggestion)!)}`) }}
          </span>
          <span v-else-if="suggestion.product.available > 0" class="avail">
            {{ say(`dostępne: ${quantity(suggestion.product.available, suggestion.product)}`, `available: ${quantity(suggestion.product.available, suggestion.product)}`) }}
          </span>
          <span v-else class="avail none">{{ say("brak w magazynie", "out of stock") }}</span>
          <span class="why">{{ reason(suggestion) }}</span>
        </p>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.add-ons {
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  padding: 0.6rem 0.85rem 0.5rem;
  font-size: 0.88rem;
  min-width: 0;
}

.lead {
  margin: 0 0 0.3rem;
  font-weight: 600;
}

.list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.list li {
  padding: 0.4rem 0;
  border-top: 1px solid var(--line);
  min-width: 0;
}

.list li:last-child {
  padding-bottom: 0.1rem;
}

.top {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0 0.75rem;
}

.name {
  font-weight: 600;
  overflow-wrap: anywhere;
  min-width: 0;
}

.code {
  margin-left: 0.3rem;
  font-size: 0.74rem;
  font-weight: 400;
  color: var(--muted);
}

.price {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.per {
  font-size: 0.76rem;
  color: var(--muted);
  white-space: normal;
}

.meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0 0.6rem;
  margin: 0.1rem 0 0;
  font-size: 0.78rem;
  color: var(--muted);
}

.avail {
  color: var(--accent);
  font-weight: 600;
}

.avail.later {
  color: var(--gap-ink);
  background: var(--gap);
  border-radius: 999px;
  padding: 0 0.45rem;
}

.avail.none {
  color: var(--danger);
}

.why {
  overflow-wrap: anywhere;
}
</style>
