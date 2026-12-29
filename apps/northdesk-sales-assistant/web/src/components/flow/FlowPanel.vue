<script setup lang="ts">
import GraphCanvas from "agent-graph/vue";
import { say } from "language";
import { computed, nextTick, onActivated, onDeactivated, onMounted, onUnmounted, reactive, ref, watch } from "vue";
import type { ConversationSummary, ConversationTurn, FlowGraph as Graph, FlowStep, Page } from "../../../../shared/types.ts";
import { customerLanguage } from "../../../../api/src/scenarios/text.ts";
import { api } from "../../api.ts";
import { codeRef, json } from "../../flow.ts";
import { minute } from "../../format.ts";
import { showFirst, showMore } from "../../paging.ts";

const HOP_MS = 650;
const STEP_PAUSE_MS = 900;

const graph = ref<Graph>();
const recorded = reactive<Page<ConversationSummary>>({ items: [], next: undefined });
const samples = ref<ConversationSummary[]>([]);
const error = ref<string>();
const loadingReplay = ref(false);

const source = ref("");
const steps = ref<FlowStep[]>([]);
const turns = ref<ConversationTurn[]>([]);
const stepIndex = ref(-1);
const hopIndex = ref(0);
const hopKey = ref(0);
const playing = ref(false);
const speed = ref(1);
const selected = ref<string>();
const stepList = ref<HTMLOListElement>();

let timer: ReturnType<typeof setTimeout> | undefined;

const nodeById = computed(() => new Map(graph.value?.nodes.map((node) => [node.id, node])));
const selectedNode = computed(() => (selected.value ? nodeById.value.get(selected.value) : undefined));
const step = computed(() => steps.value[stepIndex.value]);
const walked = computed(() => step.value?.hops.slice(0, hopIndex.value + 1) ?? []);
const turn = computed(() => (step.value?.turn === undefined ? undefined : turns.value[step.value.turn]));
const preset = computed(() => graph.value?.presets.find((item) => `preset:${item.id}` === source.value));

const connections = computed(() => {
  const id = selected.value;
  if (!id || !graph.value) return [];
  return graph.value.edges
    .filter((edge) => edge.from === id || edge.to === id)
    .map((edge) => {
      const other = edge.from === id ? edge.to : edge.from;
      return { id: `${edge.from}-${edge.to}`, other, outgoing: edge.from === id, label: edge.label, name: nodeById.value.get(other)?.label ?? other };
    });
});

function clearTimer() {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
}

function schedule() {
  clearTimer();
  const current = step.value;
  if (!current) return;
  if (hopIndex.value < current.hops.length - 1) {
    timer = setTimeout(() => {
      hopIndex.value += 1;
      hopKey.value += 1;
      schedule();
    }, HOP_MS / speed.value);
    return;
  }
  if (!playing.value) return;
  if (stepIndex.value < steps.value.length - 1) {
    timer = setTimeout(() => goTo(stepIndex.value + 1), STEP_PAUSE_MS / speed.value);
  } else {
    playing.value = false;
  }
}

function goTo(index: number) {
  if (index < 0 || index >= steps.value.length) return;
  stepIndex.value = index;
  hopIndex.value = 0;
  hopKey.value += 1;
  schedule();
  void nextTick(() => stepList.value?.querySelector(".current")?.scrollIntoView({ block: "nearest" }));
}

function play() {
  if (steps.value.length === 0) return;
  playing.value = true;
  if (stepIndex.value < 0 || stepIndex.value >= steps.value.length - 1) goTo(0);
  else schedule();
}

function pause() {
  playing.value = false;
  clearTimer();
}

function stepBy(delta: number) {
  pause();
  goTo(Math.min(Math.max(stepIndex.value + delta, 0), steps.value.length - 1));
}

function reset() {
  pause();
  stepIndex.value = -1;
  hopIndex.value = 0;
}

