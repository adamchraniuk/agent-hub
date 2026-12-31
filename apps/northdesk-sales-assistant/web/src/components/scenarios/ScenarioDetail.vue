<script setup lang="ts">
import { say } from "language";
import { computed, ref } from "vue";
import {
  describeConversationExpectation,
  describesSame,
  describeToolExpectation,
  linesText,
} from "../../../../api/src/scenarios/describe.ts";
import type {
  ExpectationResult,
  ScenarioDetail,
  ScenarioRun,
  ScenarioStatus,
} from "../../../../api/src/scenarios/types.ts";
import type { ConversationTurn } from "../../../../shared/types.ts";
import { customerLanguage } from "../../../../api/src/scenarios/text.ts";
import { api } from "../../api.ts";
import { dateTime } from "../../localFormat.ts";
import { useUnsaved } from "../../unsaved.ts";
import Menu from "../shared/Menu.vue";
import Talk from "../shared/Talk.vue";
import ComparisonBadge from "./ComparisonBadge.vue";
import { attempt, categoryName, MODE_LABELS, names, playedByName, refreshList, RUN_LABELS, RUN_TONES, savedNames, scenarios, STATUS_LABELS, STATUS_TONES } from "./state.ts";

const props = defineProps<{ id: string }>();
const emit = defineEmits<{ edit: [] }>();

const detail = ref<ScenarioDetail>();
const selectedRunId = ref<string>();
const busy = ref<"tools" | "model" | "import" | "review">();
const note = ref("");
const importOpen = ref(false);
const importPlayedBy = ref("");
const importJson = ref("");

const noteTyped = computed(() => detail.value !== undefined && note.value.trim() !== detail.value.scenario.note);
defineExpose(useUnsaved(() => noteTyped.value || importJson.value.trim() !== ""));

async function load() {
  await attempt(async () => {
    const loaded = await api.scenarios.get(props.id);
    if (!noteTyped.value) note.value = loaded.scenario.note;
    detail.value = loaded;
    selectedRunId.value = detail.value.runs[0]?.id;
  });
}
void load();

const scenario = computed(() => detail.value?.scenario);
const lookup = computed(() => names());
const polishNames = computed(() => savedNames());
const latestTools = computed(() => detail.value?.runs.find((run) => run.mode === "tools"));
const latestConversation = computed(() => detail.value?.runs.find((run) => run.mode !== "tools"));
const selectedRun = computed(
  () => detail.value?.runs.find((run) => run.id === selectedRunId.value) ?? detail.value?.runs[0],
);

function resultFor(run: ScenarioRun | undefined, expectationId: string): ExpectationResult | undefined {
  return run?.results.find((result) => result.expectationId === expectationId);
}

async function run(mode: "tools" | "model") {
  if (mode === "model") {
    const model = scenarios.config?.model;
    const ok = window.confirm(
      say(`Scenariusz zostanie odtworzony na ustawionym modelu (${model}). Wywoła to dostawcę i może zużyć limit. Kontynuować?`, `This plays the scenario on the configured model (${model}). It calls the provider and may use quota. Continue?`),
    );
    if (!ok) return;
  }
  busy.value = mode;
  await attempt(async () => {
    const made = await api.scenarios.run(props.id, mode);
    await load();
    selectedRunId.value = made.id;
    await refreshList();
  });
  busy.value = undefined;
}

async function review(status: ScenarioStatus) {
  if (status === "disputed" && !note.value.trim()) {
    scenarios.error = say("Zanim zakwestionujesz scenariusz, napisz w notatce, co jest w nim błędne.", "Say in the note what is wrong with this scenario before disputing it.");
    return;
  }
  busy.value = "review";
  await attempt(async () => {
    await api.scenarios.update(props.id, { status, note: note.value.trim() });
    await load();
    await refreshList();
  });
  busy.value = undefined;
}

async function saveNote() {
  busy.value = "review";
  await attempt(async () => {
    await api.scenarios.update(props.id, { note: note.value.trim() });
    await load();
  });
  busy.value = undefined;
}

async function importTranscript() {
  let parsed: unknown;
  try {
    parsed = JSON.parse(importJson.value);
  } catch {
    scenarios.error = say("Zapis rozmowy nie jest poprawnym JSON-em.", "The transcript is not valid JSON.");
    return;
  }
  const body = Array.isArray(parsed)
    ? { turns: parsed as ConversationTurn[] }
    : (parsed as { turns?: ConversationTurn[]; playedBy?: string; scenarioId?: string });
  const playedBy = importPlayedBy.value.trim() || ("playedBy" in body ? body.playedBy : undefined);
  if (!playedBy) {
    scenarios.error = say("Przed importem podaj, kto grał asystenta (imię osoby, agent).", "Say who played the assistant (a person's name, an agent) before importing.");
    return;
  }
  busy.value = "import";
  const done = await attempt(async () => {
    const made = await api.scenarios.importTranscript(props.id, { ...body, turns: body.turns ?? [], playedBy });
    await load();
    selectedRunId.value = made.id;
    await refreshList();
  });
  if (done) {
    importOpen.value = false;
    importJson.value = "";
  }
  busy.value = undefined;
}

