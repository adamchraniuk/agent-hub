<script setup lang="ts">
import { computed } from "vue";
import type { AddOnSuggestion, AgentTools } from "../../../shared/types.ts";
import { fitsLabel } from "./customer/deviceWords.ts";
import { datePl, percent, plural, quantityPl, unitLabelPl, zl } from "../format.ts";

const props = defineProps<{ result: AgentTools["suggestAddOns"]["output"] }>();

// Without a matched proof the result carries no customer history, so customer-specific wording would be invented.
const personal = computed(() =>
  props.result.customerHistory ? props.result.customerHistory === "used" : props.result.customer !== undefined,
);

const heading = computed(() => {
  const reorderOnly =
    props.result.basket.length === 0 &&
    props.result.suggestions.every((suggestion) => suggestion.reason === "reorder_due");
  if (reorderOnly) return "Czas uzupełnić:";
  return props.result.context === "after_order" ? "Do tego zamówienia mogą się przydać:" : "Często kupowane razem:";
});

function anchor(sku: string | undefined): string {
  const item = props.result.basket.find((entry) => entry.sku === sku);
  const name = item?.namePl || item?.name;
  return name ? `„${name}”` : "tym produktem";
}

function share(suggestion: AddOnSuggestion): number | undefined {
  if (suggestion.share !== undefined) return suggestion.share;
  const { boughtTogether, ordersWithAnchor } = suggestion;
  return boughtTogether !== undefined && ordersWithAnchor ? boughtTogether / ordersWithAnchor : undefined;
}

function generalReason(suggestion: AddOnSuggestion): string {
  const value = share(suggestion);
  if (value !== undefined) return `w ${percent(value)} zamówień z ${anchor(suggestion.anchorSku)}`;
  return suggestion.anchorSku ? `często kupowane razem z ${anchor(suggestion.anchorSku)}` : "często kupowane razem";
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
    const name = device?.namePl || device?.name;
    return name ? `pasuje do: ${name}` : "pasuje do wybranego urządzenia";
  }
  if (!personal.value) return generalReason(suggestion);
  switch (suggestion.reason) {
    case "customer_habit":
      return times
        ? `zamawiali Państwo razem z ${anchor(suggestion.anchorSku)} ${times} ${plural(times, "raz", "razy", "razy")}`
        : `zamawiali Państwo razem z ${anchor(suggestion.anchorSku)}`;
    case "reorder_due": {
      const parts: string[] = [];
      if (lastBoughtAt) parts.push(`ostatnio kupione ${datePl(lastBoughtAt)}`);
      if (usualIntervalDays) {
        parts.push(`zwykle co ok. ${usualIntervalDays} ${plural(usualIntervalDays, "dzień", "dni", "dni")}`);
      }
      return parts.length > 0 ? parts.join(", ") : "kupowane przez Państwa regularnie";
    }
    default:
      return generalReason(suggestion);
  }
}
</script>

<template>
  <section v-if="result.suggestions.length > 0" class="add-ons" lang="pl">
    <p class="lead">{{ heading }}</p>
    <ul class="list">
      <li v-for="suggestion in result.suggestions" :key="suggestion.product.sku">
        <div class="top">
          <span class="name">
            {{ suggestion.product.namePl || suggestion.product.name }}
            <span v-if="suggestion.product.cartridgeCode" class="code">{{ suggestion.product.cartridgeCode }}</span>
            <span v-else-if="!fitsDevice(suggestion) && fitsLabel(suggestion.product)" class="code">{{ fitsLabel(suggestion.product) }}</span>
          </span>
          <span class="price">
            <strong>{{ zl(suggestion.product.unitPrice) }}</strong>
            <span class="per"> netto / {{ unitLabelPl(suggestion.product) }}</span>
          </span>
        </div>
        <p class="meta">
          <span v-if="shipDate(suggestion)" class="avail later">
            do wysłania {{ datePl(shipDate(suggestion)!) }}
          </span>
          <span v-else-if="suggestion.product.available > 0" class="avail">
            dostępne: {{ quantityPl(suggestion.product.available, suggestion.product) }}
          </span>
          <span v-else class="avail none">brak w magazynie</span>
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
