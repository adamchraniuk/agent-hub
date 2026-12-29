<script setup lang="ts">
withDefaults(
  defineProps<{ tone?: "neutral" | "ok" | "warn" | "bad"; title?: string; label?: string }>(),
  { tone: "neutral" },
);
</script>

<template>
  <section class="result-card" :class="tone">
    <header v-if="title || label || $slots.header" class="head">
      <slot name="header">
        <span v-if="title" class="title">{{ title }}</span>
      </slot>
      <span v-if="label" class="label">{{ label }}</span>
    </header>
    <slot />
  </section>
</template>

<style scoped>
.result-card {
  --tone: var(--line);
  --tone-ink: var(--muted);
  --tone-soft: transparent;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  padding: 0.8rem 0.95rem;
  box-shadow: inset 3px 0 0 var(--tone);
  color: var(--ink);
  font-size: 0.92rem;
  min-width: 0;
}

.result-card.ok {
  --tone: var(--accent);
  --tone-ink: var(--accent);
  --tone-soft: color-mix(in srgb, var(--accent) 12%, transparent);
}

.result-card.warn {
  --tone: #c98a1b;
  --tone-ink: var(--gap-ink);
  --tone-soft: var(--gap);
}

.result-card.bad {
  --tone: var(--danger);
  --tone-ink: var(--danger);
  --tone-soft: color-mix(in srgb, var(--danger) 12%, transparent);
}

.head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.3rem 0.75rem;
  margin-bottom: 0.55rem;
}

.title {
  font-size: 0.74rem;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--muted);
}

.label {
  border-radius: 999px;
  padding: 0.1rem 0.6rem;
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--tone-ink);
  background: var(--tone-soft);
  border: 1px solid var(--tone);
}
</style>
