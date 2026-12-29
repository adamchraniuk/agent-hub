<script setup lang="ts">
import type { DeliveryAddress } from "../../../../shared/types.ts";
import type { SalesDocument } from "../../salesChat.ts";

withDefaults(
  defineProps<{
    delivery: DeliveryAddress;
    document?: SalesDocument;
    heading?: string;
    previous?: DeliveryAddress;
    fromAccount?: boolean;
  }>(),
  { heading: "Dostawa" },
);

function oneLine(address: DeliveryAddress) {
  const place = `${address.postalCode} ${address.city}`.trim();
  return [address.recipient, address.street, place].filter(Boolean).join(", ");
}
</script>

<template>
  <section class="detail-box" :aria-label="heading">
    <p class="heading">{{ heading }}</p>
    <dl>
      <template v-if="delivery.recipient">
        <dt>Odbiorca</dt>
        <dd>{{ delivery.recipient }}</dd>
      </template>
      <dt>Adres</dt>
      <dd v-if="delivery.street">
        {{ delivery.street }}<br />
        {{ delivery.postalCode }} {{ delivery.city }}
        <span v-if="fromAccount" class="source">adres firmy z konta</span>
      </dd>
      <dd v-else-if="fromAccount">Adres firmy z konta<template v-if="delivery.city">, {{ delivery.city }}</template></dd>
      <dd v-else>{{ delivery.postalCode }} {{ delivery.city }}</dd>
      <template v-if="delivery.phone">
        <dt>Telefon</dt>
        <dd>{{ delivery.phone }}</dd>
      </template>
      <template v-if="document">
        <dt>Dokument sprzedaży</dt>
        <dd>{{ document === "receipt" ? "paragon" : "faktura VAT" }}</dd>
      </template>
    </dl>
    <p v-if="previous" class="previous">Dotychczas: <s>{{ oneLine(previous) }}</s></p>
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
