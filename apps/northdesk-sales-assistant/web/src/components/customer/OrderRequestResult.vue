<script setup lang="ts">
import { say } from "language";
import { computed } from "vue";
import type { AgentTools, CatalogueItem } from "../../../../shared/types.ts";
import { plural } from "../../format.ts";
import { date, dateTime, quantity } from "../../localFormat.ts";
import { lineName, summaryFromRequest } from "../../salesChat.ts";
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
const alreadyOpen = computed(() => "alreadyOpen" in props.result && props.result.alreadyOpen === true);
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
  open: say("Przekazana", "Passed on"),
  accepted: say("Przyjęta", "Accepted"),
  rejected: say("Odrzucona", "Rejected"),
  cancelled: say("Wycofana", "Withdrawn"),
} as const;
</script>

<template>
  <ResultCard
    :tone="cancelled ? 'neutral' : result.request.status === 'rejected' ? 'bad' : 'ok'"
    :title="say(`Prośba o zamówienie ${result.request.id}`, `Order request ${result.request.id}`)"
    :label="LABELS[result.request.status]"
  >
    <p class="next">
      <span class="check" :class="{ muted: cancelled }" aria-hidden="true">{{ cancelled ? "×" : "✓" }}</span>
      <span v-if="cancelled">
        <strong>{{ say(`Prośba ${result.request.id} została wycofana.`, `Request ${result.request.id} was withdrawn.`) }}</strong>
        {{ say("Nic nie zostanie wysłane.", "Nothing will be sent.") }}
      </span>
      <span v-else-if="amended">
        <strong v-if="addedCount > 0">
          {{
            say(
              `Dopisano ${addedCount} ${plural(addedCount, "pozycję", "pozycje", "pozycji")} do zamówienia ${result.request.id}${deliveryChanged ? " i zmieniono adres dostawy" : ""}.`,
              `${addedCount} ${plural(addedCount, "item was", "items were", "items were")} added to order ${result.request.id}${deliveryChanged ? " and the delivery address was changed" : ""}.`,
            )
          }}
        </strong>
        <strong v-else-if="deliveryChanged">{{ say(`Zmieniono adres dostawy zamówienia ${result.request.id}.`, `The delivery address of order ${result.request.id} was changed.`) }}</strong>
        <strong v-else>{{ say(`Zamówienie ${result.request.id} zostało zaktualizowane.`, `Order ${result.request.id} was updated.`) }}</strong>
        {{ say("Pracownik Northdesk potwierdzi całe zamówienie.", "A Northdesk employee will confirm the whole order.") }}
      </span>
      <span v-else-if="alreadyOpen">
        <strong>{{ say(`Taka sama prośba czeka już od ${dateTime(result.request.createdAt)}.`, `The same request has been open since ${dateTime(result.request.createdAt)}.`) }}</strong>
        {{ say("Nic nowego nie wysłaliśmy.", "We sent nothing new.") }}
      </span>
      <span v-else>
        <strong>{{ say("Dziękujemy, prośba o zamówienie została przekazana.", "Thank you, your order request was passed on.") }}</strong>
        {{ say("Pracownik Northdesk potwierdzi zamówienie.", "A Northdesk employee will confirm the order.") }}
        <template v-if="createdCustomer">
          {{ say(`Konto klienta dla firmy ${createdCustomer.company} zostało założone.`, `A customer account for ${createdCustomer.company} was made.`) }}
        </template>
      </span>
    </p>
    <p v-if="result.request.amendedAt" class="amended">
      {{ say(`zaktualizowano ${dateTime(result.request.amendedAt)}`, `updated ${dateTime(result.request.amendedAt)}`) }}
    </p>
    <p v-if="amended && movedFrom" class="moved" role="note">
      {{ say(`Termin wysyłki całego zamówienia zmienił się z ${date(movedFrom)} na`, `The ship date of the whole order changed from ${date(movedFrom)} to`) }}
      <strong>{{ date(result.request.expectedDate) }}</strong>.
    </p>
    <ul v-if="cancelled" class="cancelled-lines">
      <li v-for="line in summary.lines" :key="line.sku">
        {{ lineName(line) }} —
        {{ line.unit || line.unitPl ? quantity(line.quantity, line) : line.quantity }}
      </li>
    </ul>
    <template v-else>
      <DeliveryDetails
        v-if="result.request.delivery"
        :delivery="result.request.delivery"
        :document="result.request.receipt ? 'receipt' : 'invoice'"
        :from-account="result.request.deliveryFromAccount"
        :heading="deliveryChanged ? say('Nowy adres dostawy', 'New delivery address') : undefined"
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
