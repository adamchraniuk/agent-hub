<script setup lang="ts">
import { say } from "language";
import { computed, ref, watch } from "vue";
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
import ComparisonBadge from "./ComparisonBadge.vue";
import ScenarioTranscript from "./ScenarioTranscript.vue";
import { attempt, MODE_LABELS, names, playedByName, refreshList, RUN_LABELS, savedNames, scenarios, when } from "./state.ts";
import StatusChip from "./StatusChip.vue";

const props = defineProps<{ id: string }>();
const emit = defineEmits<{ back: []; edit: [id: string] }>();

const detail = ref<ScenarioDetail>();
const selectedRunId = ref<string>();
const busy = ref<"tools" | "model" | "import" | "review">();
const note = ref("");
const importOpen = ref(false);
const importPlayedBy = ref("");
const importJson = ref("");

async function load() {
  await attempt(async () => {
    detail.value = await api.scenarios.get(props.id);
    note.value = detail.value.scenario.note;
    selectedRunId.value = detail.value.runs[0]?.id;
  });
}
watch(() => props.id, load, { immediate: true });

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

function runLabel(run: ScenarioRun): string {
  const passed = run.results.filter((result) => result.pass).length;
  return run.results.length ? `${RUN_LABELS[run.status]} ${passed}/${run.results.length}` : RUN_LABELS[run.status];
}
</script>

