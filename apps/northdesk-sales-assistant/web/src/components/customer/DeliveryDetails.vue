<script setup lang="ts">
import { say } from "language";
import { computed } from "vue";
import type { DeliveryAddress } from "../../../../shared/types.ts";
import type { SalesDocument } from "../../salesChat.ts";

const props = defineProps<{
    delivery: DeliveryAddress;
    document?: SalesDocument;
    heading?: string;
    previous?: DeliveryAddress;
    fromAccount?: boolean;
}>();
const title = computed(() => props.heading ?? say("Dostawa", "Delivery"));

function oneLine(address: DeliveryAddress) {
  const place = `${address.postalCode} ${address.city}`.trim();
  return [address.recipient, address.street, place].filter(Boolean).join(", ");
}
</script>

<template>
  <section class="detail-box" :aria-label="title">
    <p class="heading">{{ title }}</p>
    <dl>
      <template v-if="delivery.recipient">
        <dt>{{ say("Odbiorca", "Recipient") }}</dt>
        <dd>{{ delivery.recipient }}</dd>
      </template>
      <dt>{{ say("Adres", "Address") }}</dt>
      <dd v-if="delivery.street">
        {{ delivery.street }}<br />
        {{ delivery.postalCode }} {{ delivery.city }}
        <span v-if="fromAccount" class="source">{{ say("adres firmy z konta", "company address from the account") }}</span>
      </dd>
      <dd v-else-if="fromAccount">{{ say("Adres firmy z konta", "Company address from the account") }}<template v-if="delivery.city">, {{ delivery.city }}</template></dd>
      <dd v-else>{{ delivery.postalCode }} {{ delivery.city }}</dd>
      <template v-if="delivery.phone">
        <dt>{{ say("Telefon", "Phone") }}</dt>
        <dd>{{ delivery.phone }}</dd>
      </template>
      <template v-if="document">
        <dt>{{ say("Dokument sprzedaży", "Sales document") }}</dt>
        <dd>{{ document === "receipt" ? say("paragon", "receipt") : say("faktura VAT", "VAT invoice") }}</dd>
      </template>
    </dl>
    <p v-if="previous" class="previous">{{ say("Dotychczas:", "Until now:") }} <s>{{ oneLine(previous) }}</s></p>
  </section>
</template>

<style scoped>
.source {
  display: block;
  font-size: 0.8rem;
  font-weight: 400;
  color: var(--muted);
}

.previous {
  margin: 0.45rem 0 0;
  font-size: 0.82rem;
  color: var(--muted);
}

.previous s {
  text-decoration-color: color-mix(in srgb, var(--muted) 60%, transparent);
}
</style>
