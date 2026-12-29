<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import type {
  ConversationDetail,
  GoldenRule,
  RuleLabel,
  RuleOutcome,
  RuleVerdict,
} from "../../../../shared/types.ts";
import { api } from "../../api.ts";
import { parseRefusal } from "../../refusal.ts";
import { minute, percent } from "../../format.ts";
import {
  attempt,
  catalogueOf,
  inputSummary,
  judgeName,
  notRunOf,
  OUTCOME_LABELS,
  OUTCOMES,
  quality,
  refreshConversations,
  toolView,
} from "../../quality.ts";
import ToolOutput from "../customer/ToolOutput.vue";

type Comparison = "agree" | "disagree" | "undecided" | "other_version";
type Row = {
  id: string;
  rule?: GoldenRule;
  verdict?: RuleVerdict;
  label?: RuleLabel;
  comparison?: Comparison;
};

const selectedId = ref<string>();
const detail = ref<ConversationDetail>();
const evaluationId = ref<string>();
const provider = ref("");
const evaluatingId = ref<string>();
const note = ref("");

const SOURCE_LABELS = { sample: "Sample", chat: "Recorded chat" } as const;

const evaluations = computed(() =>
  [...(detail.value?.evaluations ?? [])].sort((a, b) => b.judgedAt.localeCompare(a.judgedAt)),
);
const evaluation = computed(
  () => evaluations.value.find((item) => item.id === evaluationId.value) ?? evaluations.value[0],
);

function compare(verdict?: RuleVerdict, label?: RuleLabel): Comparison | undefined {
  if (!verdict || !label) return undefined;
  if (verdict.ruleVersion !== label.ruleVersion) return "other_version";
  if (verdict.outcome === "uncertain" || verdict.outcome === "not_judged") return "undecided";
  return verdict.outcome === label.label ? "agree" : "disagree";
}

const rows = computed<Row[]>(() => {
  const current = detail.value;
  if (!current) return [];
  const rules = new Map(quality.rules.map((rule) => [rule.id, rule]));
  const verdicts = new Map(evaluation.value?.verdicts.map((verdict) => [verdict.ruleId, verdict]));
  const labels = new Map(current.labels.map((label) => [label.ruleId, label]));
  const ids = new Set([
    ...quality.rules
      .filter((rule) => rule.status === "active")
      .map((rule) => rule.id),
    ...verdicts.keys(),
    ...labels.keys(),
  ]);
  return [...ids].map((id) => {
    const verdict = verdicts.get(id);
    const label = labels.get(id);
    return { id, rule: rules.get(id), verdict, label, comparison: compare(verdict, label) };
  });
});

const LONG_REASONING = 160;

// Most rules do not come up in a given conversation; those rows are folded away so the rules
// that were kept or broken are what the reviewer sees first.
function attention(row: Row): number {
  const outcome = row.verdict?.outcome;
  if (row.comparison === "disagree") return 0;
  if (outcome === "broken" || (!row.verdict && row.label?.label === "broken")) return 1;
  if (outcome === "uncertain" || outcome === "not_judged") return 2;
  if (outcome === "kept" || (!row.verdict && row.label?.label === "kept")) return 3;
  if (!row.verdict && !row.label) return 3;
  return 4;
}
const showQuiet = ref(false);
const ordered = computed(() => [...rows.value].sort((a, b) => attention(a) - attention(b)));
const quietCount = computed(() => ordered.value.filter((row) => attention(row) === 4).length);
const shownRows = computed(() =>
  showQuiet.value ? ordered.value : ordered.value.filter((row) => attention(row) < 4),
);
const tally = computed(() => {
  const verdicts = evaluation.value?.verdicts ?? [];
  const count = (outcome: RuleVerdict["outcome"]) =>
    verdicts.filter((verdict) => verdict.outcome === outcome).length;
  return {
    broken: count("broken"),
    kept: count("kept"),
    notApplicable: count("not_applicable"),
    undecided: count("uncertain") + count("not_judged"),
  };
});

const disagreements = computed(
  () => rows.value.filter((row) => row.comparison === "disagree").length,
);

async function loadDetail(id: string) {
  const loaded = await api.quality.conversation(id);
  if (selectedId.value !== id) return;
  detail.value = loaded;
}