<template>
  <div class="detail">
    <nav class="crumbs">
      <button type="button" class="link" @click="emit('back')">{{ say("← Wszystkie scenariusze", "← All scenarios") }}</button>
    </nav>
    <p v-if="!scenario" class="empty">{{ say("Wczytywanie…", "Loading…") }}</p>
    <template v-else>
      <header class="panel detail-header">
        <div class="title-line">
          <span class="sku">{{ scenario.id }}</span>
          <StatusChip :status="scenario.status" />
          <span class="facts">{{ scenario.category }} · {{ scenario.origin === "added" ? say("dodany", "added") : say("z repozytorium", "seed") }} · {{ say("dzień narzędzi", "tools' day") }} {{ scenario.today }}</span>
        </div>
        <p v-if="scenarios.summaries.find((item) => item.id === scenario?.id)?.seedChanged" class="hint notice">
          {{ say("Wersja tego scenariusza w repozytorium różni się od tej kopii. Kopię edytowano tutaj, więc zostaje bez zmian; porównaj ją z data/agent-scenarios.json i przenieś, co chcesz.", "The repo's version of this scenario differs from this copy. Because it was edited here, the copy is kept as it is; compare it with data/agent-scenarios.json and take over what you want.") }}
        </p>
        <h2 class="title">{{ scenario.title }}</h2>
        <p v-if="scenario.hint" class="hint notice">
          {{
            say(
              `Symulowana podpowiedź modelu: przyjmujemy, że dla „${scenario.hint.device}” model językowy odpowiada: ${scenario.hint.codes.join(", ") || "brak kodu"}. Sprawdzenia i przebiegi używają tej odpowiedzi zamiast pytać model.`,
              `Simulated model hint: for “${scenario.hint.device}” the language model is taken to answer ${scenario.hint.codes.join(", ") || "no code"}. Tool checks and model runs use this answer instead of asking a model.`,
            )
          }}
        </p>
        <div class="actions">
          <button type="button" class="primary" :disabled="!!busy" @click="run('tools')">
            {{ busy === "tools" ? say("Sprawdzanie…", "Checking…") : say("Sprawdź narzędzia", "Run tool checks") }}
          </button>
          <button
            type="button"
            :disabled="!!busy || !scenarios.config?.model"
            :title="scenarios.config?.model ? say(`Używa ${scenarios.config.model}; może zużyć limit`, `Uses ${scenarios.config.model}; may cost quota`) : say('Nie ustawiono modelu czatu', 'No chat model is configured')"
            @click="run('model')"
          >
            {{ busy === "model" ? say("Odtwarzanie na modelu…", "Playing on the model…") : say("Uruchom na modelu", "Run with model") }}
          </button>
          <button type="button" :aria-expanded="importOpen" @click="importOpen = !importOpen">{{ say("Importuj zapis rozmowy", "Import transcript") }}</button>
          <button type="button" @click="emit('edit', scenario.id)">{{ say("Edytuj", "Edit") }}</button>
        </div>
        <p class="hint">
          <template v-if="scenarios.config?.model">
            {{ say(`„Uruchom na modelu” odtwarza wiadomości klienta na ustawionym modelu (${scenarios.config.model}); wywołuje dostawcę i może zużyć limit.`, `“Run with model” plays the customer's messages on the configured model (${scenarios.config.model}); it calls the provider and may cost quota.`) }}
          </template>
          <template v-else>
            {{ say("„Uruchom na modelu” wymaga CHAT_MODEL w .env. Bez tego zaimportuj zapis rozmowy prowadzonej przez osobę lub innego agenta.", "“Run with model” needs CHAT_MODEL in .env. Without it, import a transcript played by a person or another agent to check the conversation.") }}
          </template>
        </p>
        <form v-if="importOpen" class="import" @submit.prevent="importTranscript">
          <label>
            {{ say("Kto grał asystenta", "Who played the assistant") }}
            <input v-model="importPlayedBy" :placeholder="say('np. scenka: Ania (sprzedaż) albo agent: …', 'e.g. role-play: Ania (sales), or agent: …')" />
          </label>
          <label>
            {{ say("Zapis rozmowy jako JSON: lista wypowiedzi albo", "Transcript as JSON: a list of turns, or") }} { "playedBy", "turns" }
            <textarea
              v-model="importJson"
              rows="6"
              spellcheck="false"
              placeholder='[{ "speaker": "customer", "text": "…" }, { "tool": "checkAvailability", "input": {…}, "output": {…} }, { "speaker": "assistant", "text": "…" }]'
            />
          </label>
          <div class="actions">
            <button type="submit" class="primary" :disabled="busy === 'import' || !importJson.trim()">
              {{ busy === "import" ? say("Sprawdzanie…", "Checking…") : say("Importuj i sprawdź", "Import and check") }}
            </button>
            <button type="button" @click="importOpen = false">{{ say("Anuluj", "Cancel") }}</button>
          </div>
        </form>
      </header>

      <div class="detail-grid">
        <div class="column">
          <section v-if="scenario.setup?.requests.length" class="panel" aria-labelledby="setup-title">
            <h2 id="setup-title">{{ say("Przed rozmową", "Before the conversation") }}</h2>
            <ul class="setup">
              <li v-for="(request, index) in scenario.setup.requests" :key="index">
                {{ say(`Otwarta prośba o zamówienie ${index + 1} z wcześniejszego czatu dla`, `Open order request ${index + 1} from an earlier chat for`) }} {{ lookup.customer(request.customerId) ?? request.customerId }}:
                {{ linesText(request.lines, lookup) }}<template v-if="request.sentOn"> ({{ say("wysłana", "sent") }} {{ request.sentOn }})</template>
              </li>
            </ul>
          </section>

          <section class="panel" aria-labelledby="messages-title">
            <h2 id="messages-title">{{ say("Wiadomości klienta", "Customer messages") }}</h2>
            <ol class="messages">
              <li v-for="(turn, index) in scenario.turns" :key="index">
                <p class="text" :lang="customerLanguage(turn.text)">{{ turn.text }}</p>
                <p v-if="turn.approval" class="hint">
                  {{ say("Jeśli asystent chce wysłać prośbę o zamówienie:", "If the assistant asks to send an order request:") }}
                  {{ turn.approval === "approve" ? say("klient potwierdza", "the customer confirms") : say("klient odrzuca", "the customer declines") }}
                </p>
              </li>
            </ol>
          </section>

          <section class="panel" aria-labelledby="tool-expectations-title">
            <h2 id="tool-expectations-title">{{ say("Co mają znaleźć narzędzia", "What the tools must find") }}</h2>
            <p class="hint">
              <template v-if="latestTools">{{ say(`Ostatnie sprawdzenie narzędzi: ${when(latestTools.ranAt)}.`, `Last tool check ${when(latestTools.ranAt)}.`) }}</template>
              <template v-else>{{ say("Jeszcze nie sprawdzono: kliknij „Sprawdź narzędzia”.", "Not checked yet: press “Run tool checks”.") }}</template>
            </p>
            <p v-if="!scenario.expectations.tools.length" class="empty">{{ say("Brak oczekiwań wobec narzędzi.", "No tool-level expectations.") }}</p>
            <ul class="expectations">
              <li
                v-for="expectation in scenario.expectations.tools"
                :key="expectation.id"
                :class="resultFor(latestTools, expectation.id)?.pass === false ? 'fail' : resultFor(latestTools, expectation.id) ? 'pass' : ''"
              >
                <div class="exp-head">
                  <span class="sentence">{{ describeToolExpectation(expectation, lookup) }}</span>
                  <span v-if="expectation.suggested" class="flag warn">{{ say("proponowane", "proposed") }}</span>
                  <span v-if="resultFor(latestTools, expectation.id)" class="verdict">
                    {{ resultFor(latestTools, expectation.id)?.pass ? RUN_LABELS.pass : RUN_LABELS.fail }}
                  </span>
                </div>
                <p v-if="resultFor(latestTools, expectation.id)" class="actual">
                  <span class="label">{{ say("Narzędzia znalazły", "Tools found") }}</span>
                  {{ resultFor(latestTools, expectation.id)?.actual }}
                  <em v-if="!describesSame(resultFor(latestTools, expectation.id)!.expected, (say) => describeToolExpectation(expectation, polishNames, say))" class="stale">
                    {{ say("(sprawdzone przed ostatnią edycją; sprawdź narzędzia ponownie)", "(checked before the last edit; run the tool checks again)") }}
                  </em>
                </p>
              </li>
            </ul>
          </section>

          <section class="panel" aria-labelledby="conversation-expectations-title">
            <h2 id="conversation-expectations-title">{{ say("Co ma pokazać rozmowa", "What the conversation must show") }}</h2>
            <p class="hint">
              <template v-if="latestConversation">
                {{ say("Z ostatniego przebiegu:", "From the last run:") }} {{ MODE_LABELS[latestConversation.mode].toLowerCase() }}
                ({{ latestConversation.playedBy }}, {{ when(latestConversation.ranAt) }}).
              </template>
              <template v-else>{{ say("Sprawdzane po przebiegu na modelu lub imporcie zapisu; jeszcze żadnego nie ma.", "Checked on a model run or an imported transcript; none yet.") }}</template>
            </p>
            <p v-if="!scenario.expectations.conversation.length" class="empty">{{ say("Brak oczekiwań wobec rozmowy.", "No conversation-level expectations.") }}</p>
            <ul class="expectations">
              <li
                v-for="expectation in scenario.expectations.conversation"
                :key="expectation.id"
                :class="resultFor(latestConversation, expectation.id)?.pass === false ? 'fail' : resultFor(latestConversation, expectation.id) ? 'pass' : ''"
              >
                <div class="exp-head">
                  <span class="sentence">{{ describeConversationExpectation(expectation) }}</span>
                  <span v-if="expectation.suggested" class="flag warn">{{ say("proponowane", "proposed") }}</span>
                  <span v-if="resultFor(latestConversation, expectation.id)" class="verdict">
                    {{ resultFor(latestConversation, expectation.id)?.pass ? RUN_LABELS.pass : RUN_LABELS.fail }}
                  </span>
                </div>
                <p v-if="resultFor(latestConversation, expectation.id)" class="actual">
                  <span class="label">{{ say("Wynik", "Actual") }}</span>
                  {{ resultFor(latestConversation, expectation.id)?.actual }}
                  <em v-if="!describesSame(resultFor(latestConversation, expectation.id)!.expected, (say) => describeConversationExpectation(expectation, say))" class="stale">
                    {{ say("(sprawdzone przed ostatnią edycją)", "(checked before the last edit)") }}
                  </em>
                </p>
              </li>
            </ul>
          </section>

          <section class="panel review" aria-labelledby="review-title">
            <h2 id="review-title">{{ say("Przegląd", "Review") }}</h2>
            <p class="hint">
              <template v-if="scenario.status === 'proposed'">
                {{ say("Proponowany: oczekiwania pochodzą z wyników narzędzi lub od autora i nikt ich nie potwierdził. Porównaj je z wiadomościami klienta.", "Proposed: the expectations come from what the tools found or from the author and nobody has confirmed them. Read them against the customer's messages.") }}
              </template>
              <template v-else-if="scenario.status === 'reviewed'">{{ say("Zatwierdzony: osoba potwierdziła te oczekiwania.", "Reviewed: a person confirmed these expectations.") }}</template>
              <template v-else>{{ say("Zakwestionowany: ktoś uważa, że oczekiwanie jest błędne; zobacz notatkę.", "Disputed: a person thinks an expectation is wrong; see the note.") }}</template>
            </p>
            <label>
              {{ say("Notatka", "Note") }}
              <textarea v-model="note" rows="3" :placeholder="say('Co jest dobrze lub źle, np. „powinien zapytać: A4 czy A3, a nie wybierać”', 'What is right or wrong here, e.g. “should ask A4 or A3, not pick one”')" />
            </label>
            <div class="actions">
              <button
                type="button"
                class="primary"
                :disabled="busy === 'review' || scenario.status === 'reviewed'"
                @click="review('reviewed')"
              >
                {{ say("Zatwierdź", "Mark reviewed") }}
              </button>
              <button type="button" :disabled="busy === 'review'" @click="review('disputed')">{{ say("Zakwestionuj z tą notatką", "Dispute with this note") }}</button>
              <button v-if="scenario.status !== 'proposed'" type="button" :disabled="busy === 'review'" @click="review('proposed')">
                {{ say("Wróć do proponowanych", "Back to proposed") }}
              </button>
              <button type="button" :disabled="busy === 'review' || note.trim() === scenario.note" @click="saveNote">
                {{ say("Zapisz notatkę", "Save note") }}
              </button>
            </div>
          </section>
        </div>

        <div class="column">
        <section v-if="detail?.history?.length" class="panel history" aria-labelledby="history-title">
          <h2 id="history-title">{{ say("W kolejnych przebiegach na modelu", "Across model runs") }}</h2>
          <ul class="history-list">
            <li v-for="entry in detail.history" :key="entry.batchId">
              <span class="sku">{{ entry.batchId }}</span>
              <span class="muted">{{ when(entry.createdAt) }} · {{ entry.model }} · prompt {{ entry.promptHash }}</span>
              <strong>{{ entry.passed }}/{{ entry.runs }}</strong>
              <span v-if="entry.notRun" class="muted">{{ say(`nie uruchomiono: ${entry.notRun}`, `${entry.notRun} not run`) }}</span>
              <span v-if="entry.isBaseline" class="baseline-mark">{{ say("bazowy", "baseline") }}</span>
              <ComparisonBadge v-else-if="entry.class" :kind="entry.class" />
            </li>
          </ul>
        </section>
        <section class="panel runs" aria-labelledby="runs-title">
          <h2 id="runs-title">{{ say("Przebiegi", "Runs") }}</h2>
          <p v-if="!detail?.runs.length" class="empty">
            {{ say("Nie ma jeszcze przebiegu. „Sprawdź narzędzia” pokaże, co narzędzia znajdują dla każdej wiadomości, tak jak widzi to klient.", "No run yet. “Run tool checks” shows what the tools find for each message, as the customer would see it.") }}
          </p>
          <div v-else class="run-picker" role="group" :aria-label="say('Wybierz przebieg', 'Choose a run')">
            <button
              v-for="item in detail.runs"
              :key="item.id"
              type="button"
              :class="[{ on: item.id === selectedRun?.id }, item.status.replace(' ', '-')]"
              :aria-pressed="item.id === selectedRun?.id"
              @click="selectedRunId = item.id"
            >
              <span class="run-mode">{{ MODE_LABELS[item.mode] }}</span>
              <span class="run-status">{{ runLabel(item) }}</span>
              <span class="run-when">{{ when(item.ranAt) }}</span>
            </button>
          </div>
          <template v-if="selectedRun">
            <p class="hint">
              {{ say(`${selectedRun.id} · asystent: ${playedByName(selectedRun.playedBy)} · ${when(selectedRun.ranAt)}`, `${selectedRun.id} · played by ${selectedRun.playedBy} · ${when(selectedRun.ranAt)}`) }}
            </p>
            <p v-if="selectedRun.meta" class="hint run-meta">
              <template v-if="selectedRun.batchId">{{ say("Seria", "Batch") }} {{ selectedRun.batchId }} · </template>
              model {{ selectedRun.meta.model }} · prompt {{ selectedRun.meta.promptHash }} · {{ say("narzędzia", "tools") }} {{ selectedRun.meta.toolsHash }} ·
              {{ say("kod", "code") }} {{ selectedRun.meta.git.commit ?? say("brak gita", "no git") }}<template v-if="selectedRun.meta.git.dirty"> {{ say("+ lokalne zmiany", "+ local changes") }}</template>
            </p>
            <p v-if="selectedRun.error" class="tool-error">{{ selectedRun.error }}</p>
            <ul v-if="selectedRun.notes.length" class="notes">
              <li v-for="(item, index) in selectedRun.notes" :key="index" class="hint notice">{{ item }}</li>
            </ul>
            <ScenarioTranscript :turns="selectedRun.transcript" />
          </template>
        </section>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.detail {
  display: grid;
  gap: 1rem;
}

