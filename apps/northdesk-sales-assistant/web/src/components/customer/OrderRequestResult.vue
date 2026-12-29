<script setup lang="ts">
import { computed } from "vue";
import type { AgentTools, CatalogueItem } from "../../../../shared/types.ts";
import { datePl, dateTimePl, plural, quantityPl } from "../../format.ts";
import { summaryFromRequest } from "../../salesChat.ts";
import DeliveryDetails from "./DeliveryDetails.vue";
import OrderSummary from "./OrderSummary.vue";
import ResultCard from "./ResultCard.vue";

const props = defineProps<{
  result: AgentTools["requestOrder" | "amendOrderRequest" | "cancelOrderRequest"]["output"];
  catalogue?: Map<string, CatalogueItem>;
  /** The result of adding lines to a request already sent. */
  amended?: boolean;
}>();

const summary = computed(() => summaryFromRequest(props.result.request, props.catalogue));
const cancelled = computed(() => props.result.request.status === "cancelled");
const movedFrom = computed(() => {
  const previous = "previousExpectedDate" in props.result ? props.result.previousExpectedDate : undefined;
  return previous && previous !== props.result.request.expectedDate ? previous : undefined;
});
const createdCustomer = computed(() =>
  "createdCustomer" in props.result ? props.result.createdCustomer : undefined,
);
const request = computed(() => props.result.request);
const deliveryChanged = computed(
  () => request.value.deliveryChangedAt !== undefined && request.value.deliveryChangedAt === request.value.amendedAt,
);
const addedCount = computed(() => {
  const { lines, amendedAt } = request.value;
  const added = lines.filter((line) => line.addedAt);
  const latest = added.filter((line) => line.addedAt === amendedAt);
  return (latest.length > 0 || deliveryChanged.value ? latest : added).length;
});
const LABELS = {
  open: "Przekazana",
  accepted: "Przyjęta",
  rejected: "Odrzucona",
  cancelled: "Wycofana",
} as const;
</script>

<template>
  <ResultCard
    :tone="cancelled ? 'neutral' : result.request.status === 'rejected' ? 'bad' : 'ok'"
    :title="`Prośba o zamówienie ${result.request.id}`"
    :label="LABELS[result.request.status]"
  >
    <p class="next">
      <span class="check" :class="{ muted: cancelled }" aria-hidden="true">{{ cancelled ? "×" : "✓" }}</span>
      <span v-if="cancelled">
        <strong>Prośba {{ result.request.id }} została wycofana.</strong>
        Nic nie zostanie wysłane.
      </span>
      <span v-else-if="amended">
        <strong v-if="addedCount > 0">
          Dopisano {{ addedCount }} {{ plural(addedCount, "pozycję", "pozycje", "pozycji") }} do zamówienia
          {{ result.request.id }}<template v-if="deliveryChanged"> i zmieniono adres dostawy</template>.
        </strong>
        <strong v-else-if="deliveryChanged">Zmieniono adres dostawy zamówienia {{ result.request.id }}.</strong>
        <strong v-else>Zamówienie {{ result.request.id }} zostało zaktualizowane.</strong>
        Pracownik Northdesk potwierdzi całe zamówienie.
      </span>
      <span v-else>
        <strong>Dziękujemy, prośba o zamówienie została przekazana.</strong>
        Pracownik Northdesk potwierdzi zamówienie.
        <template v-if="createdCustomer">
          Konto klienta dla firmy {{ createdCustomer.company }} zostało założone.
        </template>
      </span>
    </p>
    <p v-if="result.request.amendedAt" class="amended">
      zaktualizowano {{ dateTimePl(result.request.amendedAt) }}
    </p>
    <p v-if="amended && movedFrom" class="moved" role="note">
      Termin wysyłki całego zamówienia zmienił się z {{ datePl(movedFrom) }} na
      <strong>{{ datePl(result.request.expectedDate) }}</strong>.
    </p>
    <ul v-if="cancelled" class="cancelled-lines">
      <li v-for="line in summary.lines" :key="line.sku">
        {{ line.name }} —
        {{ line.unit || line.unitPl ? quantityPl(line.quantity, line) : line.quantity }}
      </li>
    </ul>
    <template v-else>
      <DeliveryDetails
        v-if="result.request.delivery"
        :delivery="result.request.delivery"
        :document="result.request.receipt ? 'receipt' : 'invoice'"
        :from-account="result.request.deliveryFromAccount"
        :heading="deliveryChanged ? 'Nowy adres dostawy' : 'Dostawa'"
      />
      <OrderSummary :summary="summary" />
    </template>
  </ResultCard>
</template>

<style scoped>
.next {
  display: flex;
  gap: 0.6rem;
  align-items: flex-start;
  margin: 0 0 0.7rem;
}

.next strong {
  display: block;
}

.check {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  border-radius: 50%;
  background: var(--accent);
  color: var(--accent-ink);
  font-weight: 700;
}

.amended {
  margin: -0.35rem 0 0.6rem 2.1rem;
  font-size: 0.78rem;
  color: var(--muted);
}

.moved {
  margin: 0 0 0.7rem;
  padding: 0.45rem 0.65rem;
  border-radius: 8px;
  background: var(--gap);
  color: var(--gap-ink);
  font-weight: 600;
  font-size: 0.9rem;
}

.check.muted {
  background: var(--line);
  color: var(--ink);
}

.cancelled-lines {
  margin: 0;
  padding-left: 2.1rem;
  font-size: 0.8rem;
  color: var(--muted);
  text-decoration: line-through;
  text-decoration-color: color-mix(in srgb, var(--muted) 60%, transparent);
}
</style>