function select(id: string) {
  selectedId.value = id;
  hoveredId.value = undefined;
  pinnedId.value = undefined;
  detail.value = undefined;
  evaluationId.value = undefined;
  note.value = "";
  return attempt(async () => {
    await loadDetail(id);
    if (selectedId.value === id) note.value = detail.value?.conversation.mark?.note ?? "";
  });
}

function evaluate() {
  const id = selectedId.value;
  if (!id || evaluatingId.value) return;
  evaluatingId.value = id;
  return attempt(async () => {
    try {
      const result = await api.quality.evaluate(id, provider.value || undefined);
      if (selectedId.value === id) evaluationId.value = result.id;
      await Promise.all([loadDetail(id), refreshConversations()]);
    } finally {
      evaluatingId.value = undefined;
    }
  });
}

function setLabel(row: Row, value: RuleOutcome) {
  const id = selectedId.value;
  if (!id) return;
  // Clicking the active value clears only a reviewer's own label; on a by-construction label
  // the same click records the reviewer's confirmation instead.
  const clears = row.label?.source === "reviewer" && row.label.label === value;
  return attempt(async () => {
    await api.quality.label(id, row.id, clears ? null : value);
    await Promise.all([loadDetail(id), refreshConversations()]);
  });
}

function mark(value: "good" | "bad" | null) {
  const id = selectedId.value;
  if (!id) return;
  return attempt(async () => {
    const summary = await api.quality.mark(id, value, value ? note.value.trim() || undefined : undefined);
    quality.conversations = quality.conversations.map((item) =>
      item.id === summary.id ? summary : item,
    );
    if (detail.value?.conversation.id === id) detail.value.conversation.mark = summary.mark;
    if (!value) note.value = "";
  });
}

const catalogue = computed(() => catalogueOf(detail.value?.conversation.turns ?? []));

const hoveredId = ref<string>();
const pinnedId = ref<string>();
const transcript = ref<HTMLOListElement>();

function evidenceOf(row: Row): number[] {
  return row.verdict?.evidenceTurns ?? [];
}

const activeRow = computed(() => {
  const id = hoveredId.value ?? pinnedId.value;
  return rows.value.find((row) => row.id === id && evidenceOf(row).length > 0);
});
const highlighted = computed(() => new Set(activeRow.value ? evidenceOf(activeRow.value) : []));

function turnsText(turns: number[]): string {
  return `${turns.length === 1 ? "turn" : "turns"} ${turns.join(", ")}`;
}

function enter(row: Row) {
  if (evidenceOf(row).length > 0) hoveredId.value = row.id;
}

function leave(row: Row, event?: FocusEvent) {
  const next = event?.relatedTarget;
  if (next instanceof Node && (event?.currentTarget as HTMLElement | null)?.contains(next)) return;
  if (hoveredId.value === row.id) hoveredId.value = undefined;
}

function togglePin(row: Row) {
  if (evidenceOf(row).length === 0) return;
  pinnedId.value = pinnedId.value === row.id ? undefined : row.id;
  if (pinnedId.value) void revealTurn(evidenceOf(row)[0], true);
}

function clickRow(row: Row, event: MouseEvent) {
  // Controls inside the block keep their own meaning; a click anywhere else pins the evidence.
  if ((event.target as HTMLElement).closest("button, summary, a, input, select, textarea")) return;
  togglePin(row);
}

const reducedMotion =
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

async function revealTurn(turn: number | undefined, intoViewport: boolean) {
  await nextTick();
  const list = transcript.value;
  const item = list?.querySelector<HTMLElement>(`[data-turn="${turn}"]`);
  if (!list || !item) return;
  const behavior = reducedMotion ? "auto" : "smooth";
  // Only the transcript's own scroll moves on hover, so the rule under the pointer stays put.
  list.scrollTo({ top: item.offsetTop - list.clientHeight / 3, behavior });
  if (!intoViewport) return;
  const box = item.getBoundingClientRect();
  if (box.top < 0 || box.bottom > window.innerHeight) item.scrollIntoView({ block: "center", behavior });
}

watch(
  () => activeRow.value?.id,
  () => {
    if (activeRow.value) void revealTurn(evidenceOf(activeRow.value)[0], false);
  },
);

function turnClass(turn: ConversationDetail["conversation"]["turns"][number]) {
  if (turn.type !== "message") return "tool-turn";
  return [turn.speaker, { right: turn.speaker === "customer" }];
}
</script>