const seedChanged = computed(() => scenarios.summaries.find(({ id }) => id === props.id)?.seedChanged);
const count = (run: ScenarioRun) => (run.results.length ? ` ${run.results.filter(({ pass }) => pass).length}/${run.results.length}` : "");

/** Both lists of expectations read the same: what is expected and what the last run gave. */
const groups = computed(() => {
  const { tools = [], conversation = [] } = scenario.value?.expectations ?? {};
  const [checked, talked] = [latestTools.value, latestConversation.value];
  const row = (id: string, suggested: boolean | undefined, sentence: string, run: ScenarioRun | undefined, same: (expected: ExpectationResult["expected"]) => boolean) => {
    const result = resultFor(run, id);
    return { id, suggested, sentence, result, isOld: result !== undefined && !same(result.expected) };
  };
  return [
    {
      id: "tools",
      name: say("Co mają znaleźć narzędzia", "What the tools must find"),
      when: checked ? say(`Sprawdzone ${dateTime(checked.ranAt)}`, `Checked ${dateTime(checked.ranAt)}`) : say("Jeszcze niesprawdzone", "Not checked yet"),
      rows: tools.map((one) => row(one.id, one.suggested, describeToolExpectation(one, lookup.value), checked, (expected) => describesSame(expected, (words) => describeToolExpectation(one, polishNames.value, words)))),
    },
    {
      id: "conversation",
      name: say("Co ma pokazać rozmowa", "What the conversation must show"),
      when: talked ? `${MODE_LABELS[talked.mode]}, ${dateTime(talked.ranAt)}` : say("Sprawdzi to rozmowa z modelem albo wczytana rozmowa", "A talk with the model or an imported talk checks it"),
      rows: conversation.map((one) => row(one.id, one.suggested, describeConversationExpectation(one), talked, (expected) => describesSame(expected, (words) => describeConversationExpectation(one, words)))),
    },
  ].filter(({ rows }) => rows.length);
});
</script>

