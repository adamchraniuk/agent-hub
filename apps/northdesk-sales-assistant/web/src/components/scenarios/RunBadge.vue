<script setup lang="ts">
import type { RunMode, RunSummary } from "../../../../api/src/scenarios/types.ts";
import { MODE_LABELS, RUN_LABELS, when } from "./state.ts";

defineProps<{ mode: RunMode; run?: RunSummary; compact?: boolean }>();

const SHORT: Record<RunMode, string> = { tools: "Tools", model: "Model", transcript: "Transcript" };
</script>

<template>
  <span
    class="run-badge"
    :class="run ? run.status.replace(' ', '-') : 'none'"
    :title="run ? `${MODE_LABELS[mode]}: ${RUN_LABELS[run.status]} · ${run.passed} of ${run.passed + run.failed} checks passed · ${run.playedBy} · ${when(run.ranAt)}` : `${MODE_LABELS[mode]}: never run`"
  >
    <span class="mode">{{ compact ? SHORT[mode] : MODE_LABELS[mode] }}</span>
    <span class="value">
      <template v-if="!run">–</template>
      <template v-else-if="run.status === 'pass' || run.status === 'fail'">
        {{ run.status }} {{ run.passed }}/{{ run.passed + run.failed }}
      </template>
      <template v-else>{{ RUN_LABELS[run.status] }}</template>
    </span>
  </span>
</template>

<style scoped>
.run-badge {
  display: inline-flex;
  align-items: baseline;
  gap: 0.3rem;
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 0.05rem 0.55rem;
  font-size: 0.76rem;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.mode {
  color: var(--muted);
}

.value {
  font-weight: 650;
}

.pass {
  border-color: var(--accent);
}

.pass .value {
  color: var(--accent);
}

.fail {
  border-color: var(--danger);
  background: color-mix(in srgb, var(--danger) 9%, transparent);
}

.fail .value {
  color: var(--danger);
}

.not-run .value,
.none .value,
.no-checks .value {
  color: var(--muted);
  font-weight: 500;
}
</style>