<template>
  <div class="quality-conversations">
    <section class="panel">
      <h2>Conversations</h2>
      <p v-if="quality.conversations.length === 0" class="empty">No conversations recorded yet.</p>
      <ul class="conversation-list">
        <li v-for="conversation in quality.conversations" :key="conversation.id">
          <button
            :class="{ active: conversation.id === selectedId }"
            :aria-pressed="conversation.id === selectedId"
            @click="select(conversation.id)"
          >
            <strong>{{ conversation.title }}</strong>
            <span class="version">
              {{ SOURCE_LABELS[conversation.source] }} · {{ minute(conversation.startedAt) }}
            </span>
            <span class="facts">
              <template v-if="conversation.latestEvaluation">
                <span>Score {{ percent(conversation.latestEvaluation.score) }}</span>
                <span
                  class="flag"
                  :class="conversation.latestEvaluation.broken > 0 ? 'danger' : 'ok'"
                >
                  {{ conversation.latestEvaluation.broken }} broken
                </span>
              </template>
              <span v-else class="empty">Not judged yet</span>
              <span v-if="conversation.mark" class="flag" :class="conversation.mark.value">
                {{ conversation.mark.value }}
              </span>
              <span class="version">
                {{
                  conversation.source === "sample"
                    ? "correct answers included"
                    : `${conversation.labels} answered by you`
                }}
              </span>
            </span>
          </button>
        </li>
      </ul>
    </section>

    <section class="panel">
      <h2>Transcript</h2>
      <p v-if="!selectedId" class="empty">
        Start on the left: choose a conversation to read it here.
      </p>
      <p v-else-if="!detail" class="empty">Loading…</p>
      <template v-else>
        <header class="detail-head">
          <strong>{{ detail.conversation.title }}</strong>
          <span class="version">
            {{ detail.conversation.id }} · {{ SOURCE_LABELS[detail.conversation.source] }} ·
            {{ minute(detail.conversation.startedAt) }}
          </span>
        </header>

        <ol ref="transcript" class="transcript numbered">
          <li
            v-for="(turn, index) in detail.conversation.turns"
            :key="index"
            :data-turn="index + 1"
            :class="[turnClass(turn), { evidence: highlighted.has(index + 1) }]"
          >
            <span class="turn-no" :aria-label="`Turn ${index + 1}`">{{ index + 1 }}</span>
            <template v-if="turn.type === 'message'">
              <span class="who">{{ turn.speaker }}</span>
              <p class="text">{{ turn.text }}</p>
            </template>
            <details v-else>
              <summary>
                Tool · <span class="sku">{{ turn.tool }}</span>
                <span v-if="notRunOf(turn) === 'app_stopped'" class="flag">stopped by the app</span>
                <span v-else-if="notRunOf(turn) === 'customer_declined'" class="flag">declined by the customer</span>
                <span v-else-if="turn.error" class="flag danger">
                  {{ parseRefusal(turn.error) ? "refused" : "error" }}
                </span>
                <span v-if="turn.approvedByCustomer" class="flag">confirmed by the customer</span>
                <span v-if="turn.input !== undefined" class="tool-input">{{ inputSummary(turn.input) }}</span>
              </summary>
              <template
                v-for="part in turn.error
                  ? [{ title: 'Input', value: turn.input, part: 'input' as const }]
                  : [
                      { title: 'Input', value: turn.input, part: 'input' as const },
                      { title: 'Output', value: turn.output, part: 'output' as const },
                    ]"
                :key="part.title"
              >
                <p class="tool-title">{{ part.title }}</p>
                <template
                  v-for="view in [toolView(turn.tool, part.value, part.part)]"
                  :key="view.type"
                >
                  <ToolOutput
                    v-if="view.type === 'card'"
                    :tool="turn.tool"
                    :output="turn.output"
                    :input="turn.input"
                    :catalogue="catalogue"
                  />
                  <template v-else-if="view.type === 'fields'">
                    <dl class="tool-fields">
                      <template v-for="(field, position) in view.fields" :key="position">
                        <dt>{{ field.label }}</dt>
                        <dd>{{ field.value }}</dd>
                      </template>
                    </dl>
                    <p v-if="view.hidden > 0" class="version">and {{ view.hidden }} more</p>
                  </template>
                  <p v-else class="empty">Nothing</p>
                </template>
              </template>
              <template v-if="turn.error">
                <template v-for="refusal in [parseRefusal(turn.error)]" :key="String(!!refusal)">
                  <template v-if="refusal">
                    <p class="tool-title">Refused <span class="sku refusal-code">{{ refusal.code }}</span></p>
                    <p class="tool-error" lang="pl">{{ refusal.message }}</p>
                  </template>
                  <template v-else>
                    <p class="tool-title">{{ notRunOf(turn) ? "Not run" : "Error" }}</p>
                    <p :class="notRunOf(turn) ? 'version' : 'tool-error'">{{ turn.error }}</p>
                  </template>
                </template>
              </template>
            </details>
          </li>
        </ol>

        <form class="mark" @submit.prevent>
          <label>
            Overall impression
            <input v-model="note" placeholder="Note: what made it good or bad" />
          </label>
          <div class="seg">
            <button
              type="button"
              :class="{ on: detail.conversation.mark?.value === 'good' }"
              @click="mark('good')"
            >
              Good
            </button>
            <button
              type="button"
              :class="{ on: detail.conversation.mark?.value === 'bad', bad: true }"
              @click="mark('bad')"
            >
              Bad
            </button>
          </div>
          <button v-if="detail.conversation.mark" type="button" @click="mark(null)">
            Clear mark
          </button>
          <p class="hint">
            Good or Bad saves the mark together with the note. Marked conversations feed rule
            suggestions.
          </p>
        </form>
      </template>
    </section>

    <section class="panel">
      <h2>Did it follow the golden rules?</h2>
      <p v-if="!detail" class="empty">
        Once a conversation is open, run the judge here to see which rules it kept or broke.
      </p>
      <template v-else>
        <div class="controls evaluate">
          <select
            v-if="(quality.config?.judges.length ?? 0) > 1"
            v-model="provider"
            aria-label="Judge"
            :disabled="evaluatingId !== undefined"
          >
            <option value="">Default judge</option>
            <option
              v-for="judge in quality.config?.judges"
              :key="judge.provider"
              :value="judge.provider"
            >
              {{ judgeName(judge) }}
            </option>
          </select>
          <button
            class="primary"
            :disabled="evaluatingId !== undefined || quality.config?.judges.length === 0"
            @click="evaluate"
          >
            {{
              evaluatingId === selectedId
                ? "Judging…"
                : evaluations.length > 0
                  ? "Run the judge again"
                  : "Run the judge"
            }}
          </button>
          <span v-if="evaluatingId === selectedId" class="tool-pending" role="status">
            The judge is reading the conversation; this can take several seconds.
          </span>
          <span v-else-if="quality.config?.judges.length === 0" class="empty">
            No judge is configured on the server.
          </span>
        </div>

        <p v-if="evaluations.length === 0" class="empty">
          The judge has not read this conversation yet. Run it to get an answer for each rule.
        </p>
        <div v-else class="evaluation">
          <select
            v-if="evaluations.length > 1"
            :value="evaluation?.id"
            aria-label="Evaluation"
            @change="evaluationId = ($event.target as HTMLSelectElement).value"
          >
            <option v-for="(item, index) in evaluations" :key="item.id" :value="item.id">
              {{ minute(item.judgedAt) }} · {{ judgeName(item.judge) }}
              {{ index === 0 ? "(latest)" : "" }}
            </option>
          </select>
          <p v-if="evaluation">
            <strong>
              {{ tally.broken }} broken · {{ tally.kept }} kept · {{ tally.notApplicable }} did not
              come up<template v-if="tally.undecided > 0"> · {{ tally.undecided }} undecided</template>
            </strong>
            <span class="version">
              · judged by {{ judgeName(evaluation.judge) }}, {{ minute(evaluation.judgedAt) }}
            </span>
            <span v-if="disagreements > 0" class="flag danger">
              {{ disagreements }} {{ disagreements === 1 ? "answer differs" : "answers differ" }}
              from the expected one
            </span>
          </p>
        </div>

        <p v-if="rows.length === 0" class="empty">
          No active golden rules yet.
        </p>
        <ul v-else class="verdict-list">
          <li
            v-for="row in shownRows"
            :key="row.id"
            class="verdict-block"
            :class="[
              row.comparison,
              {
                'has-evidence': evidenceOf(row).length > 0,
                active: activeRow?.id === row.id,
                pinned: pinnedId === row.id,
              },
            ]"
            @mouseenter="enter(row)"
            @mouseleave="leave(row)"
            @focusin="enter(row)"
            @focusout="leave(row, $event)"
            @click="clickRow(row, $event)"
          >
            <div class="verdict-head">
              <details v-if="row.rule" class="rule-title">
                <summary :title="row.rule.statement">{{ row.rule.title }}</summary>
                <p>{{ row.rule.statement }}</p>
                <p class="hint">Judge is asked: {{ row.rule.question }}</p>
                <template v-if="row.rule.examples">
                  <p class="hint">Keeps it: {{ row.rule.examples.kept }}</p>
                  <p class="hint">Breaks it: {{ row.rule.examples.broken }}</p>
                </template>
                <p class="version">
                  {{ row.rule.id }} · v{{ row.rule.version }} · {{ row.rule.status }}
                </p>
              </details>
              <span v-else class="sku rule-title">{{ row.id }}</span>
              <div class="answer" role="group" :aria-label="`Correct answer for ${row.rule?.title ?? row.id}`">
                <span class="answer-label">Correct</span>
                <div class="seg">
                  <button
                    v-for="outcome in OUTCOMES"
                    :key="outcome"
                    type="button"
                    :class="{
                      on: row.label?.label === outcome,
                      given: row.label?.source === 'by_construction',
                      bad: outcome === 'broken',
                    }"
                    :aria-pressed="row.label?.label === outcome"
                    @click="setLabel(row, outcome)"
                  >
                    {{ OUTCOME_LABELS[outcome] }}
                  </button>
                </div>
              </div>
            </div>

            <p class="judge-line">
              <span class="answer-label">Judge</span>
              <template v-if="row.verdict">
                <span class="verdict" :class="row.verdict.outcome">
                  {{ OUTCOME_LABELS[row.verdict.outcome] }}
                </span>
                <span class="version">{{ percent(row.verdict.probability) }}</span>
                <button
                  v-if="evidenceOf(row).length > 0"
                  type="button"
                  class="link evidence-link"
                  :aria-pressed="pinnedId === row.id"
                  :title="pinnedId === row.id ? 'Unpin these turns' : 'Keep these turns highlighted'"
                  @click="togglePin(row)"
                >
                  shows in {{ turnsText(evidenceOf(row)) }}
                </button>
                <span
                  v-if="row.rule && row.rule.version !== row.verdict.ruleVersion"
                  class="flag warn"
                >
                  judged v{{ row.verdict.ruleVersion }}
                </span>
              </template>
              <span v-else class="empty">not run</span>
              <span
                v-if="row.label?.source === 'by_construction'"
                class="flag"
                title="This sample conversation was written on purpose to keep or break this rule, so the correct answer is already filled in. Click another value if you disagree."
              >
                pre-filled for this sample
              </span>
              <span v-if="row.comparison === 'disagree'" class="flag danger">judge got it wrong</span>
              <span v-else-if="row.comparison === 'undecided'" class="flag warn">judge undecided</span>
              <span v-else-if="row.comparison === 'other_version'" class="flag warn">
                label is for v{{ row.label?.ruleVersion }}
              </span>
            </p>
            <template v-if="row.verdict?.reasoning">
              <details v-if="row.verdict.reasoning.length > LONG_REASONING" class="reasoning">
                <summary>Judge's reasoning</summary>
                <p class="text">{{ row.verdict.reasoning }}</p>
              </details>
              <p v-else class="reasoning text">{{ row.verdict.reasoning }}</p>
            </template>
          </li>
        </ul>
        <button v-if="quietCount > 0" type="button" class="link" @click="showQuiet = !showQuiet">
          {{
            showQuiet
              ? "Hide the rules that did not come up"
              : `Show ${quietCount} ${quietCount === 1 ? "rule" : "rules"} that did not come up in this conversation`
          }}
        </button>
        <p class="hint">
          “Correct” is yours to set: click kept, broken or n/a for a rule, and click it again to
          remove your answer. The Judge agreement tab compares the judge with these answers. Point at
          a rule, or click it to keep it, to see in the transcript the turns its verdict rests on.
        </p>
      </template>
    </section>
  </div>
</template>
