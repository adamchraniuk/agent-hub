<script setup lang="ts">
import { say } from "language";
import { computed, ref } from "vue";
import type { ConversationDetail, GoldenRule, RuleLabel, RuleOutcome, RuleVerdict } from "../../../../shared/types.ts";
import { api } from "../../api.ts";
import { dateTime, percent } from "../../localFormat.ts";
import { attempt, judgeName, OUTCOME_LABELS, OUTCOME_TONES, OUTCOMES, quality } from "../../quality.ts";

const props = defineProps<{ detail: ConversationDetail; busy: boolean; judging: boolean; shown: number[] }>();
const emit = defineEmits<{ evaluate: [provider?: string]; changed: []; reveal: [turns: number[]] }>();
const evaluationId = defineModel<string>("evaluation");

type Comparison = "agree" | "disagree" | "undecided" | "other_version";
type Row = { id: string; rule?: GoldenRule; verdict?: RuleVerdict; label?: RuleLabel; comparison?: Comparison };

const provider = ref("");
const showsQuiet = ref(false);
const judges = computed(() => quality.config?.judges ?? []);
const evaluations = computed(() => [...props.detail.evaluations].sort((a, b) => b.judgedAt.localeCompare(a.judgedAt)));
const evaluation = computed(() => evaluations.value.find(({ id }) => id === evaluationId.value) ?? evaluations.value[0]);

function compare(verdict?: RuleVerdict, label?: RuleLabel): Comparison | undefined {
  if (!verdict || !label) return undefined;
  if (verdict.ruleVersion !== label.ruleVersion) return "other_version";
  if (verdict.outcome === "uncertain" || verdict.outcome === "not_judged") return "undecided";
  return verdict.outcome === label.label ? "agree" : "disagree";
}

const rows = computed<Row[]>(() => {
  const rules = new Map(quality.rules.map((rule) => [rule.id, rule]));
  const verdicts = new Map(evaluation.value?.verdicts.map((verdict) => [verdict.ruleId, verdict]));
  const labels = new Map(props.detail.labels.map((label) => [label.ruleId, label]));
  const active = quality.rules.filter(({ status }) => status === "active").map(({ id }) => id);
  return [...new Set([...active, ...verdicts.keys(), ...labels.keys()])].map((id) => {
    const [verdict, label] = [verdicts.get(id), labels.get(id)];
    return { id, rule: rules.get(id), verdict, label, comparison: compare(verdict, label) };
  });
});

// Most rules do not come up in a conversation, so those are folded and what was broken or kept is read first.
const QUIET = 4;
function attention({ verdict, label, comparison }: Row): number {
  const outcome = verdict?.outcome ?? label?.label;
  if (comparison === "disagree") return 0;
  if (outcome === "broken") return 1;
  if (outcome === "uncertain" || outcome === "not_judged") return 2;
  return outcome === "not_applicable" ? QUIET : 3;
}
const ordered = computed(() => [...rows.value].sort((a, b) => attention(a) - attention(b)));
const quiet = computed(() => ordered.value.filter((row) => attention(row) === QUIET).length);
const visible = computed(() => (showsQuiet.value ? ordered.value : ordered.value.filter((row) => attention(row) < QUIET)));
const disagreements = computed(() => rows.value.filter(({ comparison }) => comparison === "disagree").length);
const tally = computed(() => {
  const count = (...outcomes: RuleVerdict["outcome"][]) => evaluation.value?.verdicts.filter(({ outcome }) => outcomes.includes(outcome)).length ?? 0;
  return { broken: count("broken"), kept: count("kept"), undecided: count("uncertain", "not_judged") };
});

function setLabel(row: Row, value: RuleOutcome) {
  // A click on the chosen answer takes back only a person's own one; on the ready answer of a sample it confirms it.
  const clears = row.label?.source === "reviewer" && row.label.label === value;
  return attempt(async () => {
    await api.quality.label(props.detail.conversation.id, row.id, clears ? null : value);
    emit("changed");
  });
}

const evidence = (row: Row) => row.verdict?.evidenceTurns ?? [];
const isShown = (row: Row) => evidence(row).length > 0 && evidence(row).join() === props.shown.join();
</script>