<template>
  <p v-if="!scenario" class="waits loading" role="status">{{ say("Wczytuję scenariusz…", "Loading the scenario…") }}</p>
  <article v-else class="scenario">
    <header>
      <h2 tabindex="-1">{{ scenario.title }}</h2>
      <p class="quiet">
        {{ scenario.id }}, {{ categoryName(scenario.category) }}, {{ scenario.origin === "added" ? say("dodany tutaj", "added here") : say("z repozytorium", "from the repository") }}, {{ say(`dzień w magazynie: ${scenario.today}`, `day in the warehouse: ${scenario.today}`) }}
        <span class="tag" :class="STATUS_TONES[scenario.status]">{{ STATUS_LABELS[scenario.status] }}</span>
      </p>
      <div class="row">
        <button type="button" class="main" :disabled="!!busy" @click="run('tools')">{{ busy === "tools" ? say("Sprawdzam…", "Checking…") : say("Sprawdź narzędzia", "Check the tools") }}</button>
        <button type="button" @click="emit('edit')">{{ say("Edytuj", "Edit") }}</button>
        <Menu class="lft">
          <template #label>{{ busy === "model" ? say("Rozmawiam z modelem…", "Talking with the model…") : say("Sprawdź rozmowę", "Check the conversation") }}</template>
          <button type="button" :disabled="!!busy || !scenarios.config?.model" @click="run('model')">{{ say("Rozmowa z modelem", "Talk with the model") }}<small>{{ scenarios.config?.model ? say(`${scenarios.config.model}, może kosztować`, `${scenarios.config.model}, may cost money`) : say("Nie ustawiono modelu (CHAT_MODEL)", "No model is set (CHAT_MODEL)") }}</small></button>
          <button type="button" @click="importOpen = true">{{ say("Wczytaj zapis rozmowy", "Import a talk") }}<small>{{ say("prowadzonej przez osobę lub innego agenta", "held by a person or another agent") }}</small></button>
        </Menu>
      </div>
      <p v-if="seedChanged" class="issue">{{ say("Oryginał w repozytorium zmienił się po Twojej edycji. Twoja kopia zostaje; porównaj ją z data/agent-scenarios.json.", "The original in the repository changed after your edit. Your copy stays; compare it with data/agent-scenarios.json.") }}</p>
      <form v-if="importOpen" class="import" @submit.prevent="importTranscript">
        <h3>{{ say("Zapis rozmowy", "The talk") }}</h3>
        <label class="f">{{ say("Kto grał asystenta", "Who played the assistant") }}<input v-model="importPlayedBy" :placeholder="say('np. Ania ze sprzedaży', 'e.g. Ania from sales')" /></label>
        <label class="f">
          {{ say("Lista wypowiedzi w formacie JSON", "The list of turns as JSON") }}
          <textarea v-model="importJson" rows="6" spellcheck="false" placeholder='[{ "speaker": "customer", "text": "…" }, { "tool": "checkAvailability", "input": {…}, "output": {…} }, { "speaker": "assistant", "text": "…" }]' />
        </label>
        <div class="row">
          <button type="submit" class="main" :disabled="busy === 'import' || !importJson.trim()">{{ busy === "import" ? say("Sprawdzam…", "Checking…") : say("Wczytaj i sprawdź", "Import and check") }}</button>
          <button type="button" @click="importOpen = false; importJson = ''">{{ say("Anuluj", "Cancel") }}</button>
        </div>
      </form>
    </header>

    <div class="expected">
      <section v-if="scenario.setup?.requests.length">
        <h3>{{ say("Przed rozmową", "Before the conversation") }}</h3>
        <p v-for="(request, index) in scenario.setup.requests" :key="index">
          {{ say("Czeka już prośba o zamówienie:", "An order request is already open:") }} {{ lookup.customer(request.customerId) ?? request.customerId }}, {{ linesText(request.lines, lookup) }}<template v-if="request.sentOn">, {{ say("wysłana", "sent") }} {{ request.sentOn }}</template>
        </p>
      </section>
      <section>
        <h3>{{ say("Co pisze klient", "What the customer writes") }}</h3>
        <ol class="customer">
          <li v-for="(turn, index) in scenario.turns" :key="index">
            <p :lang="customerLanguage(turn.text)">{{ turn.text }}</p>
            <small v-if="turn.approval">{{ turn.approval === "approve" ? say("Potem potwierdza zamówienie.", "Then confirms the order.") : say("Potem odrzuca zamówienie.", "Then declines the order.") }}</small>
          </li>
        </ol>
        <p v-if="scenario.hint" class="quiet">{{ say(`Przyjmujemy, że zapytany o „${scenario.hint.device}” model podaje: ${scenario.hint.codes.join(", ") || "brak kodu"}.`, `We take it that asked about “${scenario.hint.device}” the model answers: ${scenario.hint.codes.join(", ") || "no code"}.`) }}</p>
      </section>
      <section v-for="group in groups" :key="group.id">
        <h3>{{ group.name }}</h3>
        <small>{{ group.when }}</small>
        <ul>
          <li v-for="one in group.rows" :key="one.id">
            <p>
              {{ one.sentence }}
              <span v-if="one.result" class="tag" :class="one.result.pass ? 'ok' : 'bad'">{{ one.result.pass ? RUN_LABELS.pass : RUN_LABELS.fail }}</span>
              <span v-if="one.suggested" class="tag warn">{{ say("do potwierdzenia", "to confirm") }}</span>
            </p>
            <small v-if="one.result && (!one.result.pass || one.isOld)">
              {{ say("Wynik:", "Result:") }} {{ one.result.actual }}
              <b v-if="one.isOld">{{ say("Sprawdzone przed ostatnią edycją.", "Checked before the last edit.") }}</b>
            </small>
          </li>
        </ul>
      </section>
      <section class="review">
        <h3>{{ say("Czy scenariusz jest dobry?", "Is the scenario right?") }}</h3>
        <label class="f">{{ say("Notatka (potrzebna, gdy coś jest błędne)", "Note (needed when something is wrong)") }}<textarea v-model="note" rows="2" /></label>
        <div class="row">
          <button v-if="scenario.status !== 'reviewed'" type="button" :disabled="busy === 'review'" @click="review('reviewed')">{{ say("Zatwierdź", "Approve") }}</button>
          <button v-if="scenario.status !== 'disputed'" type="button" :disabled="busy === 'review'" @click="review('disputed')">{{ say("Zakwestionuj", "Dispute") }}</button>
          <button v-if="scenario.status !== 'proposed'" type="button" :disabled="busy === 'review'" @click="review('proposed')">{{ say("Do ponownego przejrzenia", "Review again") }}</button>
          <button v-if="noteTyped" type="button" :disabled="busy === 'review'" @click="saveNote">{{ say("Zapisz samą notatkę", "Save only the note") }}</button>
        </div>
      </section>
    </div>

    <section class="runs">
      <h3>{{ say("Przebiegi", "Runs") }}</h3>
      <p v-if="!detail?.runs.length" class="quiet">{{ say("Nie ma jeszcze żadnego. „Sprawdź narzędzia” pokaże, co narzędzia znajdują dla każdej wiadomości.", "None yet. “Check the tools” shows what the tools find for each message.") }}</p>
      <template v-else-if="selectedRun">
        <select v-if="detail.runs.length > 1" v-model="selectedRunId" :aria-label="say('Który przebieg', 'Which run')">
          <option v-for="item in detail.runs" :key="item.id" :value="item.id">{{ dateTime(item.ranAt) }}, {{ MODE_LABELS[item.mode] }}: {{ RUN_LABELS[item.status] }}{{ count(item) }}</option>
        </select>
        <p>
          <span class="tag" :class="RUN_TONES[selectedRun.status]">{{ RUN_LABELS[selectedRun.status] }}{{ count(selectedRun) }}</span>
          <small>{{ MODE_LABELS[selectedRun.mode] }}, {{ dateTime(selectedRun.ranAt) }}<template v-if="selectedRun.mode !== 'tools'">, {{ playedByName(selectedRun.playedBy) }}</template></small>
        </p>
        <p v-if="selectedRun.error" class="issue bad">{{ selectedRun.error }}</p>
        <p v-for="(item, index) in selectedRun.notes" :key="index" class="issue">{{ item }}</p>
        <Talk :key="selectedRun.id" :turns="selectedRun.transcript" open />
        <details v-if="selectedRun.meta" class="more">
          <summary>{{ say("Wersje w tym przebiegu", "Versions in this run") }}</summary>
          <small>{{ selectedRun.id }}<template v-if="selectedRun.batchId">, {{ say("seria", "batch") }} {{ selectedRun.batchId }}</template>, {{ selectedRun.meta.model }}, prompt {{ selectedRun.meta.promptHash }}, {{ say("narzędzia", "tools") }} {{ selectedRun.meta.toolsHash }}, {{ say("kod", "code") }} {{ selectedRun.meta.git.commit ?? say("brak gita", "no git") }}{{ selectedRun.meta.git.dirty ? say(" i lokalne zmiany", " and local changes") : "" }}</small>
        </details>
      </template>
      <details v-if="detail?.history?.length" class="more">
        <summary>{{ say(`W seriach rozmów z modelem: ${detail.history.length}`, `In batches of talks with the model: ${detail.history.length}`) }}</summary>
        <ul>
          <li v-for="entry in detail.history" :key="entry.batchId">
            <p>
              {{ dateTime(entry.createdAt) }}, {{ entry.model }}: <b>{{ say(`zaliczone ${entry.passed} z ${entry.runs}`, `passed ${entry.passed} of ${entry.runs}`) }}</b>
              <span v-if="entry.isBaseline" class="tag ok">{{ say("bazowa", "baseline") }}</span>
              <ComparisonBadge v-else-if="entry.class" :kind="entry.class" />
            </p>
            <small>{{ entry.batchId }}, prompt {{ entry.promptHash }}<template v-if="entry.notRun">, {{ say(`nie uruchomiono: ${entry.notRun}`, `${entry.notRun} not run`) }}</template></small>
          </li>
        </ul>
      </details>
    </section>
  </article>
