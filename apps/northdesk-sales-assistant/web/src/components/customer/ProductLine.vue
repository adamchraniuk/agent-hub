<script setup lang="ts">
import { say, spoken } from "language";
import type { CatalogueItem } from "../../../../shared/types.ts";
import { date, money, otherName, productName, quantity, unitLabel } from "../../localFormat.ts";
import { fitsLabel } from "./deviceWords.ts";

withDefaults(defineProps<{ item: CatalogueItem; showRestock?: boolean }>(), {
  showRestock: true,
});
</script>

<template>
  <div class="product-line">
    <div class="info">
      <div class="names">
        <span class="pl">{{ productName(item) }}</span>
        <span v-if="spoken() === 'pl' && otherName(item)" class="en">{{ otherName(item) }}</span>
        <span v-if="item.cartridgeCode" class="code">{{ say(`kod wkładu: ${item.cartridgeCode}`, `cartridge code: ${item.cartridgeCode}`) }}</span>
        <span v-if="fitsLabel(item)" class="code">{{ fitsLabel(item) }}</span>
      </div>
      <div class="stock">
        <span v-if="item.available > 0" class="avail yes">
          {{ say(`dostępne: ${quantity(item.available, item)}`, `available: ${quantity(item.available, item)}`) }}
        </span>
        <span v-else class="avail no">{{ say("brak w magazynie", "out of stock") }}</span>
        <span v-if="showRestock && item.available === 0 && item.restock" class="restock">
          {{ say(`dostawa: do wysłania od ${date(item.restock.date)}`, `delivery: ships from ${date(item.restock.date)}`) }}
        </span>
      </div>
    </div>
    <div class="price">
      <strong>{{ money(item.unitPrice) }}</strong>
      <span class="per">{{ say(`netto / ${unitLabel(item)}`, `net / ${unitLabel(item)}`) }}</span>
      <span v-if="item.unitPriceGross !== undefined" class="per">
        {{ say(`ok. ${money(item.unitPriceGross)} brutto`, `about ${money(item.unitPriceGross)} gross`) }}
      </span>
    </div>
  </div>
</template>

<style scoped>
.product-line {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0.15rem 1rem;
  min-width: 0;
}

.info {
  flex: 1 1 12rem;
  display: grid;
  gap: 0.15rem;
  min-width: 0;
}

.names {
  display: grid;
  min-width: 0;
}

.pl {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.en {
  font-size: 0.78rem;
  color: var(--muted);
  overflow-wrap: anywhere;
}

.code {
  font-size: 0.76rem;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.price {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 100%;
  margin-left: auto;
  display: grid;
  justify-items: end;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.per {
  font-size: 0.76rem;
  color: var(--muted);
  overflow-wrap: anywhere;
}

.stock {
  display: flex;
  flex-wrap: wrap;
  gap: 0.1rem 0.6rem;
  font-size: 0.82rem;
}

.avail.yes {
  color: var(--accent);
  font-weight: 600;
}

.avail.no {
  color: var(--danger);
  font-weight: 600;
}

.restock {
  color: var(--muted);
}
</style>
