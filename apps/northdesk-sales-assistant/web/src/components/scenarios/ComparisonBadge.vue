<script lang="ts">
import { say } from "language";
import type { ComparisonClass } from "../../../../api/src/scenarios/types.ts";

export const CLASS_BADGES: Record<ComparisonClass, { label: string; title: string }> = {
  regression: { label: say("regresja", "regression"), title: say("Regresja: każda próba niezaliczona, a w bazowym zaliczone", "Regression: every run failed where the baseline passed") },
  fixed: { label: say("naprawione", "fixed"), title: say("Naprawione: każda próba zaliczona, a w bazowym niezaliczone", "Fixed: every run passed where the baseline failed") },
  flaky: { label: say("niestabilne", "unstable"), title: say("Niestabilne: próby dają różne wyniki albo jedna próba to za mało", "Unstable: runs disagree, or one run is too few to tell") },
  new: { label: say("nowy", "new"), title: say("Nowy: nie ma go w bazowym", "New: not in the baseline") },
  removed: { label: say("usunięty", "removed"), title: say("Usunięty: jest tylko w bazowym", "Removed: only in the baseline") },
  not_run: { label: say("nie uruchomiono", "not run"), title: say("Nie uruchomiono: dostawca modelu był niedostępny", "Not run: the provider was unavailable") },
  unchanged: { label: say("bez zmian", "unchanged"), title: say("Bez zmian wobec bazowego", "Unchanged against the baseline") },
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
