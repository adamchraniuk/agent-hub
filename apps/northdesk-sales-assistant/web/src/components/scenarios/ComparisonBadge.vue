<script lang="ts">
import type { ComparisonClass } from "../../../../api/src/scenarios/types.ts";

// The owner asked for these words on the badges; the tooltip says it in English for the rest of the staff UI.
export const CLASS_BADGES: Record<ComparisonClass, { label: string; title: string }> = {
  regression: { label: "regresja", title: "Regression: every run failed where the baseline passed" },
  fixed: { label: "naprawione", title: "Fixed: every run passed where the baseline failed" },
  flaky: { label: "niestabilne", title: "Unstable: runs disagree, or one run is too few to tell" },
  new: { label: "nowy", title: "New: not in the baseline" },
  removed: { label: "usunięty", title: "Removed: only in the baseline" },
  not_run: { label: "nie uruchomiono", title: "Not run: the provider was unavailable" },
  unchanged: { label: "bez zmian", title: "Unchanged against the baseline" },
};
</script>

<script setup lang="ts">
defineProps<{ kind: ComparisonClass; count?: number }>();
</script>

<template>
  <span class="class-badge" :class="kind" :title="CLASS_BADGES[kind].title">
    {{ count === undefined ? CLASS_BADGES[kind].label : `${count} ${CLASS_BADGES[kind].label}` }}
  </span>
</template>

<style scoped>
.class-badge {
  display: inline-block;
  border-radius: 999px;
  padding: 0.05rem 0.55rem;
  font-size: 0.76rem;
  font-weight: 650;
  border: 1px solid var(--line);
  color: var(--muted);
  white-space: nowrap;
}

.regression {
  color: var(--danger);
  border-color: var(--danger);
  background: color-mix(in srgb, var(--danger) 10%, transparent);
}

.fixed {
  color: var(--accent);
  border-color: var(--accent);
}

.flaky,
.not_run {
  color: var(--gap-ink);
  background: var(--gap);
  border-color: transparent;
}

.new,
.removed {
  color: var(--ink);
}
</style>
