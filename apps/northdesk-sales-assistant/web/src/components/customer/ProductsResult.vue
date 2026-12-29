<script setup lang="ts">
import { say } from "language";
import type { AgentTools } from "../../../../shared/types.ts";
import { plural } from "../../format.ts";
import ProductLine from "./ProductLine.vue";
import ResultCard from "./ResultCard.vue";

defineProps<{ result: AgentTools["findProducts"]["output"]; query?: string }>();
</script>

<template>
  <ResultCard
    :title="query ? say(`Produkty: „${query}”`, `Products: “${query}”`) : say('Znalezione produkty', 'Products found')"
    :label="
      result.matches.length > 0
        ? `${result.matches.length} ${say(plural(result.matches.length, 'produkt', 'produkty', 'produktów'), plural(result.matches.length, 'product', 'products', 'products'))}`
        : undefined
    "
  >
    <p v-if="result.matches.length === 0" class="none">
      {{ say("Brak pasujących produktów w ofercie.", "No matching products in the offer.") }}
    </p>
    <ul v-else class="products">
      <li v-for="item in result.matches" :key="item.sku">
        <ProductLine :item="item" />
      </li>
    </ul>
  </ResultCard>
</template>

<style scoped>
.none {
  margin: 0;
  color: var(--muted);
}

.products {
  list-style: none;
  margin: 0;
  padding: 0;
}

.products li {
  padding: 0.55rem 0;
  border-top: 1px solid var(--line);
}

.products li:first-child {
  border-top: none;
  padding-top: 0;
}

.products li:last-child {
  padding-bottom: 0;
}
</style>
