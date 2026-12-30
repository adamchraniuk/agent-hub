# evals

A measurement of an agent: its cases are played, the result is kept with what produced it, and it is compared with a baseline. [Northdesk](../../apps/northdesk-sales-assistant) and the [invoice assistant](../../apps/invoice-assistant) use it.

| Import | What it has |
|---|---|
| `evals` | the batch and its comparison: `tally`, `compareBatches`, `renderComparison`, `classify`, `marksOf`. No Node, so a page in a browser may use it |
| `evals/server` | `runEvaluation`, a whole command with files, and `hashText`, `stableJson`, `setHash`, `gitState` |

Northdesk keeps its batches in Postgres and takes only the comparison and the hashes. A new measurement needs a list of cases and a way to play one:

```ts
const evaluation: Evaluation<MyCase> = {
  name: "questions",                      // its folder
  title: "Understanding of questions",
  command: "bun run eval:questions",
  today: ["2026-11-20"],
  promptHash: hashText(SYSTEM),
  cases,                                  // { id, group, title, content, heldOut? }
  calls: () => 1,                         // the most model calls for one run of a case
  atOnce: 2,
  open: async () => ({ model: "claude-code:haiku", play, close }),
  summary: (batch, baseline) => "…",      // its own tables, as Markdown
};
const { values } = parseArgs({ options: { ...EVAL_OPTIONS, model: { type: "string" } } });
process.exitCode = await runEvaluation(evaluation, values, { root });
```

`play(case, attempt)` gives `{ passed, checks, detail }`. `passed` decides about a regression, and each check `{ id, expected, pass, mark?, actual? }` is counted apart. A `mark` says more than good or bad, such as "empty" or "silently wrong", and the comparison shows how it changed. `detail` is anything worth a look later. When the provider does not answer, `play` throws `NotRun`: the run then counts neither as good nor as bad. Any other error is a fault of the program, and the command ends with 2.

## Options of each command

| Option | What it does |
|---|---|
| `--group a,b`, `--case x,y` | only these cases, compared with the same ones of the baseline |
| `--repeat 3` | each case so many times |
| `--held-out` | only the cases that are left out otherwise, because nobody may improve the agent on them |
| `--set-baseline latest` (or the name of a run) | makes a finished run of all cases the baseline, without playing anything |

Before it starts, a command says how many calls of a model it will make at most. It ends with 1 after a regression and with 2 when it could not measure.

## Files

In the folder of the app:

| Path | In git | What it has |
|---|---|---|
| `evals/<name>/baseline.json`, `baseline.md` | yes | the counts of the baseline, and its report |
| `.local/evals/runs/<name>/<run>.json`, `.md` | no | the same for each run, with the comparison |
| `.local/evals/runs/<name>/<run>.jsonl` | no | each answer, written at once |

A check's `actual` gets into the baseline, so give it only made-up data. Everything else that a model said belongs in `detail`.

## The rule

A case is a **regression** when all of at least 2 runs failed and it passed in at least half of the baseline's runs. **Fixed** is the mirror case. When the runs disagree, or there is only one, it is **flaky**. With so few runs no statistics would tell two rates apart, so the rule asks for runs that agree. Where nothing is random (`deterministic`), one run is enough. A case that the model did not answer is **not run**.