<template>
  <section class="verdicts" :aria-label="say('Oceny sędziego', 'Judge\'s verdicts')">
    <div class="row">
      <select v-if="judges.length > 1" v-model="provider" class="judge" :aria-label="say('Sędzia', 'Judge')" :disabled="busy">
        <option value="">{{ say("Domyślny sędzia", "Default judge") }}</option>
        <option v-for="judge in judges" :key="judge.provider" :value="judge.provider">{{ judgeName(judge) }}</option>
      </select>
      <button type="button" :class="{ main: evaluations.length === 0 }" :disabled="busy || judges.length === 0" @click="emit('evaluate', provider || undefined)">
        {{ evaluations.length ? say("Uruchom sędziego ponownie", "Run the judge again") : say("Uruchom sędziego", "Run the judge") }}
      </button>
      <span v-if="judging" class="waits" role="status">{{ say("Sędzia czyta rozmowę…", "The judge is reading the conversation…") }}</span>
      <small v-else-if="quality.config && judges.length === 0">{{ say("Na serwerze nie ustawiono sędziego.", "No judge is configured on the server.") }}</small>
    </div>

    <div v-if="evaluation" class="sum">
      <p>
        <b>{{ say(`Złamane: ${tally.broken}, dotrzymane: ${tally.kept}`, `Broken: ${tally.broken}, kept: ${tally.kept}`) }}<template v-if="tally.undecided">{{ say(`, niepewne: ${tally.undecided}`, `, uncertain: ${tally.undecided}`) }}</template></b>
        <span v-if="disagreements" class="tag bad">{{ say(`pomyłki sędziego: ${disagreements}`, `judge's mistakes: ${disagreements}`) }}</span>
      </p>
      <select v-if="evaluations.length > 1" :value="evaluation.id" :aria-label="say('Która ocena', 'Which evaluation')" @change="evaluationId = ($event.target as HTMLSelectElement).value">
        <option v-for="item in evaluations" :key="item.id" :value="item.id">{{ dateTime(item.judgedAt) }}, {{ judgeName(item.judge) }}</option>
      </select>
      <small v-else>{{ judgeName(evaluation.judge) }}, {{ dateTime(evaluation.judgedAt) }}</small>
    </div>
    <p v-else class="quiet">{{ say("Sędzia nie czytał jeszcze tej rozmowy.", "The judge has not read this conversation yet.") }}</p>

    <p v-if="rows.length === 0" class="quiet">{{ say("Nie ma jeszcze aktywnych złotych zasad.", "No active golden rules yet.") }}</p>
    <ul>
      <li v-for="row in visible" :key="row.id" :class="{ wrong: row.comparison === 'disagree' }">
        <details class="rule">
          <summary>{{ row.rule?.title ?? row.id }}</summary>
          <div v-if="row.rule">
            <p>{{ row.rule.statement }}</p>
            <p>{{ say("Pytanie do sędziego:", "The judge is asked:") }} {{ row.rule.question }}</p>
            <small>{{ row.rule.id }}, {{ say(`wersja ${row.rule.version}`, `version ${row.rule.version}`) }}</small>
          </div>
        </details>
        <div class="says">
          <span class="who">{{ say("Sędzia", "Judge") }}</span>
          <template v-if="row.verdict">
            <span class="tag" :class="OUTCOME_TONES[row.verdict.outcome]">{{ OUTCOME_LABELS[row.verdict.outcome] }}</span>
            <small>{{ say(`pewność ${percent(row.verdict.probability)}`, `${percent(row.verdict.probability)} sure`) }}</small>
            <button v-if="evidence(row).length" type="button" class="txt" :aria-pressed="isShown(row)" @click="emit('reveal', isShown(row) ? [] : evidence(row))">
              {{ evidence(row).length === 1 ? say(`wypowiedź ${evidence(row)[0]}`, `turn ${evidence(row)[0]}`) : say(`wypowiedzi ${evidence(row).join(", ")}`, `turns ${evidence(row).join(", ")}`) }}
            </button>
            <small v-if="row.rule && row.rule.version !== row.verdict.ruleVersion">{{ say(`dla starszej wersji ${row.verdict.ruleVersion}`, `for the older version ${row.verdict.ruleVersion}`) }}</small>
          </template>
          <small v-else>{{ say("jeszcze nie ocenił", "has not judged yet") }}</small>
        </div>
        <p v-if="row.verdict?.reasoning" class="reasoning">{{ row.verdict.reasoning }}</p>
        <div class="says">
          <span class="who">{{ say("Poprawnie", "Correct") }}</span>
          <span class="seg" role="group" :aria-label="say(`Poprawna odpowiedź: ${row.rule?.title ?? row.id}`, `Correct answer: ${row.rule?.title ?? row.id}`)">
            <button v-for="outcome in OUTCOMES" :key="outcome" type="button" :aria-pressed="row.label?.label === outcome" @click="setLabel(row, outcome)">{{ OUTCOME_LABELS[outcome] }}</button>
          </span>
          <small v-if="row.label?.source === 'by_construction'">{{ say("wpisane w przykładzie", "given by the sample") }}</small>
          <small v-if="row.comparison === 'other_version'">{{ say(`dla starszej wersji ${row.label?.ruleVersion}`, `for the older version ${row.label?.ruleVersion}`) }}</small>
        </div>
      </li>
    </ul>
    <button v-if="quiet" type="button" class="txt" @click="showsQuiet = !showsQuiet">
      {{ showsQuiet ? say("Ukryj zasady, które nie dotyczą rozmowy", "Hide the rules that did not come up") : say(`Pokaż zasady, które nie dotyczą rozmowy: ${quiet}`, `Show the rules that did not come up: ${quiet}`) }}
    </button>
  </section>
</template>

<style scoped>
.verdicts > * + * { margin-top: 14px; }
.judge { width: auto; }
.sum { display: grid; gap: 4px; }
.sum p { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; }
li { display: grid; gap: 6px; padding: 12px 0; border-top: 1px solid var(--line); }
li.wrong { margin-inline: -12px; padding-inline: 12px; background: var(--bad-bg); border-radius: var(--r2); border-color: transparent; }
.rule summary { cursor: pointer; font-weight: 600; min-height: 26px; }
.rule div { display: grid; gap: 6px; padding: 4px 0 8px; font-size: var(--t2); }
.says { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
.who { width: 74px; font-size: var(--t2); color: var(--soft); }
.reasoning { font-size: var(--t2); color: var(--soft); overflow-wrap: anywhere; }
.seg button { min-height: var(--ctl-s); padding: 0 10px; font-size: var(--t2); }
.wrong .seg button:not([aria-pressed=true]) { background: transparent; }
</style>
