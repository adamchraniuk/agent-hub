<script setup lang="ts">
import { say } from "language";
import type { AgentTools } from "../../../../shared/types.ts";
import { plural } from "../../format.ts";
import ProductRows from "./ProductRows.vue";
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
    <p v-if="result.matches.length === 0">
      {{ say("Brak pasujących produktów w ofercie.", "No matching products in the offer.") }}
    </p>
    <ProductRows v-else :items="result.matches.map((item) => ({ item }))" />
  </ResultCard>
</template>
