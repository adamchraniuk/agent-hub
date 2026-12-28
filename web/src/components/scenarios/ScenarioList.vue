<script setup lang="ts">
import { computed, ref } from "vue";
import type { RunAllSummary, ScenarioStatus } from "../../../../api/src/scenarios/types.ts";
import { api } from "../../api.ts";
import RunBadge from "./RunBadge.vue";
import { attempt, fold, scenarios, STATUS_LABELS } from "./state.ts";
import StatusChip from "./StatusChip.vue";

const emit = defineEmits<{ open: [id: string]; add: [] }>();

const category = ref("all");
const status = ref<ScenarioStatus | "all">("all");
const outcome = ref<"all" | "failing">("all");
const query = ref("");
const runAll = ref<RunAllSummary>();
const running = ref(false);

const categories = computed(() => [...new Set(scenarios.summaries.map((item) => item.category))].sort());
const counts = computed(() => {
  const byStatus = { proposed: 0, reviewed: 0, disputed: 0 } as Record<ScenarioStatus, number>;
  for (const item of scenarios.summaries) byStatus[item.status] += 1;
  return byStatus;
});
const failing = (item: (typeof scenarios.summaries)[number]) =>
  Object.values(item.latest).some((run) => run?.status === "fail");

const visible = computed(() =>
  scenarios.summaries.filter(
    (item) =>
      (category.value === "all" || item.category === category.value) &&
      (status.value === "all" || item.status === status.value) &&
      (outcome.value === "all" || failing(item)) &&
      (!query.value.trim() || fold(`${item.id} ${item.title}`).includes(fold(query.value.trim()))),
  ),
);

async function runAllChecks() {
  running.value = true;
  await attempt(async () => {
    const summary = await api.scenarios.runAll();
    runAll.value = summary;
    scenarios.summaries = summary.summaries;
  });
  running.value = false;
}
</script>

<template>
  <section class="panel list-panel" aria-labelledby="scenario-list-title">
    <header class="list-head">
      <div>
        <h2 id="scenario-list-title">Scenarios</h2>
        <p class="hint">
          A scenario is what a customer writes and what the assistant's tools must find for it. Tool checks run
          instantly against the real catalogue; a model run or an imported transcript checks the conversation.
        </p>
      </div>
      <div class="head-actions">
        <button type="button" :disabled="running" @click="runAllChecks">
          {{ running ? "Running…" : "Run all tool checks" }}
        </button>
        <button type="button" class="primary add" @click="emit('add')">+ Add scenario</button>
      </div>
    </header>

    <p v-if="runAll" class="run-all" role="status">
      Tool checks on {{ runAll.ran }} scenarios:
      <strong class="ok">{{ runAll.passed }} passed</strong>,
      <strong :class="runAll.failed ? 'bad' : ''">{{ runAll.failed }} failed</strong>,
      {{ runAll.noChecks }} with nothing to check at tool level.
      <button v-if="runAll.failed" type="button" class="link" @click="outcome = 'failing'">Show failing</button>
    </p>

    <div class="filters" role="group" aria-label="Filter scenarios">
      <label class="field">
        <span>Category</span>
        <select v-model="category">
          <option value="all">All categories</option>
          <option v-for="name in categories" :key="name" :value="name">{{ name }}</option>
        </select>
      </label>
      <label class="field grow">
        <span>Search</span>
        <input v-model="query" type="search" placeholder="Title or SCN-…" />
      </label>
      <div class="chips" role="group" aria-label="Review status">
        <button type="button" :class="{ on: status === 'all' }" :aria-pressed="status === 'all'" @click="status = 'all'">
          All {{ scenarios.summaries.length }}
        </button>
        <button
          v-for="value in (['proposed', 'reviewed', 'disputed'] as const)"
          :key="value"
          type="button"
          :class="[value, { on: status === value }]"
          :aria-pressed="status === value"
          @click="status = value"
        >
          {{ STATUS_LABELS[value] }} {{ counts[value] }}
        </button>
        <button type="button" :class="{ on: outcome === 'failing' }" :aria-pressed="outcome === 'failing'" @click="outcome = outcome === 'failing' ? 'all' : 'failing'">
          Failing only
        </button>
      </div>
    </div>

    <p v-if="!scenarios.summaries.length" class="empty">Loading scenarios…</p>
    <p v-else-if="!visible.length" class="empty">No scenario matches these filters.</p>
    <ul v-else class="scenario-list">
      <li v-for="item in visible" :key="item.id">
        <button type="button" class="row" @click="emit('open', item.id)">
          <span class="ident">
            <span class="sku">{{ item.id }}</span>
            <StatusChip :status="item.status" />
            <span v-if="item.origin === 'added'" class="origin">added</span>
            <span
              v-if="item.seedChanged"
              class="seed-changed"
              title="The repo's version of this scenario differs from your edited copy. Your copy is kept; compare it with data/agent-scenarios.json."
            >seed updated since your edit</span>
          </span>
          <span class="title">{{ item.title }}</span>
          <span class="meta">
            {{ item.category }} · {{ item.turns }} {{ item.turns === 1 ? "message" : "messages" }} ·
            {{ item.toolExpectations }} tool {{ item.toolExpectations === 1 ? "check" : "checks" }} ·
            {{ item.conversationExpectations }} conversation {{ item.conversationExpectations === 1 ? "check" : "checks" }}
            <span v-if="item.suggested" class="suggested">· {{ item.suggested }} proposed by the tools</span>
          </span>
          <span class="runs">
            <RunBadge mode="tools" :run="item.latest.tools" compact />
            <RunBadge mode="model" :run="item.latest.model" compact />
            <RunBadge mode="transcript" :run="item.latest.transcript" compact />
          </span>
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.list-panel {
  display: grid;
  gap: 0.75rem;
}

