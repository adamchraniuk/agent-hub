<script setup lang="ts">
import { say } from "language";
import { computed, ref } from "vue";
import { backOffice, openStockRequests, refreshBackOffice } from "../backOffice.ts";
import OrderRequests from "./OrderRequests.vue";
import Recounts from "./Recounts.vue";
import Areas from "./shared/Areas.vue";
import StockTable from "./StockTable.vue";

const area = ref<"orders" | "recounts" | "stock">("orders");
const areas = computed(() => [
  { id: "orders" as const, name: say("Prośby o zamówienie", "Order requests"), open: backOffice.orderRequests.length },
  { id: "recounts" as const, name: say("Przeliczenia", "Recounts"), open: openStockRequests.value.length },
  { id: "stock" as const, name: say("Magazyn", "Stock"), open: 0 },
]);
</script>

<template>
  <!-- v-show: what is typed and chosen in one part stays while the person looks at another. -->
  <Areas v-model="area" :label="say('Części zaplecza', 'Parts of the back office')" :areas="areas" :error="backOffice.error" @retry="refreshBackOffice">
    <OrderRequests v-show="area === 'orders'" />
    <Recounts v-show="area === 'recounts'" />
    <StockTable v-show="area === 'stock'" />
  </Areas>
</template>
