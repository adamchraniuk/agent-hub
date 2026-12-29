<script setup lang="ts">
import { say } from "language";
import { computed, onMounted, ref } from "vue";
import { CLASSES } from "../../../../api/src/scenarios/compare.ts";
import type { BatchDetail, BatchSummary, RunMeta } from "../../../../api/src/scenarios/types.ts";
import { api } from "../../api.ts";
import ComparisonBadge from "./ComparisonBadge.vue";
import { attempt, when } from "./state.ts";

const emit = defineEmits<{ open: [id: string] }>();

const batches = ref<BatchSummary[]>([]);
const selectedId = ref<string>();
const detail = ref<BatchDetail>();
const loading = ref(true);
const showUnchanged = ref(false);

async function load(keep?: string) {
  await attempt(async () => {
    batches.value = await api.scenarios.batches();
    const id = keep ?? selectedId.value ?? batches.value[0]?.id;
    if (id) await select(id);
  });
  loading.value = false;
}

async function select(id: string) {
  selectedId.value = id;
  await attempt(async () => {
    detail.value = await api.scenarios.batch(id);
  });
}

async function setBaseline(id: string) {
  await attempt(async () => {
    await api.scenarios.setBaseline(id);
  });
  await load(id);
}

const rows = computed(() =>
  (detail.value?.comparison?.scenarios ?? []).filter((item) => showUnchanged.value || item.class !== "unchanged"),
);
const batchRows = computed(() =>
  Object.entries(detail.value?.batch.scenarios ?? {}).map(([id, item]) => ({ id, ...item })),
);

function code(meta: RunMeta): string {
  return `${meta.git.commit ?? say("brak gita", "no git")}${meta.git.dirty ? say(" + lokalne zmiany", " + local changes") : ""}`;
}

onMounted(() => load());
</script>

<template>
  <div class="batches">
    <section class="panel list" aria-labelledby="batches-title">
      <h2 id="batches-title">{{ say("Przebiegi na modelu", "Model runs") }}</h2>
      <p class="hint">
        {{ say("Jeden wpis na każde", "One entry per") }} <code>bun run eval:agent</code>. {{ say("Każdy jest porównywany z bazowym, czyli z przebiegiem, któremu ufasz.", "Each is compared with the baseline: the run you trust.") }}
      </p>
      <p v-if="loading" class="empty">{{ say("Wczytywanie…", "Loading…") }}</p>
      <p v-else-if="!batches.length" class="empty">
        {{ say("Nie ma jeszcze przebiegu na modelu. Uruchom", "No model run yet. Run") }} <code>bun run eval:agent --repeat 3</code>
        {{ say("(używa ustawionego modelu i jego limitu), a potem ustaw wynik jako bazowy.", "(it uses the configured model and its quota), then set the result as the baseline.") }}
      </p>
      <ul v-else class="batch-list">
        <li v-for="item in batches" :key="item.id">
          <button type="button" :class="{ on: item.id === selectedId }" :aria-pressed="item.id === selectedId" @click="select(item.id)">
            <span class="line">
              <strong class="sku">{{ item.id }}</strong>
              <span v-if="item.isBaseline" class="baseline-mark">{{ say("bazowy", "baseline") }}</span>
              <span class="muted">{{ when(item.createdAt) }}</span>
            </span>
            <span class="line muted small">{{ say(`${item.meta.model} · ×${item.meta.repeat} · zaliczone ${item.passed}/${item.runs}`, `${item.meta.model} · ×${item.meta.repeat} · ${item.passed}/${item.runs} runs passed`) }}</span>
            <span v-if="item.comparison" class="line badges">
              <template v-for="kind in CLASSES" :key="kind">
                <ComparisonBadge v-if="kind !== 'unchanged' && item.comparison.counts[kind]" :kind="kind" :count="item.comparison.counts[kind]" />
              </template>
              <span v-if="!CLASSES.some((kind) => kind !== 'unchanged' && item.comparison?.counts[kind])" class="muted small">{{ say("bez zmian", "no change") }}</span>
            </span>
          </button>
        </li>
      </ul>
    </section>

    <section v-if="detail" class="panel detail" aria-labelledby="batch-detail-title">
      <header class="head">
        <h2 id="batch-detail-title" class="title">{{ detail.batch.id }}</h2>
        <span v-if="detail.isBaseline" class="baseline-mark">{{ say("bazowy", "baseline") }}</span>
        <button v-else type="button" class="primary" @click="setBaseline(detail.batch.id)">{{ say("Ustaw jako bazowy", "Set as baseline") }}</button>
      </header>
      <dl class="meta">
        <dt>Model</dt>
        <dd>{{ detail.batch.meta.model }}</dd>
        <dt>{{ say("Powtórzenia scenariusza", "Runs per scenario") }}</dt>
        <dd>{{ detail.batch.meta.repeat }}</dd>
        <dt>{{ say("Rozpoczęto", "Started") }}</dt>
        <dd>{{ when(detail.batch.createdAt) }}<template v-if="detail.batch.finishedAt"> – {{ when(detail.batch.finishedAt) }}</template></dd>
        <dt>{{ say("Kod", "Code") }}</dt>
        <dd class="sku">{{ code(detail.batch.meta) }}</dd>
        <dt>{{ say("Prompt · narzędzia", "Prompt · tools") }}</dt>
        <dd class="sku">{{ detail.batch.meta.promptHash }} · {{ detail.batch.meta.toolsHash }}</dd>
        <dt>{{ say("Dni scenariuszy", "Scenario days") }}</dt>
        <dd>{{ detail.batch.meta.today.join(", ") }}</dd>
      </dl>

      <template v-if="detail.comparison">
        <h3>{{ say(`Wobec bazowego ${detail.comparison.baselineId}`, `Against baseline ${detail.comparison.baselineId}`) }}</h3>
        <p v-if="detail.comparison.changed.length" class="hint notice">{{ say(`Co się zmieniło: ${detail.comparison.changed.join("; ")}.`, `What changed: ${detail.comparison.changed.join("; ")}.`) }}</p>
        <p v-else class="hint">{{ say("Prompt, narzędzia, model, kod, dni i liczba powtórzeń są takie same jak w bazowym.", "Prompt, tools, model, code, days and repeat are the same as the baseline's.") }}</p>
        <p class="badges">
          <ComparisonBadge v-for="kind in CLASSES" :key="kind" :kind="kind" :count="detail.comparison.counts[kind]" />
        </p>
        <label class="toggle"><input v-model="showUnchanged" type="checkbox" /> {{ say("Pokaż scenariusze bez zmian", "Show unchanged scenarios") }}</label>
        <p v-if="!rows.length" class="empty">{{ say("Każdy scenariusz działa jak w bazowym.", "Every scenario behaves as in the baseline.") }}</p>
        <ul v-else class="compare-list">
          <li v-for="item in rows" :key="item.scenarioId">
            <div class="row-head">
              <ComparisonBadge :kind="item.class" />
              <button type="button" class="link" @click="emit('open', item.scenarioId)">{{ item.scenarioId }} {{ item.title }}</button>
              <span class="muted small">
                {{ item.baseline ? `${item.baseline.passed}/${item.baseline.runs}` : "–" }} →
                {{ item.current ? `${item.current.passed}/${item.current.runs}` : "–" }}
                <template v-if="item.scenarioEdited"> · {{ say("scenariusz później zmieniono", "scenario edited since") }}</template>
              </span>
            </div>
            <ul v-if="item.expectations.length" class="changes">
              <li v-for="change in item.expectations" :key="change.expectationId" :class="change.change">
                {{ change.change === "started_failing" ? say("Teraz niezaliczone", "Now fails") : say("Teraz zaliczone", "Now passes") }}: {{ change.expected }}
                <span class="muted">({{ change.baseline.passed }}/{{ change.baseline.runs }} → {{ change.current.passed }}/{{ change.current.runs }})</span>
              </li>
            </ul>
          </li>
        </ul>
      </template>
      <template v-else>
        <p class="hint">
          {{ detail.isBaseline ? say("To jest przebieg bazowy; kolejne są z nim porównywane.", "This is the baseline; later runs are compared with it.") : say("Nie ma jeszcze przebiegu bazowego: ustaw go, aby porównywać.", "No baseline is set yet: set one to compare runs.") }}
        </p>
        <ul class="compare-list">
          <li v-for="item in batchRows" :key="item.id">
            <div class="row-head">
              <button type="button" class="link" @click="emit('open', item.id)">{{ item.id }} {{ item.title }}</button>
              <span class="muted small">{{ say("zaliczone", "passed") }} {{ item.passed }}/{{ item.runs }}<template v-if="item.notRun"> · {{ say("nie uruchomiono", "not run") }} {{ item.notRun }}</template></span>
            </div>
          </li>
        </ul>
      </template>
    </section>
  </div>
