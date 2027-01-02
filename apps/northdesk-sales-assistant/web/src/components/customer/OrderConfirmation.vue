<script setup lang="ts">
import { say } from "language";
import { computed } from "vue";
import { date } from "../../localFormat.ts";
import {
  type collectKnowledge,
  previewAmendment,
  previewDelivery,
  previewOrder,
  previewOrderer,
  salesDocument,
  type SalesPart,
  summaryFromRequest,
} from "../../salesChat.ts";
import GoodsList from "./GoodsList.vue";
import OrderSheet from "./OrderSheet.vue";
import ResultCard from "./ResultCard.vue";

type Asking = Extract<SalesPart, { type: "tool-requestOrder" | "tool-amendOrderRequest"; state: "approval-requested" }>;

const props = defineProps<{ part: Asking; knowledge: ReturnType<typeof collectKnowledge>; sending: boolean }>();
defineEmits<{ decide: [approved: boolean] }>();

const change = computed(() => {
  const { part, knowledge } = props;
  if (part.type !== "tool-amendOrderRequest") return undefined;
  const preview = previewAmendment(part.input, knowledge);
  const { request, shipDate, lines } = preview;
  const now = request && summaryFromRequest(request, knowledge.catalogue);
  return {
    ...preview,
    now,
    sums: lines.length || !now ? { ...preview, allFromStock: false } : now,
    movedFrom: request && shipDate && shipDate > request.expectedDate ? request.expectedDate : undefined,
    same: lines.length > 0 && !!shipDate && shipDate === request?.expectedDate,
  };
});

const order = computed(() => {
  const { part, knowledge } = props;
  if (part.type !== "tool-requestOrder") return undefined;
  const orderer = previewOrderer(part.input, knowledge);
  const isNew = orderer.kind === "new";
  const who = isNew ? orderer : orderer.customer;
  return {
    isNew,
    withoutTaxId: isNew && !orderer.taxId,
    second: part.input.secondRequest,
    orderer: {
      name: who ? `${who.company}, ${who.city}` : say("konto klienta", "customer account"),
      details: isNew
        ? [orderer.contactName, orderer.email, orderer.phone && `${say("tel.", "phone")} ${orderer.phone}`, orderer.taxId && `${say("NIP", "tax id")} ${orderer.taxId}`]
        : [orderer.email],
    },
    to: previewDelivery(part.input, knowledge),
    document: salesDocument(part.input, knowledge),
    summary: previewOrder(part.input, knowledge),
  };
});
</script>

<template>
  <ResultCard
    asks
    tone="warn"
    :title="change ? say(`Czy zmienić zamówienie ${change.requestId}?`, `Change the order ${change.requestId}?`) : say('Czy wysłać to zamówienie?', 'Send this order?')"
    :label="say('czeka na potwierdzenie', 'waits for confirmation')"
  >
    <OrderSheet
      :orderer="change ? change.request && { name: change.request.customer.company, details: [change.request.customer.city] } : order!.orderer"
      :delivery="change ? change.delivery ?? change.request?.delivery : order!.to?.delivery"
      :delivery-title="change?.delivery && say('Nowy adres dostawy', 'New delivery address')"
      :from-account="change ? !change.delivery && change.request?.deliveryFromAccount : order!.to?.fromAccount"
      :previous-delivery="change?.delivery && change.request?.delivery"
      :document="change ? change.request && (change.request.receipt ? 'receipt' : 'invoice') : order!.document"
      :related-order-id="change ? change.request?.relatedOrderId : order!.summary.relatedOrderId"
      :sums="change ? change.sums : order!.summary"
    >
      <template v-if="change">
        <h4 v-if="change.lines.length">{{ say("Dochodzi", "Added") }}</h4>
        <GoodsList v-if="change.lines.length" :lines="change.lines" />
        <h4 v-if="change.now">{{ say("Już w prośbie", "Already in the request") }}</h4>
        <GoodsList v-if="change.now" :lines="change.now.lines" />
      </template>
      <GoodsList v-else :lines="order!.summary.lines" />

      <template #side>
        <p v-if="change?.movedFrom" class="issue">{{ say(`Całe zamówienie wyślemy ${date(change.shipDate!)} zamiast ${date(change.movedFrom)}.`, `The whole order will ship on ${date(change.shipDate!)} instead of ${date(change.movedFrom)}.`) }}</p>
        <p v-if="change?.same" class="quiet">{{ say("Termin wysyłki bez zmian.", "The ship date stays the same.") }}</p>
        <p v-if="order?.isNew" class="issue">
          {{ say("Razem z zamówieniem powstanie konto klienta dla tej firmy.", "A customer account for this company will be made with the order.") }}
          {{ order.withoutTaxId ? say("Bez NIP-u wystawimy paragon zamiast faktury.", "Without a tax id we will issue a receipt, not an invoice.") : "" }}
        </p>
        <p v-if="order?.second" class="issue">{{ say("To druga taka sama prośba: obie trafią do Northdesk osobno.", "This is a second request just like the open one: Northdesk will get both.") }}</p>
        <p class="quiet">{{ say("Nic nie wyjdzie bez Twojego potwierdzenia. Potem sprawdzi to pracownik Northdesk.", "Nothing goes out without your confirmation. A Northdesk employee checks it next.") }}</p>
        <div class="row">
          <button type="button" class="main" :disabled="sending" @click="$emit('decide', true)">{{ change ? say("Potwierdzam zmianę", "Confirm the change") : say("Potwierdzam", "Confirm") }}</button>
          <button type="button" :disabled="sending" @click="$emit('decide', false)">{{ change ? say("Nie zmieniaj", "Do not change") : say("Anuluj", "Cancel") }}</button>
        </div>
      </template>
    </OrderSheet>
  </ResultCard>
</template>

<style scoped>
h4 { margin: 4px 0 -6px; font-size: var(--t3); }
.issue { padding: 10px 12px; font-size: var(--t2); }
.row button { min-height: var(--tap); padding-inline: 18px; }
</style>
