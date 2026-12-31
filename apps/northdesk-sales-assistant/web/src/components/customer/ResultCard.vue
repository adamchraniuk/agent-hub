<script setup lang="ts">
withDefaults(
  defineProps<{ tone?: "neutral" | "ok" | "warn" | "bad"; title: string; label?: string; asks?: boolean }>(),
  { tone: "neutral" },
);
</script>

<template>
  <section class="result-card" :class="{ asks }" :aria-label="title">
    <header>
      <h3>{{ title }}</h3>
      <span v-if="label" class="tag" :class="tone">{{ label }}</span>
    </header>
    <slot />
  </section>
</template>

<style scoped>
.result-card { container: sheet / inline-size; display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; width: 100%; padding: 16px 18px; border: 1px solid var(--line); border-radius: var(--r3); background: var(--raise); color: var(--ink); font-size: var(--t3); }
.result-card.asks { border-color: var(--warn); }
header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 5px 12px; }
h3 { margin: 0; font-size: var(--t4); line-height: 1.25; overflow-wrap: anywhere; }
.result-card > :deep(p) { margin: 0; }
@media (max-width: 600px) { .result-card { padding: 14px; } }
</style>