async function choose(value: string) {
  reset();
  steps.value = [];
  turns.value = [];
  error.value = undefined;
  if (value.startsWith("preset:")) {
    steps.value = preset.value?.steps ?? [];
    return;
  }
  if (!value.startsWith("conversation:")) return;
  loadingReplay.value = true;
  try {
    const replay = await api.flow.replay(value.slice("conversation:".length));
    if (source.value !== value) return;
    steps.value = replay.steps;
    turns.value = replay.conversation.turns;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause);
  } finally {
    loadingReplay.value = false;
  }
}

watch(source, (value) => void choose(value));
watch(speed, () => {
  if (playing.value) schedule();
});

async function loadRecorded() {
  showFirst(recorded, await api.quality.conversations({ source: "chat" }));
}

async function loadSamples() {
  const loaded = await api.quality.conversations({ source: "sample" });
  while (loaded.next) await showMore(loaded, (after) => api.quality.conversations({ source: "sample", after }));
  samples.value = loaded.items;
}

async function showMoreRecorded() {
  try {
    await showMore(recorded, (after) => api.quality.conversations({ source: "chat", after }));
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause);
  }
}

onMounted(async () => {
  try {
    const [loaded] = await Promise.all([api.flow.graph(), loadRecorded(), loadSamples()]);
    graph.value = loaded;
    const first = recorded.items[0] ?? samples.value[0];
    if (first) source.value = `conversation:${first.id}`;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause);
  }
});
onActivated(() => void loadRecorded().catch(() => undefined));
onDeactivated(pause);
onUnmounted(clearTimer);

function onKey(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null;
  if (target?.closest("select, input, textarea")) return;
  if (event.key === "ArrowRight") stepBy(1);
  else if (event.key === "ArrowLeft") stepBy(-1);
  else return;
  event.preventDefault();
}

function speaker(current: ConversationTurn): string {
  if (current.type === "tool") return current.tool;
  return current.speaker === "customer" ? say("Klient", "Customer") : say("Asystent", "Assistant");
}
</script>

