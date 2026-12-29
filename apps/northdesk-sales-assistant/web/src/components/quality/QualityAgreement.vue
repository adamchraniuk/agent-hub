<script setup lang="ts">
import { say } from "language";
import { computed } from "vue";
import type { AgreementRow } from "../../../../shared/types.ts";
import type { RuleClass, RuleComparison, RunComparison } from "../../../../api/src/eval/rulesTypes.ts";
import { minute } from "../../format.ts";
import { percent } from "../../localFormat.ts";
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
  return parts.join(" · ");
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
  <div class="agreement-area">
    <section class="panel">
      <h2>{{ say("Przebiegi sędziego na przykładach", "Judge runs on the samples") }}</h2>
      <p v-if="runs.length === 0" class="empty">
        {{ say("Nie ma jeszcze zapisanego przebiegu. Uruchom", "No run is stored yet. Run") }} <code>bun run eval:rules --set-baseline</code>{{
          say(
            ", aby sprawdzić sędziego na przykładowych rozmowach i zachować ten przebieg jako bazowy; kolejne będą z nim porównywane.",
            " to measure the judge on the sample conversations and keep that run as the baseline; later runs are compared with it.",
          )
        }}
      </p>
      <template v-else>
        <p v-if="comparisons.length === 0" class="hint">
          {{ say("Nie ma jeszcze porównania: sędzia potrzebuje przebiegu bazowego", "No comparison yet: a judge needs a baseline") }} (<code>--set-baseline</code>) {{ say("i późniejszego.", "and a later run.") }}
        </p>
        <article v-for="comparison in comparisons" :key="comparison.latestId" class="run-comparison">
          <header>
            <h3>
              {{ runOf(comparison.latestId) ? judgeName(runOf(comparison.latestId)!.meta.judge) : comparison.latestId }}
            </h3>
            <span class="version">
              {{ say(`najnowszy ${comparison.latestId} wobec bazowego ${comparison.baselineId}`, `latest ${comparison.latestId} against baseline ${comparison.baselineId}`) }}
            </span>
          </header>
          <p>
            <strong>{{ counts(comparison) }}</strong>
          </p>
          <p v-if="comparison.context.length > 0" class="hint notice">
            {{ say("Ustawienia różnią się od bazowych, więc pewne zmiany są spodziewane:", "Settings differ from the baseline, so some change is expected:") }}
            <template v-for="(change, index) in comparison.context" :key="change.setting">
              {{ index > 0 ? "; " : "" }}{{ settingWord(change.setting) }} {{ settingWord(change.baseline) }} → {{ settingWord(change.latest) }}
            </template>
          </p>
          <ul class="rule-runs">
            <li v-for="rule in ordered(comparison)" :key="rule.ruleId" :class="rule.class">
              <div class="rule-run-head">
                <span class="run-class" :class="rule.class">{{ CLASS_LABELS[rule.class] }}</span>
                <strong>{{ rules.get(rule.ruleId)?.title ?? rule.ruleId }}</strong>
                <span class="version">{{ rule.ruleId }}</span>
                <span v-if="rule.ruleTextChanged" class="flag warn">{{ say("zmieniono treść zasady", "rule text changed") }}</span>
              </div>
              <p class="run-numbers">
                <span>{{ say(`Zgodność ${share(rule.baseline)} → ${share(rule.latest)}`, `Agreement ${share(rule.baseline)} → ${share(rule.latest)}`) }}</span>
                <span>{{ say(`błędne ${rule.baseline.wrong} → ${rule.latest.wrong}`, `wrong ${rule.baseline.wrong} → ${rule.latest.wrong}`) }}</span>
                <span>{{ say(`nierozstrzygnięte ${rule.baseline.undecided} → ${rule.latest.undecided}`, `undecided ${rule.baseline.undecided} → ${rule.latest.undecided}`) }}</span>
                <span v-if="rule.worse + rule.better > 0">
                  {{ say(`gorzej: ${rule.worse}, lepiej: ${rule.better} (p ${rule.pValue?.toFixed(3)})`, `${rule.worse} worse, ${rule.better} better (p ${rule.pValue?.toFixed(3)})`) }}
                </span>
                <span v-if="rule.latest.unstableShare !== null">
                  {{ say(`${percent(rule.latest.unstableShare)} zmieniło się między powtórzeniami`, `${percent(rule.latest.unstableShare)} changed between repeats`) }}
                </span>
              </p>
              <details v-if="rule.changed.length > 0">
                <summary>
                  {{
                    say(
                      `Rozmowy, w których ocena zmieniła się wobec etykiety: ${rule.changed.length}`,
                      `${rule.changed.length} ${rule.changed.length === 1 ? "conversation" : "conversations"} changed against the label`,
                    )
                  }}
                </summary>
                <ul class="changed-list">
                  <li v-for="item in rule.changed" :key="item.conversationId">
                    <span class="sku">{{ item.conversationId }}</span> {{ say("etykieta", "label") }} {{ outcome(item.label) }}: {{ outcome(item.baseline) }} →
                    <span :class="item.direction === 'worse' ? 'tool-error' : 'done'">{{ outcome(item.latest) }}</span>
                  </li>
                </ul>
              </details>
            </li>
          </ul>
        </article>

        <h3>{{ say("Zapisane przebiegi", "Stored runs") }}</h3>
        <ul class="run-list">
          <li v-for="run in runs" :key="run.meta.id">
            <div class="rule-run-head">
              <strong>{{ judgeName(run.meta.judge) }}</strong>
              <span v-if="run.isBaseline" class="flag ok">{{ say("bazowy", "baseline") }}</span>
              <span v-if="run.meta.stoppedBecause" class="flag danger">{{ say("częściowy", "partial") }}</span>
              <span class="version">{{ run.meta.id }}</span>
            </div>
            <p class="run-numbers">
              <span>{{ minute(run.meta.ranAt) }}</span>
              <span>
                commit {{ run.meta.commit ?? "–" }}<template v-if="run.meta.dirty"> {{ say("(niezapisane zmiany)", "(uncommitted changes)") }}</template>
              </span>
              <span>{{ run.meta.questionsVersion }}</span>
              <span>{{ say(`próg ${run.meta.threshold}`, `threshold ${run.meta.threshold}`) }}</span>
              <span v-if="run.meta.chosenThreshold !== null && run.meta.chosenThreshold !== run.meta.threshold">
                {{ say(`zbiór dev wskazuje ${run.meta.chosenThreshold}`, `dev sweep would choose ${run.meta.chosenThreshold}`) }}
              </span>
              <span>{{ say(`odpowiedzi na pytanie: ${run.meta.repeat}`, `${run.meta.repeat} ${run.meta.repeat === 1 ? "answer" : "answers"} per question`) }}</span>
              <span v-if="!run.meta.examples">{{ say("bez przykładów", "without examples") }}</span>
              <span>{{ say(`zasady ${run.meta.rulesHash} · przykłady ${run.meta.samplesHash} (${run.meta.samples})`, `rules ${run.meta.rulesHash} · samples ${run.meta.samplesHash} (${run.meta.samples})`) }}</span>
            </p>
            <p class="run-numbers">
              <strong>{{ say(`Zgodność ${rate(run.all)}`, `Agreement ${rate(run.all)}`) }}</strong>
              <span>{{ say(`${run.all.agreed}/${run.all.compared} na wszystkich przykładach`, `${run.all.agreed}/${run.all.compared} on all samples`) }}</span>
              <span>test {{ rate(run.test) }}</span>
              <span>{{ say(`błędne ${run.all.wrong}`, `wrong ${run.all.wrong}`) }}</span>
              <span>{{ say(`nierozstrzygnięte ${run.all.undecided}`, `undecided ${run.all.undecided}`) }}</span>
            </p>
          </li>
        </ul>
      </template>
    </section>

    <section class="panel">
      <h2>{{ say("Zgodność sędziego z Twoimi etykietami", "Judge agreement with your labels") }}</h2>
      <p v-if="judges.length === 0" class="empty">
        {{ say("Nie ma jeszcze czego porównać. Potrzebne są rozmowy, w których zasada ma i etykietę, i ocenę: oznacz kilka zasad w karcie Rozmowy, a potem uruchom sędziego.", "Nothing to compare yet. Agreement needs conversations that have both a label on a rule and an evaluation of that rule: label some rules under Conversations, then run the judge.") }}
      </p>
      <template v-else>
        <p class="hint">
          {{ say("Ocena jest zgodna, gdy jest taka sama jak etykieta dla tej samej wersji zasady. Oceny niepewne i brak oceny liczą się jako porównane, nigdy jako zgodne.", "A verdict agrees when it equals the label for the same rule version. Uncertain and not-judged verdicts are counted as compared, never as agreed.") }}
        </p>
        <div v-for="judge in judges" :key="judge.name" class="agreement">
          <h3>{{ judge.name }}</h3>
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{{ say("Zasada", "Rule") }}</th>
                  <th class="num">{{ say("Porównane", "Compared") }}</th>
                  <th class="num">{{ say("Zgodne", "Agreed") }}</th>
                  <th class="num">{{ say("Zgodność", "Agreement") }}</th>
                  <th class="num">{{ say("Nierozstrzygnięte", "Undecided") }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in judge.rows" :key="`${row.ruleId}@${row.ruleVersion}`">
                  <td>
                    {{ rules.get(row.ruleId)?.title ?? row.ruleId }}
                    <span class="version">{{ row.ruleId }} · v{{ row.ruleVersion }}</span>
                    <span
                      v-if="rules.get(row.ruleId) && rules.get(row.ruleId)?.version !== row.ruleVersion"
                      class="flag warn"
                    >
                      {{ say("starsza wersja", "older version") }}
                    </span>
                  </td>
                  <td class="num">{{ row.compared }}</td>
                  <td class="num">{{ row.agreed }}</td>
                  <td class="num"><strong>{{ rate(row) }}</strong></td>
                  <td class="num">{{ row.undecided }}</td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <td>{{ say("Wszystkie zasady", "All rules") }}</td>
                  <td class="num">{{ judge.total.compared }}</td>
                  <td class="num">{{ judge.total.agreed }}</td>
                  <td class="num">{{ rate(judge.total) }}</td>
                  <td class="num">{{ judge.total.undecided }}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </template>
    </section>
  </div>
</template>
