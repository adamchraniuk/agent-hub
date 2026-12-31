<script setup lang="ts">
import { say } from "language";
import { computed, ref } from "vue";
import { backOffice, openStockRequests, refreshBackOffice } from "../backOffice.ts";
import OrderRequests from "./OrderRequests.vue";
import Recounts from "./Recounts.vue";
import StockTable from "./StockTable.vue";

const area = ref<"orders" | "recounts" | "stock">("orders");
const areas = computed(() => [
  { id: "orders" as const, name: say("Prośby o zamówienie", "Order requests"), open: backOffice.orderRequests.length },
  { id: "recounts" as const, name: say("Przeliczenia", "Recounts"), open: openStockRequests.value.length },
  { id: "stock" as const, name: say("Magazyn", "Stock"), open: 0 },
]);
</script>

<template>
  <main class="back-office">
    <nav class="chips" :aria-label="say('Części zaplecza', 'Parts of the back office')">
      <button v-for="{ id, name, open } in areas" :key="id" type="button" :aria-pressed="area === id" @click="area = id">{{ name }}{{ open ? `: ${open}` : "" }}</button>
    </nav>
    <div v-if="backOffice.error" class="error" role="alert">
      <p>{{ backOffice.error }}</p>
      <button type="button" class="s" @click="refreshBackOffice">{{ say("Wczytaj ponownie", "Load again") }}</button>
    </div>
    <!-- v-show: what is typed and chosen in one part stays while the person looks at another. -->
    <OrderRequests v-show="area === 'orders'" />
    <Recounts v-show="area === 'recounts'" />
    <StockTable v-show="area === 'stock'" />
  </main>
</template>

<style scoped>
.back-office { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.chips { flex: none; padding: 9px 14px; border-bottom: 1px solid var(--line); }
.error { flex: none; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 14px; padding: 8px 16px; background: var(--bad-bg); color: var(--bad); }
.error button { background: transparent; border-color: currentColor; }
</style>
