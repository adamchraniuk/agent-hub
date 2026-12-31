<script setup lang="ts">
import { say } from "language";
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";
import type { RunAllSummary, ScenarioStatus } from "../../../../api/src/scenarios/types.ts";
import { api } from "../../api.ts";
import Desk from "../shared/Desk.vue";
import Icon from "../shared/Icon.vue";
import ScenarioDetail from "./ScenarioDetail.vue";
import ScenarioEditor from "./ScenarioEditor.vue";
import { attempt, categoryName, fold, resultsOf, scenarios, STATUS_LABELS, STATUS_TONES } from "./state.ts";

const STATUSES = ["proposed", "reviewed", "disputed"] as const;

const category = ref("");
const status = ref<ScenarioStatus | "">("");
const onlyFailing = ref(false);
const query = ref("");
const runAll = ref<RunAllSummary>();
const running = ref(false);

const selected = ref<string>();
const isOpen = ref(false);
/** `new` has no scenario behind it yet. */
const editing = ref<"new" | "chosen">();
const shown = useTemplateRef<{ mayLeave: () => boolean }>("shown");
const box = useTemplateRef("box");

const categories = computed(() => [...new Set(scenarios.summaries.map((item) => item.category))].sort((a, b) => categoryName(a).localeCompare(categoryName(b))));
const countOf = (value: ScenarioStatus) => scenarios.summaries.filter((item) => item.status === value).length;
const visible = computed(() => {
  const asked = fold(query.value.trim());
  return scenarios.summaries.filter(
    (item) =>
      (!category.value || item.category === category.value) &&
      (!status.value || item.status === status.value) &&
      (!onlyFailing.value || Object.values(item.latest).some((run) => run?.status === "fail")) &&
      (!asked || fold(`${item.id} ${item.title}`).includes(asked)),
  );
});
watch(() => scenarios.summaries[0]?.id, (first) => { selected.value ??= first; }, { immediate: true });

const mayLeave = () => shown.value?.mayLeave() ?? true;

function show(id: string): boolean {
  if (id !== selected.value || editing.value === "new") {
    if (!mayLeave()) return false;
    selected.value = id;
    editing.value = undefined;
  }
  isOpen.value = true;
  return true;
}

function add() {
  if (editing.value !== "new" && !mayLeave()) return;
  editing.value = "new";
  isOpen.value = true;
}

function edit() {
  if (mayLeave()) editing.value = "chosen";
}

function cancel() {
  if (!mayLeave()) return;
  if (editing.value === "new") isOpen.value = false;
  editing.value = undefined;
}

function saved(id: string) {
  selected.value = id;
  editing.value = undefined;
}

function deleted() {
  editing.value = undefined;
  selected.value = scenarios.summaries[0]?.id;
  isOpen.value = false;
}

async function runAllChecks() {
  running.value = true;
  await attempt(async () => {
    runAll.value = await api.scenarios.runAll();
    scenarios.summaries = runAll.value.summaries;
  });
  running.value = false;
}

async function scrollToChosen() {
  await nextTick();
  box.value?.querySelector(".list [aria-current]")?.scrollIntoView({ block: "nearest" });
}
defineExpose({ show, scrollToChosen });
</script>