</template>

<style scoped>
.loading { padding: 24px; }
.scenario { overflow-wrap: anywhere; }
header { display: grid; gap: 12px; padding: 20px clamp(16px, 2.6vw, 28px) 16px; border-bottom: 1px solid var(--line); }
h2 { font-size: var(--t5); }
h3 { font-size: var(--t3); }
header .tag { margin-left: 6px; }
header :deep(details.menu > summary) { min-height: var(--ctl); font-size: var(--t3); }
header :deep(details.menu small) { display: block; }
.import { display: grid; gap: 10px; padding-top: 12px; border-top: 1px solid var(--line); }
.import textarea { font-family: ui-monospace, Menlo, monospace; font-size: var(--t2); }
.expected, .runs { display: grid; grid-template-columns: minmax(0, 1fr); gap: 22px; align-content: start; padding: 18px clamp(16px, 2.6vw, 28px) 28px; }
.runs { gap: 12px; border-top: 1px solid var(--line); }
.expected section { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; }
.expected section > small { margin-top: -4px; }
.customer { display: grid; gap: 8px; justify-items: start; }
.customer li { padding: 7px 13px 9px; border-radius: var(--r2); background: var(--pick); }
.customer p { white-space: pre-wrap; }
ul li { padding: 9px 0; border-top: 1px solid var(--line); }
ul li small { display: block; margin-top: 3px; }
.runs p small { margin-left: 6px; }
@container details (min-width: 820px) {
  .scenario { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  header { grid-column: 1 / -1; }
  .runs { border-top: 0; border-left: 1px solid var(--line); }
}
</style>