<template>
  <main class="flow" @keydown="onKey">
    <p v-if="error" class="error flow-error" role="alert">{{ error }}</p>

    <section class="panel flow-canvas">
      <header class="flow-head">
        <h2>{{ say("Jak zbudowana jest aplikacja", "How the app is connected") }}</h2>
        <p class="muted flow-hint">
          {{ say("Schemat powstaje z działającego serwera: narzędzia, ich potwierdzenia i odczytywane dane pochodzą od samego agenta. Najedź na pole, aby zobaczyć połączenia, kliknij, aby zobaczyć szczegóły.", "Built from the running server: the tools, their approvals and what each one reads are the agent's own. Hover a box to see its links, click it for details.") }}
        </p>
      </header>
      <div class="flow-scroll">
        <GraphCanvas
          v-if="graph"
          :graph="graph"
          :selected="selected"
          :walked="walked"
          :hop-key="hopKey"
          @select="selected = $event"
        />
        <p v-else-if="!error" class="empty">{{ say("Wczytywanie…", "Loading…") }}</p>
      </div>
      <ul class="flow-legend" :aria-label="say('Legenda', 'Legend')">
        <li><span class="swatch kind-ui" />{{ say("Widok w przeglądarce", "Browser view") }}</li>
        <li><span class="swatch kind-route" />{{ say("Ścieżka HTTP", "HTTP route") }}</li>
        <li><span class="swatch kind-agent" />{{ say("Kod agenta", "Agent code") }}</li>
        <li><span class="swatch kind-model" />{{ say("Model językowy", "Language model") }}</li>
        <li><span class="swatch kind-tool" />{{ say("Narzędzie", "Tool") }}</li>
        <li><span class="swatch kind-state" />{{ say("W pamięci / Postgres", "In memory / Postgres") }}</li>
        <li><span class="approval-dot" aria-hidden="true">✓</span>{{ say("Klient najpierw potwierdza", "Customer confirms first") }}</li>
        <li><span class="dash" aria-hidden="true" />{{ say("Wywoływane tylko czasem", "Called only in some cases") }}</li>
      </ul>
    </section>

    <aside class="flow-side">
      <section class="panel">
        <h2>{{ say("Odtwórz prawdziwy przebieg", "Replay a real flow") }}</h2>
        <label class="flow-field">
          <span class="muted">{{ say("Rozmowa lub przebieg", "Conversation or flow") }}</span>
          <select v-model="source">
            <option value="" disabled>{{ say("Wybierz…", "Choose…") }}</option>
            <optgroup v-if="recorded.items.length" :label="say('Czaty nagrane w tej aplikacji', 'Chats recorded in this app')">
              <option v-for="item in recorded.items" :key="item.id" :value="`conversation:${item.id}`">
                {{ minute(item.startedAt) }} · {{ item.title }}
              </option>
            </optgroup>
            <optgroup v-if="samples.length" :label="say('Przykładowe rozmowy', 'Sample conversations')">
              <option v-for="item in samples" :key="item.id" :value="`conversation:${item.id}`">{{ item.title }}</option>
            </optgroup>
            <optgroup v-if="graph" :label="say('Inne przebiegi', 'Other flows')">
              <option v-for="item in graph.presets" :key="item.id" :value="`preset:${item.id}`">{{ item.label }}</option>
            </optgroup>
          </select>
        </label>
        <button v-if="recorded.next" type="button" @click="showMoreRecorded">{{ say("Pokaż starsze czaty na liście", "Show older chats in the list") }}</button>
        <p v-if="preset" class="muted">{{ preset.description }}</p>
        <p v-else-if="!recorded.items.length && samples.length" class="muted">
          {{ say("Czaty z Asystenta zamówień pojawiają się tutaj po pierwszej pełnej odpowiedzi.", "Chats from the order assistant appear here after their first completed answer.") }}
        </p>

        <div class="flow-controls">
          <button type="button" :disabled="stepIndex <= 0" :aria-label="say('Poprzedni krok', 'Previous step')" @click="stepBy(-1)">◀</button>
          <button v-if="!playing" type="button" class="primary" :disabled="!steps.length" @click="play">
            {{ stepIndex >= steps.length - 1 && stepIndex >= 0 ? say("Odtwórz ponownie", "Replay") : say("Odtwórz", "Play") }}
          </button>
          <button v-else type="button" class="primary" @click="pause">{{ say("Wstrzymaj", "Pause") }}</button>
          <button type="button" :disabled="stepIndex >= steps.length - 1" :aria-label="say('Następny krok', 'Next step')" @click="stepBy(1)">▶</button>
          <label class="flow-speed">
            <span class="muted">{{ say("Tempo", "Speed") }}</span>
            <select v-model.number="speed">
              <option :value="0.5">0.5×</option>
              <option :value="1">1×</option>
              <option :value="2">2×</option>
            </select>
          </label>
          <span class="muted flow-count">{{ stepIndex + 1 }} / {{ steps.length }}</span>
        </div>

        <p v-if="loadingReplay" class="empty">{{ say("Wczytywanie…", "Loading…") }}</p>
        <ol v-else-if="steps.length" ref="stepList" class="flow-steps">
          <li v-for="(item, index) in steps" :key="index">
            <button
              type="button"
              :class="[`tone-${item.tone ?? 'ok'}`, { current: index === stepIndex, past: index < stepIndex }]"
              :aria-current="index === stepIndex ? 'step' : undefined"
              @click="pause(), goTo(index)"
            >
              <span class="step-dot" aria-hidden="true" />
              <span class="step-title">{{ item.title }}</span>
            </button>
          </li>
        </ol>
      </section>

      <section v-if="step" class="panel flow-step" :class="`tone-${step.tone ?? 'ok'}`">
        <h2>{{ say(`Krok ${stepIndex + 1}`, `Step ${stepIndex + 1}`) }}</h2>
        <p class="step-heading">{{ step.title }}</p>
        <p v-if="turn?.type === 'message'" class="step-text" :lang="customerLanguage(turn.text)">
          <span class="muted">{{ speaker(turn) }}:</span> {{ turn.text }}
        </p>
        <p v-if="step.detail && turn?.type !== 'message'">{{ step.detail }}</p>
        <p v-if="step.error && step.tone === 'error'" class="flow-refusal">{{ step.error }}</p>
        <details v-if="step.input !== undefined">
          <summary>{{ say("Wejście", "Input") }}</summary>
          <pre>{{ json(step.input) }}</pre>
        </details>
        <details v-if="step.output !== undefined">
          <summary>{{ say("Wyjście", "Output") }}</summary>
          <pre>{{ json(step.output) }}</pre>
        </details>
        <p v-if="step.hops.length" class="muted flow-path">
          {{ step.hops.map((hop, index) => (index === 0 ? `${nodeById.get(hop.from)?.label} → ` : "") + nodeById.get(hop.to)?.label).join(" → ") }}
        </p>
      </section>

      <section v-if="selectedNode" class="panel flow-node">
        <header class="flow-node-head">
          <h2>{{ selectedNode.kind }}</h2>
          <button type="button" class="link" :aria-label="say('Zamknij szczegóły', 'Close details')" @click="selected = undefined">×</button>
        </header>
        <p class="step-heading">
          <code v-if="selectedNode.kind === 'tool'">{{ selectedNode.label }}</code>
          <template v-else>{{ selectedNode.label }}</template>
          <span v-if="selectedNode.needsApproval" class="chip approval-chip">{{ say("klient najpierw potwierdza", "customer confirms first") }}</span>
        </p>
        <p>{{ selectedNode.what }}</p>
        <details v-if="selectedNode.modelText">
          <summary>{{ say("Co model czyta o tym narzędziu", "What the model reads about this tool") }}</summary>
          <p class="model-description">{{ selectedNode.modelText }}</p>
        </details>
        <template v-if="connections.length">
          <h3>{{ say("Połączenia", "Connected to") }}</h3>
          <ul class="flow-links">
            <li v-for="link in connections" :key="link.id">
              <button type="button" class="link" @click="selected = link.other">
                {{ link.outgoing ? "→" : "←" }} {{ link.name }}
              </button>
              <span class="muted">{{ link.label }}</span>
            </li>
          </ul>
        </template>
        <template v-if="selectedNode.code?.length">
          <h3>{{ say("Kod", "Code") }}</h3>
          <ul class="flow-code">
            <li v-for="path in selectedNode.code" :key="path"><code>{{ codeRef(path) }}</code></li>
          </ul>
        </template>
      </section>
      <section v-else class="panel muted flow-node-empty">
        <p>{{ say("Kliknij pole, aby zobaczyć, co robi, z czym się łączy i gdzie jest w kodzie.", "Click a box for what it does, what it connects to and where it is in the code.") }}</p>
        <p>{{ say("Klawisze ← i → przechodzą po krokach.", "← and → step through the replay.") }}</p>
      </section>
    </aside>
  </main>