.crumbs {
  margin-bottom: -0.25rem;
}

.detail-header {
  display: grid;
  gap: 0.5rem;
}

.title-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 0.6rem;
}

.facts {
  color: var(--muted);
  font-size: 0.85rem;
}

.title {
  font-size: 1.15rem;
  text-transform: none;
  letter-spacing: 0;
  color: var(--ink);
  margin: 0;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.hint {
  margin: 0;
}

.import {
  display: grid;
  gap: 0.5rem;
  border-top: 1px solid var(--line);
  padding-top: 0.6rem;
}

.import label,
.review label {
  display: grid;
  gap: 0.2rem;
  font-size: 0.85rem;
  color: var(--muted);
}

.import textarea {
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-size: 0.82rem;
}

.detail-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
  gap: 1rem;
  align-items: start;
}

.column {
  display: grid;
  gap: 1rem;
  min-width: 0;
}

.runs {
  gap: 0.6rem;
}

@media (max-width: 1100px) {
  .detail-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.setup {
  margin: 0;
  padding-left: 1.2rem;
  font-size: 0.9rem;
}

.messages {
  margin: 0;
  padding-left: 1.4rem;
  display: grid;
  gap: 0.4rem;
}

.messages .text {
  margin: 0;
  white-space: pre-wrap;
}

.expectations {
  list-style: none;
  margin: 0.5rem 0 0;
  padding: 0;
  display: grid;
  gap: 0.4rem;
}

.expectations li {
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 0.45rem 0.65rem;
}

.expectations li.pass {
  box-shadow: inset 3px 0 0 var(--accent);
}

.expectations li.fail {
  box-shadow: inset 3px 0 0 var(--danger);
  background: color-mix(in srgb, var(--danger) 8%, transparent);
}

.exp-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.3rem 0.6rem;
}

