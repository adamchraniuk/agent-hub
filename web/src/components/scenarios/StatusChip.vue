<script setup lang="ts">
import type { ScenarioStatus } from "../../../../api/src/scenarios/types.ts";
import { STATUS_LABELS } from "./state.ts";

defineProps<{ status: ScenarioStatus }>();
</script>

<template>
  <span class="status-chip" :class="status">{{ STATUS_LABELS[status] }}</span>
</template>

<style scoped>
.status-chip {
  display: inline-block;
  border-radius: 999px;
  padding: 0.05rem 0.55rem;
  font-size: 0.74rem;
  font-weight: 650;
  border: 1px solid currentColor;
  white-space: nowrap;
}

.proposed {
  color: var(--gap-ink);
  background: var(--gap);
  border-color: transparent;
}

.reviewed {
  color: var(--accent);
}

.disputed {
  color: var(--danger);
}
</style>