<template>
  <div ref="box" class="scenarios" :class="{ reading: isOpen }">
    <div class="filters" role="group" :aria-label="say('Filtry scenariuszy', 'Scenario filters')">
      <input v-model="query" type="search" :aria-label="say('Szukaj scenariusza', 'Search scenarios')" :placeholder="say('Tytuł lub numer', 'Title or number')" />
      <select v-model="category" :aria-label="say('Kategoria', 'Category')">
        <option value="">{{ say("Każda kategoria", "Any category") }}</option>
        <option v-for="name in categories" :key="name" :value="name">{{ categoryName(name) }}</option>
      </select>
      <select v-model="status" :aria-label="say('Stan', 'Status')">
        <option value="">{{ say("Każdy stan", "Any status") }}</option>
        <option v-for="value in STATUSES" :key="value" :value="value">{{ STATUS_LABELS[value] }} ({{ countOf(value) }})</option>
      </select>
      <label class="c"><input v-model="onlyFailing" type="checkbox" />{{ say("Tylko niezaliczone", "Failed only") }}</label>
      <button type="button" class="push" :disabled="running" @click="runAllChecks">{{ running ? say("Sprawdzam…", "Checking…") : say("Sprawdź wszystkie", "Check all") }}</button>
      <button type="button" class="add" @click="add"><Icon name="plus" />{{ say("Nowy", "New") }}</button>
    </div>
    <Desk v-model:open="isOpen" narrow :label="say('Scenariusze', 'Scenarios')" :current="editing === 'new' ? undefined : selected">
      <template #list>
        <p v-if="runAll" class="ran" role="status">
          {{ say(`Narzędzia sprawdzone. Zaliczone: ${runAll.passed}, niezaliczone: ${runAll.failed}, bez sprawdzeń: ${runAll.noChecks}.`, `Tools checked. Passed: ${runAll.passed}, failed: ${runAll.failed}, nothing to check: ${runAll.noChecks}.`) }}
        </p>
        <p v-if="!scenarios.config" class="waits">{{ say("Wczytuję scenariusze…", "Loading scenarios…") }}</p>
        <p v-else-if="!visible.length" class="none">{{ say("Żaden scenariusz nie pasuje do filtrów.", "No scenario matches the filters.") }}</p>
        <h3 v-else>{{ say(`Scenariusze: ${visible.length}`, `Scenarios: ${visible.length}`) }}</h3>
        <ul>
          <li v-for="item in visible" :key="item.id">
            <button type="button" :aria-current="(editing !== 'new' && item.id === selected) || undefined" @click="show(item.id)">
              <b>{{ item.title }}</b>
              <small class="wide">{{ item.id }}, {{ categoryName(item.category) }}<template v-if="!resultsOf(item.latest).length">{{ say(", jeszcze niesprawdzony", ", not checked yet") }}</template></small>
              <span v-if="resultsOf(item.latest).length || item.status !== 'proposed' || item.seedChanged" class="tags">
                <span v-if="item.status !== 'proposed'" class="tag" :class="STATUS_TONES[item.status]">{{ STATUS_LABELS[item.status] }}</span>
                <span v-for="result in resultsOf(item.latest)" :key="result.id" class="tag" :class="result.tone">{{ result.text }}</span>
                <span v-if="item.seedChanged" class="tag warn">{{ say("jest nowszy oryginał", "a newer original exists") }}</span>
              </span>
            </button>
          </li>
        </ul>
      </template>
      <ScenarioEditor v-if="editing" ref="shown" :id="editing === 'new' ? undefined : selected" :key="editing === 'new' ? 'new' : selected" @saved="saved" @cancel="cancel" @deleted="deleted" />
      <ScenarioDetail v-else-if="selected" :id="selected" ref="shown" :key="selected" @edit="edit" />
    </Desk>
  </div>
</template>

<style scoped>
.scenarios { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.filters { flex: none; display: flex; align-items: center; gap: 8px; padding: 9px 14px; border-bottom: 1px solid var(--line); }
.filters > input { flex: 0 1 300px; }
.filters > select { flex: 0 1 200px; }
.filters > :is(.c, button) { flex: none; }
.c { font-size: var(--t2); }
.add { display: inline-flex; align-items: center; gap: 6px; }
.ran { margin-bottom: 8px; padding: 8px 12px; border-radius: var(--r2); background: var(--pick); font-size: var(--t2); }
.none { padding: 4px 8px; color: var(--soft); font-size: var(--t2); }
.wide { grid-column: 1 / -1; }
@media (max-width: 899px) {
  .reading .filters { display: none; }
  .filters { flex-wrap: wrap; }
  .filters > input { order: -2; flex: 1 1 60%; }
  .filters > .add { order: -1; }
  .filters > select { flex: 1 1 130px; }
}
</style>
