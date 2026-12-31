<script setup lang="ts">
import { say } from "language";
import { computed } from "vue";
import type { AgreementRow } from "../../../../shared/types.ts";
import type { RuleClass, RuleComparison, RunComparison } from "../../../../api/src/eval/rulesTypes.ts";
import { dateTime, percent } from "../../localFormat.ts";
import { judgeName, OUTCOME_LABELS, quality } from "../../quality.ts";

const rules = computed(() => new Map(quality.rules.map((rule) => [rule.id, rule])));

const judges = computed(() => {
  const groups = new Map<string, AgreementRow[]>();
  for (const row of quality.agreement) {
    const name = judgeName(row.judge);
    groups.set(name, [...(groups.get(name) ?? []), row]);
  }
  return [...groups].map(([name, rows]) => ({
    name,
    rows,
    total: rows.reduce(
      (sum, row) => ({
        compared: sum.compared + row.compared,
        agreed: sum.agreed + row.agreed,
        undecided: sum.undecided + row.undecided,
      }),
      { compared: 0, agreed: 0, undecided: 0 },
    ),
  }));
});

function rate(row: { compared: number; agreed: number }): string {
  return percent(row.compared > 0 ? row.agreed / row.compared : null);
}

const runs = computed(() => quality.judgeRuns?.runs ?? []);
const comparisons = computed(() => quality.judgeRuns?.comparisons ?? []);

const CLASS_LABELS: Record<RuleClass, string> = {
  regression: say("regresja", "regression"),
  improved: say("poprawa", "improved"),
  unchanged: say("bez zmian", "unchanged"),
  unstable: say("niestabilne", "unstable"),
  not_compared: say("nieporównane", "not compared"),
};

const CLASS_TONES: Record<RuleClass, string> = { regression: "bad", improved: "ok", unchanged: "", unstable: "warn", not_compared: "" };

const outcome = (value: string) => OUTCOME_LABELS[value as keyof typeof OUTCOME_LABELS] ?? value;

const SETTING_WORDS: Record<string, string> = {
  "questions version": "wersja pytań",
  "judge prompt": "prompt sędziego",
  "judge provider": "dostawca sędziego",
  "judge model": "model sędziego",
  threshold: "próg",
  "rule examples": "przykłady do zasad",
  "sample conversations and labels": "przykładowe rozmowy i etykiety",
  "not recorded": "nie zapisano",
  shown: "pokazane",
  "left out": "pominięte",
};
const settingWord = (word: string) => say(SETTING_WORDS[word] ?? word, word);

// Regressions first, then what needs a second look, so the list reads from the top.
const CLASS_ORDER: RuleClass[] = ["regression", "unstable", "improved", "not_compared", "unchanged"];

function ordered(comparison: RunComparison): RuleComparison[] {
  return [...comparison.rules].sort(
    (a, b) => CLASS_ORDER.indexOf(a.class) - CLASS_ORDER.indexOf(b.class) || a.ruleId.localeCompare(b.ruleId),
  );
}

function counts(comparison: RunComparison): string {
  const parts = CLASS_ORDER.flatMap((name) => {
    const count = comparison.rules.filter((rule) => rule.class === name).length;
    return count > 0 ? [`${count} ${CLASS_LABELS[name]}`] : [];
  });
  return parts.join(", ");
}

function runOf(id: string) {
  return runs.value.find((run) => run.meta.id === id);
}

function share(side: { agreed: number; compared: number; interval: { low: number; high: number } | null }): string {
  const range = side.interval ? ` (${percent(side.interval.low)}–${percent(side.interval.high)})` : "";
  return `${side.agreed}/${side.compared} ${rate(side)}${range}`;
}
</script>