</template>

<style scoped>
.flow {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 360px;
  align-items: start;
  gap: 1rem;
  padding: 1rem 1.25rem;
}

.flow-error {
  grid-column: 1 / -1;
  margin: 0;
}

.flow-canvas {
  position: sticky;
  top: calc(var(--topbar-height, 56px) + 1rem);
}

.flow-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.25rem 1rem;
}

.flow-head h2 {
  margin: 0;
}

.flow-hint {
  margin: 0;
  font-size: 0.85rem;
}

.flow-scroll {
  overflow-x: auto;
  margin: 0.5rem -0.25rem 0;
}

.muted {
  color: var(--muted);
}

.flow-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 1rem;
  margin: 0.5rem 0 0;
  padding: 0;
  list-style: none;
  font-size: 0.8rem;
  color: var(--muted);
}

.flow-legend li {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.swatch {
  width: 14px;
  height: 10px;
  border-radius: 3px;
  border: 1px solid var(--line);
  background: var(--surface);
}

.swatch.kind-ui {
  background: var(--card);
}

.swatch.kind-agent {
  background: color-mix(in srgb, var(--accent) 16%, var(--surface));
  border-color: color-mix(in srgb, var(--accent) 55%, var(--line));
}

.swatch.kind-model {
  background: var(--gap);
  border: 1px dashed var(--gap-ink);
}

.swatch.kind-tool {
  border-color: color-mix(in srgb, var(--accent) 40%, var(--line));
}

.swatch.kind-state {
  background: color-mix(in srgb, var(--muted) 10%, var(--surface));
}

.approval-dot {
  display: inline-grid;
  place-items: center;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--gap-ink);
  color: var(--gap);
  font-size: 9px;
  font-weight: 700;
}

