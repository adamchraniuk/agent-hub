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
const TONES: Record<ComparisonClass, string> = { regression: "bad", fixed: "ok", flaky: "warn", not_run: "warn", new: "", removed: "", unchanged: "" };
</script>

<template>
  <span class="tag" :class="TONES[kind]" :title="CLASS_BADGES[kind].title">{{ CLASS_BADGES[kind].label }}{{ count === undefined ? "" : `: ${count}` }}</span>
</template>