<template>
  <div class="agreement">
    <section>
      <h2>{{ say("Na Twoich odpowiedziach", "On your answers") }}</h2>
      <p class="quiet">{{ say("Jak często sędzia odpowiada tak jak Ty, gdy oceniacie tę samą wersję zasady. Oceny niepewne nie liczą się jako zgodne. Niska zgodność zwykle znaczy, że treść zasady jest niejasna.", "How often the judge answers as you do for the same version of a rule. Uncertain verdicts do not count as agreed. Low agreement usually means that the wording of the rule is unclear.") }}</p>
      <p v-if="judges.length === 0">{{ say("Nie ma jeszcze czego porównać: zaznacz poprawne odpowiedzi w Rozmowach i uruchom tam sędziego.", "Nothing to compare yet: mark correct answers in Conversations and run the judge there.") }}</p>
      <div v-for="judge in judges" :key="judge.name" class="table">
        <h3>{{ judge.name }}: {{ rate(judge.total) }}</h3>
        <table class="lines">
          <thead>
            <tr>
              <th>{{ say("Zasada", "Rule") }}</th>
              <th>{{ say("Zgodność", "Agreement") }}</th>
              <th>{{ say("Zgodne z porównanych", "Agreed of compared") }}</th>
              <th>{{ say("Niepewne", "Uncertain") }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in judge.rows" :key="`${row.ruleId}@${row.ruleVersion}`">
              <td>
                {{ rules.get(row.ruleId)?.title ?? row.ruleId }}
                <small v-if="rules.get(row.ruleId) && rules.get(row.ruleId)?.version !== row.ruleVersion">{{ say(`starsza wersja ${row.ruleVersion}`, `older version ${row.ruleVersion}`) }}</small>
              </td>
              <td class="num"><b>{{ rate(row) }}</b></td>
              <td class="num">{{ row.agreed }} / {{ row.compared }}</td>
              <td class="num">{{ row.undecided }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section>
      <h2>{{ say("Na przykładowych rozmowach", "On the sample conversations") }}</h2>
      <p class="quiet">{{ say("Każde uruchomienie sędziego na przykładach porównujemy z bazowym, czyli tym, któremu ufasz.", "Each run of the judge on the samples is compared with the baseline: the run you trust.") }}</p>
      <p v-if="runs.length === 0">{{ say("Nie ma jeszcze żadnego. Pierwsze zapisuje polecenie", "None yet. The first one is stored by") }} <code>bun run eval:rules --set-baseline</code>.</p>
      <p v-else-if="comparisons.length === 0">{{ say("Nie ma jeszcze czego porównać: potrzebne jest uruchomienie bazowe", "Nothing to compare yet: it takes a baseline run") }} (<code>--set-baseline</code>) {{ say("i późniejsze.", "and a later one.") }}</p>
      <article v-for="comparison in comparisons" :key="comparison.latestId">
        <h3>{{ runOf(comparison.latestId) ? judgeName(runOf(comparison.latestId)!.meta.judge) : comparison.latestId }}: {{ counts(comparison) }}</h3>
        <small>{{ say(`${comparison.latestId} wobec bazowego ${comparison.baselineId}`, `${comparison.latestId} against the baseline ${comparison.baselineId}`) }}</small>
        <p v-if="comparison.context.length" class="issue">
          {{ say("Ustawienia są inne niż w bazowym, więc część zmian jest spodziewana:", "The settings differ from the baseline, so some change is expected:") }}
          {{ comparison.context.map((change) => `${settingWord(change.setting)} ${settingWord(change.baseline)} → ${settingWord(change.latest)}`).join("; ") }}
        </p>
        <ul>
          <li v-for="rule in ordered(comparison)" :key="rule.ruleId">
            <p><span class="tag" :class="CLASS_TONES[rule.class]">{{ CLASS_LABELS[rule.class] }}</span> <b>{{ rules.get(rule.ruleId)?.title ?? rule.ruleId }}</b></p>
            <p class="quiet">
              {{ say(`Zgodność ${share(rule.baseline)} → ${share(rule.latest)}, błędne ${rule.baseline.wrong} → ${rule.latest.wrong}, niepewne ${rule.baseline.undecided} → ${rule.latest.undecided}`, `Agreement ${share(rule.baseline)} → ${share(rule.latest)}, wrong ${rule.baseline.wrong} → ${rule.latest.wrong}, uncertain ${rule.baseline.undecided} → ${rule.latest.undecided}`) }}<template v-if="rule.worse + rule.better > 0">{{ say(`, gorzej: ${rule.worse}, lepiej: ${rule.better} (p ${rule.pValue?.toFixed(3)})`, `, ${rule.worse} worse, ${rule.better} better (p ${rule.pValue?.toFixed(3)})`) }}</template><template v-if="rule.latest.unstableShare !== null">{{ say(`, ${percent(rule.latest.unstableShare)} zmieniło się między powtórzeniami`, `, ${percent(rule.latest.unstableShare)} changed between repeats`) }}</template><template v-if="rule.ruleTextChanged">{{ say(", zmieniono treść zasady", ", the rule was reworded") }}</template>
            </p>
            <details v-if="rule.changed.length" class="more">
              <summary>{{ say(`Rozmowy z inną oceną: ${rule.changed.length}`, `Conversations with another verdict: ${rule.changed.length}`) }}</summary>
              <ul class="changed">
                <li v-for="item in rule.changed" :key="item.conversationId">
                  {{ item.conversationId }}: {{ outcome(item.baseline) }} → <b :class="item.direction">{{ outcome(item.latest) }}</b>, {{ say("poprawnie", "correct") }}: {{ outcome(item.label) }}
                </li>
              </ul>
            </details>
          </li>
        </ul>
      </article>
      <details v-if="runs.length" class="more">
        <summary>{{ say(`Zapisane uruchomienia: ${runs.length}`, `Stored runs: ${runs.length}`) }}</summary>
        <ul>
          <li v-for="run in runs" :key="run.meta.id">
            <p>
              <b>{{ judgeName(run.meta.judge) }}</b>, {{ dateTime(run.meta.ranAt) }}
              <span v-if="run.isBaseline" class="tag ok">{{ say("bazowe", "baseline") }}</span>
              <span v-if="run.meta.stoppedBecause" class="tag bad">{{ say("przerwane", "partial") }}</span>
            </p>
            <p>{{ say(`Zgodność ${rate(run.all)} (${run.all.agreed}/${run.all.compared}), na zbiorze testowym ${rate(run.test)}, błędne ${run.all.wrong}, niepewne ${run.all.undecided}`, `Agreement ${rate(run.all)} (${run.all.agreed}/${run.all.compared}), on the test set ${rate(run.test)}, wrong ${run.all.wrong}, uncertain ${run.all.undecided}`) }}</p>
            <small>
              {{ run.meta.id }}, commit {{ run.meta.commit ?? "–" }}{{ run.meta.dirty ? say(" (z niezapisanymi zmianami)", " (with uncommitted changes)") : "" }}, {{ run.meta.questionsVersion }},
              {{ say(`próg ${run.meta.threshold}`, `threshold ${run.meta.threshold}`) }}{{ run.meta.chosenThreshold !== null && run.meta.chosenThreshold !== run.meta.threshold ? say(` (zbiór dev wskazuje ${run.meta.chosenThreshold})`, ` (the dev set would choose ${run.meta.chosenThreshold})`) : "" }},
              {{ say(`odpowiedzi na pytanie: ${run.meta.repeat}`, `answers per question: ${run.meta.repeat}`) }}{{ run.meta.examples ? "" : say(", bez przykładów", ", without examples") }},
              {{ say(`zasady ${run.meta.rulesHash}, przykłady ${run.meta.samplesHash} (${run.meta.samples})`, `rules ${run.meta.rulesHash}, samples ${run.meta.samplesHash} (${run.meta.samples})`) }}
            </small>
          </li>
        </ul>
      </details>
    </section>
  </div>
</template>

<style scoped>
.agreement { flex: 1; min-height: 0; overflow: auto; }
section { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; max-width: 980px; margin: 0 auto; padding: 24px 16px; overflow-wrap: anywhere; }
section + section { border-top: 1px solid var(--line); }
h2 { font-size: var(--t5); }
h3 { font-size: var(--t3); }
section > p { max-width: 70ch; }
.table { overflow-x: auto; }
article, article li { display: grid; gap: 6px; }
li { padding: 10px 0; border-top: 1px solid var(--line); }
.changed li { display: block; padding: 4px 0; border: 0; font-size: var(--t2); }
.worse { color: var(--bad); }
.better { color: var(--ok); }
</style>