.list-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.75rem 1.5rem;
}

.list-head h2 {
  margin-bottom: 0.25rem;
}

.list-head .hint {
  max-width: 44rem;
  margin: 0;
}

.head-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.add {
  font-weight: 650;
  padding: 0.5rem 1rem;
}

.run-all {
  margin: 0;
  padding: 0.45rem 0.7rem;
  border-radius: 8px;
  background: var(--bg);
  font-size: 0.9rem;
}

.run-all .ok {
  color: var(--accent);
}

.run-all .bad {
  color: var(--danger);
}

.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.6rem 1rem;
}

.field {
  display: grid;
  gap: 0.2rem;
  font-size: 0.8rem;
  color: var(--muted);
}

.field.grow {
  flex: 1 1 12rem;
}

.field select,
.field input {
  color: var(--ink);
  min-width: 0;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.chips button {
  border-radius: 999px;
  padding: 0.25rem 0.7rem;
  font-size: 0.85rem;
}

.chips button.on {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-ink);
}

.scenario-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.4rem;
}

.row {
  width: 100%;
  text-align: left;
  display: grid;
  grid-template-columns: 11rem minmax(0, 1fr) auto;
  grid-template-areas:
    "ident title runs"
    "ident meta runs";
  gap: 0.1rem 1rem;
  align-items: center;
  padding: 0.55rem 0.8rem;
  border-radius: 8px;
}

.row:hover {
  border-color: var(--accent);
}

.ident {
  grid-area: ident;
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  align-items: center;
}

.title {
  grid-area: title;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.meta {
  grid-area: meta;
  font-size: 0.8rem;
  color: var(--muted);
}

.suggested {
  color: var(--gap-ink);
}

.runs {
  grid-area: runs;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.3rem;
}

.seed-changed {
  font-size: 0.72rem;
  color: var(--gap-ink);
  background: var(--gap);
  border-radius: 999px;
  padding: 0 0.45rem;
}

.origin {
  font-size: 0.72rem;
  color: var(--muted);
  border: 1px dashed var(--line);
  border-radius: 999px;
  padding: 0 0.45rem;
}

@media (max-width: 900px) {
  .row {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "ident" "title" "meta" "runs";
  }

  .runs {
    justify-content: flex-start;
    margin-top: 0.25rem;
  }
}
</style>
