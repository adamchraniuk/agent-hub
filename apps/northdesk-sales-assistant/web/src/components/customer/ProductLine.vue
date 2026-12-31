<script setup lang="ts">
import { say, spoken } from "language";
import type { CatalogueItem } from "../../../../shared/types.ts";
import { date, money, otherName, productName, quantity, unitLabel } from "../../localFormat.ts";
import { fitsLabel } from "./deviceWords.ts";

defineProps<{ item: CatalogueItem; ships?: string; reason?: string }>();
</script>

<template>
  <div class="product-line">
    <div class="what">
      <b>{{ productName(item) }}</b>
      <small v-if="spoken() === 'pl' && otherName(item)">{{ otherName(item) }}</small>
      <small v-if="item.cartridgeCode">{{ say(`kod wkładu: ${item.cartridgeCode}`, `cartridge code: ${item.cartridgeCode}`) }}</small>
      <small v-if="fitsLabel(item)">{{ fitsLabel(item) }}</small>
      <small>
        {{ money(item.unitPrice) }} {{ say("netto", "net") }} / {{ unitLabel(item) }}{{ item.unitPriceGross === undefined ? "" : say(`, ok. ${money(item.unitPriceGross)} brutto`, `, about ${money(item.unitPriceGross)} gross`) }}
      </small>
      <small v-if="reason">{{ reason }}</small>
    </div>
    <span v-if="ships" class="tag warn">{{ say(`Do wysłania ${date(ships)}`, `Ships ${date(ships)}`) }}</span>
    <span v-else-if="item.available > 0" class="tag ok">{{ say(`Na stanie ${quantity(item.available, item)}`, `In stock: ${quantity(item.available, item)}`) }}</span>
    <span v-else-if="item.restock" class="tag warn">{{ say(`Dostawa od ${date(item.restock.date)}`, `Delivery from ${date(item.restock.date)}`) }}</span>
    <span v-else class="tag bad">{{ say("Brak na stanie", "Out of stock") }}</span>
  </div>
</template>

<style scoped>
.product-line { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 14px; }
.what { flex: 1 1 200px; overflow-wrap: anywhere; }
:is(b, small) { display: block; }
</style>