.sentence {
  flex: 1 1 14rem;
  overflow-wrap: anywhere;
}

.exp-head .flag {
  margin-left: 0;
}

.verdict {
  font-weight: 700;
  font-size: 0.85rem;
}

.pass .verdict {
  color: var(--accent);
}

.fail .verdict {
  color: var(--danger);
}

.actual {
  margin: 0.25rem 0 0;
  font-size: 0.85rem;
  color: var(--muted);
  overflow-wrap: anywhere;
}

.actual .label {
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  margin-right: 0.3rem;
}

.stale {
  color: var(--gap-ink);
}

.review {
  display: grid;
  gap: 0.6rem;
}

.review h2 {
  margin-bottom: 0;
}

.run-picker {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.run-picker button {
  display: grid;
  text-align: left;
  font-size: 0.8rem;
  padding: 0.3rem 0.6rem;
  line-height: 1.25;
}

.run-picker button.on {
  border-color: var(--accent);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.run-mode {
  font-weight: 650;
}

.run-picker .pass .run-status {
  color: var(--accent);
}

.run-picker .fail .run-status {
  color: var(--danger);
}

.run-when {
  color: var(--muted);
  font-size: 0.74rem;
}

.history-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.3rem;
}

.history-list li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.2rem 0.6rem;
  font-size: 0.88rem;
  border-bottom: 1px solid var(--line);
  padding-bottom: 0.3rem;
}

.muted {
  color: var(--muted);
}

.baseline-mark {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--accent-ink);
  background: var(--accent);
  border-radius: 999px;
  padding: 0 0.5rem;
}

.run-meta {
  overflow-wrap: anywhere;
}

.notes {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.3rem;
}
</style>
