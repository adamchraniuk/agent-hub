<script setup lang="ts">
import GraphCanvas from "agent-graph/vue";
import { say } from "language";
import { computed, nextTick, onActivated, onDeactivated, onMounted, onUnmounted, reactive, ref, watch } from "vue";
import type { ConversationSummary, ConversationTurn, FlowGraph as Graph, FlowStep, Page } from "../../../../shared/types.ts";
import { customerLanguage } from "../../../../api/src/scenarios/text.ts";
import { api } from "../../api.ts";
import { codeRef, json } from "../../flow.ts";
import { dateTime } from "../../localFormat.ts";
import { showFirst, showMore } from "../../paging.ts";
import Icon from "../shared/Icon.vue";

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
const canvas = ref<HTMLElement>();
const side = ref<HTMLElement>();

let timer: ReturnType<typeof setTimeout> | undefined;

type NodeKind = Graph["nodes"][number]["kind"];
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

const KINDS: Record<NodeKind, string> = {
  actor: say("Osoba", "Person"),
  ui: say("Widok w przeglądarce", "Browser view"),
  route: say("Adres na serwerze", "Address on the server"),
  agent: say("Kod agenta", "Agent code"),
  model: say("Model językowy", "Language model"),
  tool: say("Narzędzie", "Tool"),
  storage: say("Baza danych", "Database"),
  state: say("Dane Northdesk", "Northdesk's data"),
  outside: say("Usługa zewnętrzna", "Outside service"),
};
const LEGEND = ["ui", "route", "agent", "model", "tool", "state"] as const;

