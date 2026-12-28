<script setup lang="ts">
import { computed } from "vue";
import type { AgreementRow } from "../../../../shared/types.ts";
import type { RuleClass, RuleComparison, RunComparison } from "../../../../api/src/eval/rulesTypes.ts";
import { minute, percent } from "../../format.ts";
import { judgeName, quality } from "../../quality.ts";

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
  regression: "regression",
  improved: "improved",
  unchanged: "unchanged",
  unstable: "unstable",
  not_compared: "not compared",
};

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
      <h2>Judge runs on the samples</h2>
      <p v-if="runs.length === 0" class="empty">
        No run is stored yet. Run <code>bun run eval:rules --set-baseline</code> to measure the judge on
        the sample conversations and keep that run as the baseline; later runs are compared with it.
      </p>
      <template v-else>
        <p v-if="comparisons.length === 0" class="hint">
          No comparison yet: a judge needs a baseline (<code>--set-baseline</code>) and a later run.
        </p>
        <article v-for="comparison in comparisons" :key="comparison.latestId" class="run-comparison">
          <header>
            <h3>
              {{ runOf(comparison.latestId) ? judgeName(runOf(comparison.latestId)!.meta.judge) : comparison.latestId }}
            </h3>
            <span class="version">
              latest {{ comparison.latestId }} against baseline {{ comparison.baselineId }}
            </span>
          </header>
          <p>
            <strong>{{ counts(comparison) }}</strong>
          </p>
          <p v-if="comparison.context.length > 0" class="hint notice">
            Settings differ from the baseline, so some change is expected:
            <template v-for="(change, index) in comparison.context" :key="change.setting">
              {{ index > 0 ? "; " : "" }}{{ change.setting }} {{ change.baseline }} → {{ change.latest }}
            </template>
          </p>
          <ul class="rule-runs">
            <li v-for="rule in ordered(comparison)" :key="rule.ruleId" :class="rule.class">
              <div class="rule-run-head">
                <span class="run-class" :class="rule.class">{{ CLASS_LABELS[rule.class] }}</span>
                <strong>{{ rules.get(rule.ruleId)?.title ?? rule.ruleId }}</strong>
                <span class="version">{{ rule.ruleId }}</span>
                <span v-if="rule.ruleTextChanged" class="flag warn">rule text changed</span>
              </div>
              <p class="run-numbers">
                <span>Agreement {{ share(rule.baseline) }} → {{ share(rule.latest) }}</span>
                <span>wrong {{ rule.baseline.wrong }} → {{ rule.latest.wrong }}</span>
                <span>undecided {{ rule.baseline.undecided }} → {{ rule.latest.undecided }}</span>
                <span v-if="rule.worse + rule.better > 0">
                  {{ rule.worse }} worse, {{ rule.better }} better (p {{ rule.pValue?.toFixed(3) }})
                </span>
                <span v-if="rule.latest.unstableShare !== null">
                  {{ percent(rule.latest.unstableShare) }} changed between repeats
                </span>
              </p>
              <details v-if="rule.changed.length > 0">
                <summary>
                  {{ rule.changed.length }}
                  {{ rule.changed.length === 1 ? "conversation" : "conversations" }} changed against the label
                </summary>
                <ul class="changed-list">
                  <li v-for="item in rule.changed" :key="item.conversationId">
                    <span class="sku">{{ item.conversationId }}</span> label {{ item.label }}: {{ item.baseline }} →
                    <span :class="item.direction === 'worse' ? 'tool-error' : 'done'">{{ item.latest }}</span>
                  </li>
                </ul>
              </details>
            </li>
          </ul>
        </article>

        <h3>Stored runs</h3>
        <ul class="run-list">
          <li v-for="run in runs" :key="run.meta.id">
            <div class="rule-run-head">
              <strong>{{ judgeName(run.meta.judge) }}</strong>
              <span v-if="run.isBaseline" class="flag ok">baseline</span>
              <span v-if="run.meta.stoppedBecause" class="flag danger">partial</span>
              <span class="version">{{ run.meta.id }}</span>
            </div>
            <p class="run-numbers">
              <span>{{ minute(run.meta.ranAt) }}</span>
              <span>
                commit {{ run.meta.commit ?? "–" }}<template v-if="run.meta.dirty"> (uncommitted changes)</template>
              </span>
              <span>{{ run.meta.questionsVersion }}</span>
              <span>threshold {{ run.meta.threshold }}</span>
              <span v-if="run.meta.chosenThreshold !== null && run.meta.chosenThreshold !== run.meta.threshold">
                dev sweep would choose {{ run.meta.chosenThreshold }}
              </span>
              <span>{{ run.meta.repeat }} {{ run.meta.repeat === 1 ? "answer" : "answers" }} per question</span>
              <span v-if="!run.meta.examples">without examples</span>
              <span>rules {{ run.meta.rulesHash }} · samples {{ run.meta.samplesHash }} ({{ run.meta.samples }})</span>
            </p>
            <p class="run-numbers">
              <strong>Agreement {{ rate(run.all) }}</strong>
              <span>{{ run.all.agreed }}/{{ run.all.compared }} on all samples</span>
              <span>test {{ rate(run.test) }}</span>
              <span>wrong {{ run.all.wrong }}</span>
              <span>undecided {{ run.all.undecided }}</span>
            </p>
          </li>
        </ul>
      </template>
    </section>

    <section class="panel">
      <h2>Judge agreement with your labels</h2>
      <p v-if="judges.length === 0" class="empty">
        Nothing to compare yet. Agreement needs conversations that have both a label on a rule and an
        evaluation of that rule: label some rules under Conversations, then run the judge.
      </p>
      <template v-else>
        <p class="hint">
          A verdict agrees when it equals the label for the same rule version. Uncertain and
          not-judged verdicts are counted as compared, never as agreed.
        </p>
        <div v-for="judge in judges" :key="judge.name" class="agreement">
          <h3>{{ judge.name }}</h3>
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Rule</th>
                  <th class="num">Compared</th>
                  <th class="num">Agreed</th>
                  <th class="num">Agreement</th>
                  <th class="num">Undecided</th>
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
                      older version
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
                  <td>All rules</td>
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
