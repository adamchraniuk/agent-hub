<script setup lang="ts">
import { say } from "language";
import { computed } from "vue";
import type { AgentTools, CatalogueItem } from "../../../../shared/types.ts";
import { plural } from "../../format.ts";
import { date, dateTime } from "../../localFormat.ts";
import { summaryFromRequest } from "../../salesChat.ts";
import GoodsList from "./GoodsList.vue";
import OrderSheet from "./OrderSheet.vue";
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
const STATUSES = {
  open: { tone: "warn", label: say("przekazana", "passed on") },
  accepted: { tone: "ok", label: say("przyjęta", "accepted") },
  rejected: { tone: "bad", label: say("odrzucona", "rejected") },
  cancelled: { tone: "neutral", label: say("wycofana", "withdrawn") },
} as const;
const status = computed(() => STATUSES[request.value.status]);

const sentence = computed((): [string, string] => {
  const { id, createdAt } = request.value;
  if (cancelled.value) return [say(`Prośba ${id} została wycofana.`, `Request ${id} was withdrawn.`), say("Nic nie zostanie wysłane.", "Nothing will be sent.")];
  if (props.amended) {
    const added = addedCount.value;
    const what =
      added > 0
        ? say(
            `Dopisano ${added} ${plural(added, "pozycję", "pozycje", "pozycji")}${deliveryChanged.value ? " i zmieniono adres dostawy" : ""}.`,
            `${added} ${plural(added, "item was", "items were", "items were")} added${deliveryChanged.value ? " and the delivery address was changed" : ""}.`,
          )
        : deliveryChanged.value
          ? say("Zmieniono adres dostawy.", "The delivery address was changed.")
          : say("Zamówienie zostało zaktualizowane.", "The order was updated.");
    return [what, say("Pracownik Northdesk potwierdzi całe zamówienie.", "A Northdesk employee will confirm the whole order.")];
  }
  if (alreadyOpen.value) return [say(`Taka sama prośba czeka już od ${dateTime(createdAt)}.`, `The same request has been open since ${dateTime(createdAt)}.`), say("Nic nowego nie wysłaliśmy.", "We sent nothing new.")];
  const account = createdCustomer.value;
  return [
    say("Prośba o zamówienie została przekazana.", "The order request was passed on."),
    say("Pracownik Northdesk jeszcze ją potwierdzi.", "A Northdesk employee has yet to confirm it.") +
      (account ? say(` Konto klienta dla firmy ${account.company} zostało założone.`, ` A customer account for ${account.company} was made.`) : ""),
  ];
});
</script>

<template>
  <ResultCard
    :tone="status.tone"
    :title="amended ? say(`Zmienione zamówienie ${request.id}`, `Changed order ${request.id}`) : say(`Prośba o zamówienie ${request.id}`, `Order request ${request.id}`)"
    :label="status.label"
  >
    <p><b>{{ sentence[0] }}</b> {{ sentence[1] }}</p>
    <p v-if="amended && movedFrom" class="issue">
      {{ say(`Termin wysyłki całego zamówienia zmienił się z ${date(movedFrom)} na ${date(request.expectedDate)}.`, `The ship date of the whole order changed from ${date(movedFrom)} to ${date(request.expectedDate)}.`) }}
    </p>
    <GoodsList v-if="cancelled" :lines="summary.lines" />
    <OrderSheet
      v-else
      :orderer="{ name: request.customer.company, details: [request.customer.city] }"
      :delivery="request.delivery"
      :delivery-title="deliveryChanged ? say('Nowy adres dostawy', 'New delivery address') : undefined"
      :from-account="request.deliveryFromAccount"
      :document="request.receipt ? 'receipt' : 'invoice'"
      :related-order-id="request.relatedOrderId"
      :sums="summary"
    >
      <GoodsList :lines="summary.lines" />
      <template #side>
        <p v-if="request.amendedAt" class="quiet">{{ say(`Zmieniono ${dateTime(request.amendedAt)}`, `Changed ${dateTime(request.amendedAt)}`) }}</p>
      </template>
    </OrderSheet>
  </ResultCard>
</template>
