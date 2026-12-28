<script setup lang="ts">
import type { CatalogueItem } from "../../../../shared/types.ts";
import { datePl, quantityPl, unitLabelPl, zl } from "../../format.ts";
import { fitsLabel } from "./deviceWords.ts";

withDefaults(defineProps<{ item: CatalogueItem; showRestock?: boolean }>(), {
  showRestock: true,
});
</script>

<template>
  <div class="product-line">
    <div class="info">
      <div class="names">
        <span class="pl">{{ item.namePl || item.name }}</span>
        <span v-if="item.namePl && item.name !== item.namePl" class="en">{{ item.name }}</span>
        <span v-if="item.cartridgeCode" class="code">kod wkładu: {{ item.cartridgeCode }}</span>
        <span v-if="fitsLabel(item)" class="code">{{ fitsLabel(item) }}</span>
      </div>
      <div class="stock">
        <span v-if="item.available > 0" class="avail yes">
          dostępne: {{ quantityPl(item.available, item) }}
        </span>
        <span v-else class="avail no">brak w magazynie</span>
        <span v-if="showRestock && item.available === 0 && item.restock" class="restock">
          dostawa: do wysłania od {{ datePl(item.restock.date) }}
        </span>
      </div>
    </div>
    <div class="price">
      <strong>{{ zl(item.unitPrice) }}</strong>
      <span class="per">netto / {{ unitLabelPl(item) }}</span>
      <span v-if="item.unitPriceGross !== undefined" class="per">
        ok. {{ zl(item.unitPriceGross) }} brutto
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
