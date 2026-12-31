<script setup lang="ts">
import type { CatalogueItem } from "../../../../shared/types.ts";
import ProductLine from "./ProductLine.vue";

defineProps<{ items: { item: CatalogueItem; ships?: string; reason?: string }[] }>();
</script>

<template>
  <ul class="product-rows">
    <li v-for="row in items" :key="row.item.sku"><ProductLine v-bind="row" /></li>
  </ul>
</template>

<style scoped>
.product-rows { margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--line); font-size: 15px; }
li { padding: 8px 0; border-bottom: 1px solid var(--line); }
li:last-child { padding-bottom: 0; border: 0; }
</style>
