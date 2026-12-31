<script setup lang="ts">
import { say } from "language";
import { computed, onMounted, ref } from "vue";
import { CLASSES } from "../../../../api/src/scenarios/compare.ts";
import type { BatchDetail, BatchSummary, RunMeta } from "../../../../api/src/scenarios/types.ts";
import { api } from "../../api.ts";
import { dateTime } from "../../localFormat.ts";
import Desk from "../shared/Desk.vue";
import ComparisonBadge from "./ComparisonBadge.vue";
import { attempt } from "./state.ts";

const emit = defineEmits<{ open: [id: string] }>();

const batches = ref<BatchSummary[]>([]);
const selectedId = ref<string>();
const detail = ref<BatchDetail>();
const isOpen = ref(false);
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
    const loaded = await api.scenarios.batch(id);
    if (selectedId.value === id) detail.value = loaded;
  });
}

function show(id: string) {
  isOpen.value = true;
  if (id !== selectedId.value) void select(id);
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
  <Desk v-model:open="isOpen" narrow :label="say('Serie rozmów z modelem', 'Batches of talks with the model')" :current="selectedId">
    <template #list>
      <p v-if="loading" class="waits" role="status">{{ say("Wczytuję…", "Loading…") }}</p>
      <p v-else-if="!batches.length" class="none">
        {{ say("Nie ma jeszcze żadnej serii. Uruchamia ją polecenie", "No batches yet. One is started by") }} <code>bun run eval:agent --repeat 3</code>{{ say(", które używa ustawionego modelu i może kosztować.", ", which uses the configured model and may cost money.") }}
      </p>
      <ul>
        <li v-for="item in batches" :key="item.id">
          <button type="button" :aria-current="item.id === selectedId || undefined" @click="show(item.id)">
            <b>{{ dateTime(item.createdAt) }}</b><span class="money">{{ item.passed }}/{{ item.runs }}</span>
            <small class="wide">{{ item.meta.model }}, {{ say(`powtórzenia: ${item.meta.repeat}`, `repeats: ${item.meta.repeat}`) }}</small>
            <span class="tags">
              <span v-if="item.isBaseline" class="tag ok">{{ say("bazowa", "baseline") }}</span>
              <template v-if="item.comparison">
                <template v-for="kind in CLASSES" :key="kind"><ComparisonBadge v-if="kind !== 'unchanged' && item.comparison.counts[kind]" :kind="kind" :count="item.comparison.counts[kind]" /></template>
              </template>
            </span>
          </button>
        </li>
      </ul>
    </template>

    <article v-if="detail">
      <header>
        <h2 tabindex="-1">{{ say(`Seria z ${dateTime(detail.batch.createdAt)}`, `Batch of ${dateTime(detail.batch.createdAt)}`) }}</h2>
        <p class="quiet">{{ detail.batch.meta.model }}, {{ say(`powtórzenia scenariusza: ${detail.batch.meta.repeat}`, `runs per scenario: ${detail.batch.meta.repeat}`) }}</p>
        <p v-if="detail.isBaseline">{{ say("To jest seria bazowa: z nią porównywane są kolejne.", "This is the baseline: later batches are compared with it.") }}</p>
        <button v-else type="button" @click="setBaseline(detail.batch.id)">{{ say("Ustaw jako bazową", "Set as the baseline") }}</button>
      </header>
      <template v-if="detail.comparison">
        <h3>{{ say("Wobec serii bazowej", "Against the baseline") }}</h3>
        <p v-if="detail.comparison.changed.length" class="issue">{{ say("Różnią się też ustawienia:", "The settings differ too:") }} {{ detail.comparison.changed.join("; ") }}</p>
        <p class="row"><template v-for="kind in CLASSES" :key="kind"><ComparisonBadge v-if="detail.comparison.counts[kind]" :kind="kind" :count="detail.comparison.counts[kind]" /></template></p>
        <label class="c"><input v-model="showUnchanged" type="checkbox" />{{ say("Pokaż też scenariusze bez zmian", "Show unchanged scenarios too") }}</label>
        <p v-if="!rows.length">{{ say("Każdy scenariusz działa jak w serii bazowej.", "Every scenario behaves as in the baseline.") }}</p>
        <ul>
          <li v-for="item in rows" :key="item.scenarioId">
            <p>
              <button type="button" class="txt" @click="emit('open', item.scenarioId)">{{ item.title }}</button>
              <ComparisonBadge :kind="item.class" />
            </p>
            <small>
              {{ item.scenarioId }}, {{ say("zaliczone", "passed") }} {{ item.baseline ? `${item.baseline.passed}/${item.baseline.runs}` : "–" }} → {{ item.current ? `${item.current.passed}/${item.current.runs}` : "–" }}<template v-if="item.scenarioEdited">{{ say(", scenariusz później zmieniono", ", the scenario was changed since") }}</template>
            </small>
            <p v-for="change in item.expectations" :key="change.expectationId" class="change" :class="change.change">
              {{ change.change === "started_failing" ? say("Teraz niezaliczone:", "Now fails:") : say("Teraz zaliczone:", "Now passes:") }} {{ change.expected }} ({{ change.baseline.passed }}/{{ change.baseline.runs }} → {{ change.current.passed }}/{{ change.current.runs }})
            </p>
          </li>
        </ul>
      </template>
      <template v-else>
        <p v-if="!detail.isBaseline" class="quiet">{{ say("Nie ma jeszcze serii bazowej. Ustaw ją, aby porównywać.", "There is no baseline yet. Set one to compare.") }}</p>
        <ul>
          <li v-for="item in batchRows" :key="item.id">
            <p><button type="button" class="txt" @click="emit('open', item.id)">{{ item.title }}</button></p>
            <small>{{ item.id }}, {{ say("zaliczone", "passed") }} {{ item.passed }}/{{ item.runs }}<template v-if="item.notRun">, {{ say("nie uruchomiono", "not run") }} {{ item.notRun }}</template></small>
          </li>
        </ul>
      </template>
      <details class="more">
        <summary>{{ say("Wersje w tej serii", "Versions in this batch") }}</summary>
        <small>{{ detail.batch.id }}, {{ say("kod", "code") }} {{ code(detail.batch.meta) }}, prompt {{ detail.batch.meta.promptHash }}, {{ say("narzędzia", "tools") }} {{ detail.batch.meta.toolsHash }}, {{ say("dni scenariuszy", "scenario days") }}: {{ detail.batch.meta.today.join(", ") }}<template v-if="detail.batch.finishedAt">, {{ say("koniec", "finished") }} {{ dateTime(detail.batch.finishedAt) }}</template></small>
      </details>
    </article>
    <p v-else-if="!loading" class="none">{{ say("Seria odtwarza wszystkie scenariusze na modelu i porównuje wynik z serią bazową, czyli tą, której ufasz.", "A batch plays every scenario on the model and compares the result with the baseline: the batch you trust.") }}</p>
  </Desk>
</template>

<style scoped>
.none { padding: 16px; color: var(--soft); overflow-wrap: anywhere; }
.wide { grid-column: 1 / -1; }
article { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; max-width: 900px; padding: 22px clamp(16px, 2.6vw, 34px); overflow-wrap: anywhere; }
header { display: grid; gap: 8px; justify-items: start; }
h2 { font-size: var(--t5); }
article li { padding: 9px 0; border-top: 1px solid var(--line); }
article li > p:first-child { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
.change { margin-top: 3px; font-size: var(--t2); }
.started_failing { color: var(--bad); }
.stopped_failing { color: var(--ok); }
</style>