/** Where the diagram does not fit, it moves so that what is active can be seen. */
function bringToView(id: string | undefined) {
  const [node, box, drawing] = [id && nodeById.value.get(id), canvas.value, canvas.value?.querySelector("svg")];
  if (!node || !box || !drawing || !graph.value) return;
  const scale = drawing.clientWidth / graph.value.width;
  box.scrollTo({ left: node.x * scale - box.clientWidth / 2, top: node.y * scale - box.clientHeight / 2, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
watch(() => walked.value.at(-1)?.to, bringToView);

async function select(id: string | undefined) {
  selected.value = id;
  if (id) pause();
  await nextTick();
  side.value?.scrollTo({ top: 0 });
}
function follow(id: string) {
  void select(id);
  bringToView(id);
}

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
  void nextTick(() => stepList.value?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" }));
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

</script>

<template>
  <main class="flow" @keydown="onKey">
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <section class="drawing" :aria-label="say('Jak działa agent', 'How the agent works')">
      <div ref="canvas" class="canvas" tabindex="0" role="group" :aria-label="say('Schemat, można go przesuwać', 'Diagram, it can be scrolled')">
        <GraphCanvas v-if="graph" :graph="graph" :selected="selected" :walked="walked" :hop-key="hopKey" @select="select" />
        <p v-else-if="!error" class="waits" role="status">{{ say("Wczytuję schemat…", "Loading the diagram…") }}</p>
      </div>
      <ul class="legend" :aria-label="say('Legenda', 'Legend')">
        <li v-for="kind in LEGEND" :key="kind"><i :class="kind" />{{ KINDS[kind] }}</li>
        <li><i class="asks" />{{ say("Klient najpierw potwierdza", "The customer confirms first") }}</li>
        <li><i class="dash" />{{ say("Tylko czasem", "Only sometimes") }}</li>
      </ul>
    </section>

    <aside ref="side">
      <section v-if="selectedNode" class="node">
        <button type="button" class="s" @click="select(undefined)"><Icon name="back" />{{ say("Przebieg", "Replay") }}</button>
        <div>
          <small>{{ KINDS[selectedNode.kind] }}</small>
          <h2>{{ selectedNode.label }}</h2>
          <span v-if="selectedNode.needsApproval" class="tag warn">{{ say("klient najpierw potwierdza", "the customer confirms first") }}</span>
        </div>
        <p>{{ selectedNode.what }}</p>
        <div v-if="connections.length">
          <h3>{{ say("Połączenia", "Connected to") }}</h3>
          <ul class="links">
            <li v-for="link in connections" :key="link.id">
              <button type="button" class="txt" :aria-label="link.outgoing ? say(`do: ${link.name}`, `to: ${link.name}`) : say(`od: ${link.name}`, `from: ${link.name}`)" @click="follow(link.other)">{{ link.outgoing ? "→" : "←" }} {{ link.name }}</button>
              <small>{{ link.label }}</small>
            </li>
          </ul>
        </div>
        <details v-if="selectedNode.modelText" class="more">
          <summary>{{ say("Co model czyta o tym narzędziu", "What the model reads about this tool") }}</summary>
          <p class="quiet">{{ selectedNode.modelText }}</p>
        </details>
        <details v-if="selectedNode.code?.length" class="more">
          <summary>{{ say("Gdzie to jest w kodzie", "Where it is in the code") }}</summary>
          <p v-for="path in selectedNode.code" :key="path"><code>{{ codeRef(path) }}</code></p>
        </details>
      </section>

      <section v-else>
        <label class="f">
          {{ say("Odtwórz rozmowę krok po kroku", "Replay a conversation step by step") }}
          <select v-model="source">
            <option value="" disabled>{{ say("Wybierz…", "Choose…") }}</option>
            <optgroup v-if="recorded.items.length" :label="say('Czaty klientów', 'Customers\' chats')">
              <option v-for="item in recorded.items" :key="item.id" :value="`conversation:${item.id}`">{{ item.title }}, {{ dateTime(item.startedAt) }}</option>
            </optgroup>
            <optgroup v-if="samples.length" :label="say('Przykładowe rozmowy', 'Sample conversations')">
              <option v-for="item in samples" :key="item.id" :value="`conversation:${item.id}`">{{ item.title }}</option>
            </optgroup>
            <optgroup v-if="graph" :label="say('Inne przebiegi', 'Other flows')">
              <option v-for="item in graph.presets" :key="item.id" :value="`preset:${item.id}`">{{ item.label }}</option>
            </optgroup>
          </select>
        </label>
        <button v-if="recorded.next" type="button" class="s" @click="showMoreRecorded">{{ say("Dodaj do listy starsze czaty", "Add older chats to the list") }}</button>
        <p v-if="preset" class="quiet">{{ preset.description }}</p>
        <div class="row">
          <button type="button" :disabled="stepIndex <= 0" @click="stepBy(-1)">{{ say("Wstecz", "Back") }}</button>
          <button v-if="!playing" type="button" class="main" :disabled="!steps.length" @click="play">{{ stepIndex >= steps.length - 1 && stepIndex >= 0 ? say("Od nowa", "Again") : say("Odtwórz", "Play") }}</button>
          <button v-else type="button" class="main" @click="pause">{{ say("Wstrzymaj", "Pause") }}</button>
          <button type="button" :disabled="stepIndex >= steps.length - 1" @click="stepBy(1)">{{ say("Dalej", "Next") }}</button>
          <select v-model.number="speed" class="speed push" :aria-label="say('Tempo', 'Speed')">
            <option :value="0.5">0,5×</option>
            <option :value="1">1×</option>
            <option :value="2">2×</option>
          </select>
        </div>
        <p v-if="loadingReplay" class="waits" role="status">{{ say("Wczytuję rozmowę…", "Loading the conversation…") }}</p>
        <ol v-else-if="steps.length" ref="stepList" class="steps">
          <li v-for="(item, index) in steps" :key="index">
            <button type="button" :class="item.tone ?? 'ok'" :aria-current="index === stepIndex ? 'step' : undefined" @click="pause(), goTo(index)"><span class="num">{{ index + 1 }}</span>{{ item.title }}</button>
            <div v-if="index === stepIndex" class="step">
              <p v-if="turn?.type === 'message'" class="said" :lang="customerLanguage(turn.text)">{{ turn.text }}</p>
              <p v-else-if="item.detail">{{ item.detail }}</p>
              <p v-if="item.error && item.tone === 'error'" class="refused">{{ item.error }}</p>
              <details v-if="item.input !== undefined" class="more"><summary>{{ say("Pytanie do narzędzia", "Asked of the tool") }}</summary><pre>{{ json(item.input) }}</pre></details>
              <details v-if="item.output !== undefined" class="more"><summary>{{ say("Odpowiedź narzędzia", "The tool's answer") }}</summary><pre>{{ json(item.output) }}</pre></details>
            </div>
          </li>
        </ol>
        <p class="quiet">{{ say("Kliknij pole schematu, aby zobaczyć, co robi i z czym się łączy.", "Click a box of the diagram to see what it does and what it connects to.") }}</p>
      </section>
    </aside>
  </main>
</template>

<style scoped>
.flow { flex: 1; min-height: 0; display: grid; grid-template: auto minmax(0, 1fr) / minmax(0, 1fr) 380px; }
.error { grid-column: 1 / -1; padding: 10px 16px; background: var(--bad-bg); color: var(--bad); }
.drawing { grid-row: 2; display: flex; flex-direction: column; min-height: 0; }
.canvas { flex: 1; min-height: 0; overflow: auto; padding: 14px; }
.canvas:focus-visible { outline-offset: -3px; }
.legend { flex: none; display: flex; flex-wrap: wrap; gap: 4px 16px; padding: 10px 16px; border-top: 1px solid var(--line); font-size: var(--t1); color: var(--soft); }
.legend li { flex: none; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
i { width: 16px; height: 11px; border: 1px solid var(--edge); border-radius: 3px; background: var(--raise); }
i.ui { background: var(--pick); }
i.agent { background: color-mix(in srgb, var(--act) 16%, var(--raise)); border-color: var(--act); }
i.model { background: var(--warn-bg); border: 1px dashed var(--warn); }
i.tool { border-color: var(--act); }
i.state { background: color-mix(in srgb, var(--soft) 14%, var(--raise)); }
i.asks { width: 11px; border-radius: 50%; border: 0; background: var(--warn); }
i.dash { height: 0; border: 0; border-top: 2px dashed var(--soft); border-radius: 0; }
aside { grid-row: 2; overflow: auto; border-left: 1px solid var(--line); background: var(--side); }
section:not(.drawing) { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; justify-items: start; padding: 16px; overflow-wrap: anywhere; }
section > .f, .row, .steps { width: 100%; }
.speed { width: auto; }
.steps li { border-top: 1px solid var(--line); }
.steps button { display: flex; align-items: center; gap: 10px; width: 100%; border: 0; border-radius: 0; background: none; text-align: left; }
.steps button[aria-current] { font-weight: 600; background: var(--pick); }
.steps .num { min-width: 22px; color: var(--soft); font-weight: 400; }
.steps .error, .refused { color: var(--bad); }
.steps button.error { padding: 0 14px; background: none; }
.steps .denied { color: var(--warn); }
.step { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; padding: 8px 14px 12px; background: var(--pick); font-size: var(--t2); }
.said { white-space: pre-wrap; }
pre { max-height: 260px; overflow: auto; margin: 4px 0; padding: 10px; border-radius: var(--r1); background: var(--bg); font-size: var(--t1); }
.node > button { display: inline-flex; align-items: center; gap: 6px; }
h2 { font-size: var(--t5); }
h3 { margin-bottom: 6px; font-size: var(--t3); }
.links { display: grid; gap: 6px; }
.links small { display: block; }
code { font-size: var(--t1); }
@media (max-width: 899px) {
  .flow { grid-template: auto minmax(0, 11fr) minmax(0, 10fr) / minmax(0, 1fr); }
  .canvas { padding: 8px; overscroll-behavior: contain; }
  .legend { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; padding-block: 6px; }
  aside { grid-row: 3; border-left: 0; border-top: 1px solid var(--edge); }
}
</style>
