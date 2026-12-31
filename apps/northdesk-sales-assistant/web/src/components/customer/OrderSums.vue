<script setup lang="ts">
import { say } from "language";
import { computed } from "vue";
import { vat } from "../../format.ts";
import { date, money } from "../../localFormat.ts";
import type { OrderSummaryData } from "../../salesChat.ts";

const props = defineProps<{ sums: Omit<OrderSummaryData, "lines"> }>();

const tax = computed(() => {
  const { total, totalGross, vatRate } = props.sums;
  return total !== undefined && totalGross !== undefined ? vat(total, totalGross, vatRate) : undefined;
});
</script>

<template>
  <dl class="sums">
    <dt>{{ say("Netto", "Net") }}</dt>
    <dd>{{ sums.total === undefined ? say("do potwierdzenia", "to be confirmed") : money(sums.total) }}</dd>
    <template v-if="tax">
      <dt>VAT {{ tax.percent }}</dt>
      <dd>{{ money(tax.amount) }}</dd>
      <dt>{{ say("Do zapłaty", "To pay") }}</dt>
      <dd class="pay">{{ money(sums.totalGross!) }}</dd>
    </template>
    <dt>{{ say("Do wysłania", "Ships") }}</dt>
    <dd>
      {{ sums.shipDate ? date(sums.shipDate) : sums.allFromStock ? say("od ręki", "in stock now") : say("termin do potwierdzenia", "date to be confirmed") }}
      <small v-if="sums.shipDate && sums.allFromStock">{{ say("wszystko od ręki", "all in stock") }}</small>
    </dd>
    <template v-if="sums.deliveryDate">
      <dt>{{ say("Dostawa ok.", "Delivery about") }}</dt>
      <dd>{{ date(sums.deliveryDate) }}</dd>
    </template>
  </dl>
</template>

<style scoped>
.sums { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 16px; align-items: baseline; margin: 0; font-size: var(--t2); }
dt { color: var(--soft); }
dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
small { display: block; }
.pay { font-size: var(--t4); font-weight: 700; }
</style>