</template>

<style scoped>
.batches {
  display: grid;
  grid-template-columns: minmax(0, 22rem) minmax(0, 1fr);
  gap: 1rem;
  align-items: start;
}

@media (max-width: 1000px) {
  .batches {
    grid-template-columns: minmax(0, 1fr);
  }
}

.panel {
  display: grid;
  gap: 0.6rem;
}

.panel h2 {
  margin: 0;
}

.hint {
  margin: 0;
}

.batch-list,
.compare-list,
.changes {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.4rem;
}

.batch-list button {
  width: 100%;
  text-align: left;
  display: grid;
  gap: 0.2rem;
  padding: 0.5rem 0.7rem;
  border-radius: 8px;
}

.batch-list button.on {
  border-color: var(--accent);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem 0.5rem;
}

.badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin: 0;
}

.muted {
  color: var(--muted);
}

.small {
  font-size: 0.8rem;
}

.baseline-mark {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--accent-ink);
  background: var(--accent);
  border-radius: 999px;
  padding: 0 0.5rem;
}

.head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.8rem;
}

.title {
  font-size: 1.1rem;
  text-transform: none;
  letter-spacing: 0;
  color: var(--ink);
}

.head button {
  margin-left: auto;
}

.meta {
  margin: 0;
}

.meta dd {
  overflow-wrap: anywhere;
}

h3 {
  margin: 0.4rem 0 0;
}

.toggle {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.85rem;
}

.compare-list > li {
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 0.45rem 0.65rem;
  min-width: 0;
}

.row-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem 0.6rem;
}

.row-head .link {
  text-align: left;
  overflow-wrap: anywhere;
}

.changes {
  margin-top: 0.35rem;
  gap: 0.2rem;
  font-size: 0.85rem;
}

.changes .started_failing {
  color: var(--danger);
}

.changes .stopped_failing {
  color: var(--accent);
}
</style>