.dash {
  width: 18px;
  border-top: 2px dashed var(--muted);
}

.flow-side {
  display: grid;
  gap: 1rem;
  min-width: 0;
}

.flow-field {
  display: grid;
  gap: 0.25rem;
  font-size: 0.85rem;
}

.flow-field select {
  width: 100%;
}

.flow-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  margin: 0.75rem 0 0.5rem;
}

.flow-controls .primary {
  min-width: 5rem;
}

.flow-speed {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.85rem;
}

.flow-speed select {
  padding: 0.25rem 0.4rem;
}

.flow-count {
  margin-left: auto;
  font-size: 0.85rem;
  font-variant-numeric: tabular-nums;
}

.flow-steps {
  max-height: 320px;
  overflow-y: auto;
  margin: 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid var(--line);
}

.flow-steps button {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  border: 0;
  border-bottom: 1px solid var(--line);
  border-radius: 0;
  background: transparent;
  text-align: left;
  font-size: 0.88rem;
  padding: 0.35rem 0.4rem;
}

.flow-steps button.past {
  color: var(--muted);
}

.flow-steps button.current {
  background: color-mix(in srgb, var(--accent) 12%, var(--surface));
  font-weight: 600;
}

.step-dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--accent);
}

.flow-steps .tone-error .step-dot {
  background: var(--danger);
}

.flow-steps .tone-denied .step-dot {
  background: var(--gap-ink);
}

.step-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.flow-step {
  border-left: 4px solid var(--accent);
}

.flow-step.tone-error {
  border-left-color: var(--danger);
}

.flow-step.tone-denied {
  border-left-color: var(--gap-ink);
}

.step-heading {
  font-weight: 600;
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  align-items: center;
}

.step-text {
  white-space: pre-wrap;
}

.flow-refusal {
  color: var(--danger);
  font-size: 0.88rem;
  overflow-wrap: anywhere;
}

.flow-path {
  font-size: 0.8rem;
}

details {
  margin: 0.4rem 0;
}

summary {
  cursor: pointer;
  font-size: 0.88rem;
}

pre {
  max-height: 260px;
  overflow: auto;
  margin: 0.35rem 0 0;
  padding: 0.5rem;
  border-radius: 6px;
  background: var(--bg);
  font-size: 0.78rem;
}

.flow-node-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.flow-node-head h2 {
  margin: 0;
}

button.link {
  border: 0;
  background: none;
  padding: 0;
  color: var(--accent);
  text-align: left;
}

.flow-node-head button.link {
  font-size: 1.2rem;
  line-height: 1;
  color: var(--muted);
}

h3 {
  margin: 0.75rem 0 0.35rem;
  font-size: 0.78rem;
  text-transform: uppercase;
  letter-spacing: 0.02em;
  color: var(--muted);
}

.flow-links,
.flow-code {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 0.3rem;
  font-size: 0.88rem;
}

.flow-links li {
  display: grid;
}

.flow-links .muted {
  font-size: 0.8rem;
  padding-left: 1.1rem;
}

.flow-code code {
  font-size: 0.8rem;
  overflow-wrap: anywhere;
}

.model-description {
  font-size: 0.85rem;
  color: var(--muted);
}

.approval-chip {
  background: var(--gap);
  color: var(--gap-ink);
  border-color: transparent;
  font-size: 0.78rem;
  font-weight: 500;
  margin: 0;
}

.flow-node-empty p {
  margin: 0.2rem 0;
  font-size: 0.88rem;
}

@media (max-width: 1100px) {
  .flow {
    grid-template-columns: minmax(0, 1fr);
  }

  .flow-canvas {
    position: static;
  }
}

@media (max-width: 700px) {
  .flow {
    padding: 0.75rem;
  }
}
</style>
