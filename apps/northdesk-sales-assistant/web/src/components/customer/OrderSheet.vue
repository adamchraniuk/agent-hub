<script setup lang="ts">
import { say } from "language";
import type { DeliveryAddress } from "../../../../shared/types.ts";
import type { OrderSummaryData, SalesDocument } from "../../salesChat.ts";
import OrderSums from "./OrderSums.vue";

/** An order the way the hub draws it: details on the left, sums and buttons on the right where there is room for both. */
defineProps<{
  orderer?: { name: string; details: (string | undefined)[] };
  delivery?: DeliveryAddress;
  deliveryTitle?: string;
  fromAccount?: boolean;
  previousDelivery?: DeliveryAddress;
  document?: SalesDocument;
  relatedOrderId?: string;
  sums: Omit<OrderSummaryData, "lines">;
}>();

const placeOf = ({ postalCode, city }: DeliveryAddress) => `${postalCode} ${city}`.trim();
const oneLine = (address: DeliveryAddress) => [address.recipient, address.street, placeOf(address)].filter(Boolean).join(", ");
</script>

<template>
  <div class="order-sheet">
    <div class="part">
      <dl class="parties">
        <div v-if="orderer">
          <dt>{{ say("Zamawiający", "Ordered by") }}</dt>
          <dd>
            <b>{{ orderer.name }}</b>
            <span v-for="detail in orderer.details.filter(Boolean)" :key="detail">{{ detail }}</span>
          </dd>
        </div>
        <div v-if="delivery">
          <dt>{{ deliveryTitle ?? say("Dostawa", "Delivery") }}</dt>
          <dd>
            <b v-if="delivery.recipient">{{ delivery.recipient }}</b>
            <span v-if="delivery.street">{{ delivery.street }}, {{ placeOf(delivery) }}{{ fromAccount ? say(" (z konta)", " (from the account)") : "" }}</span>
            <span v-else-if="fromAccount">{{ say("adres firmy z konta", "company address from the account") }}{{ delivery.city ? `, ${delivery.city}` : "" }}</span>
            <span v-else>{{ placeOf(delivery) }}</span>
            <span v-if="delivery.phone">{{ say("tel.", "phone") }} {{ delivery.phone }}</span>
            <small v-if="previousDelivery">{{ say("Dotychczas:", "Until now:") }} <s>{{ oneLine(previousDelivery) }}</s></small>
          </dd>
        </div>
        <div v-if="document">
          <dt>{{ say("Dokument", "Document") }}</dt>
          <dd><b>{{ document === "receipt" ? say("paragon", "receipt") : say("faktura VAT", "VAT invoice") }}</b></dd>
        </div>
        <div v-if="relatedOrderId">
          <dt>{{ say("Dosłanie do zamówienia", "To ship with order") }}</dt>
          <dd><b>{{ relatedOrderId }}</b></dd>
        </div>
      </dl>
      <slot />
    </div>
    <div class="part">
      <OrderSums :sums="sums" />
      <slot name="side" />
    </div>
  </div>
</template>

<style scoped>
.order-sheet, .part { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; align-content: start; }
.part > :deep(p) { margin: 0; }
.parties { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 10px 20px; margin: 0; font-size: var(--t2); overflow-wrap: anywhere; }
dt, small { color: var(--soft); font-size: var(--t1); }
dd { margin: 0; }
:is(b, span, small) { display: block; }
@container sheet (min-width: 760px) { .order-sheet { grid-template-columns: minmax(0, 1fr) 290px; gap: 32px; } }
</style>
