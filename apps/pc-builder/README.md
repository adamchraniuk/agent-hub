# pc-builder

An agent that helps a private person choose the parts of a desktop computer. You write in plain Polish or English what the computer is for and how much you can spend. You get two complete builds, the reasons, and a check that the parts fit together.

This is a proof of concept that runs on your own computer.

## What is interesting here

- **The model chooses, code checks.** The model returns part ids only. Sockets, sizes, watts, plugs, the sum and the budget are calculated in code, so the model cannot invent a price or a specification.
- **Unknown is never "fits".** A missing value gives the result "to check", with the reason.
- **You see the price of a change before you make it.** Each part you could take instead says how much more or less it costs, and whether it fits or which rule it breaks.
- **What if the budget were another one.** A slider shows the build for every amount, with as few changed parts as possible, on an assembly drawing. Code counts it, no model is asked, and it also says when more money buys nothing better for your use.
- **Your decisions stay.** Swap a part and the agent changes the rest around it.
- **You can watch it work.** The architecture page replays your last run step by step: which code ran, when the model was asked, what the checks said.
- **An honest no.** When the budget is too small, the app shows the cheapest build that works and how much is missing.

![Two builds for a 1440p gaming computer, side by side](docs/images/builds.png)

![The parts of one build, with other graphics cards to choose from](docs/images/parts.png)

![Another budget on the assembly drawing: changed parts, what you gain and the old parts crossed out](docs/images/budget.png)

| Architecture: what is connected, and a replay of your last run | Quality: results of the evaluation |
|---|---|
| ![Architecture](docs/images/architecture.png) | ![Quality](docs/images/quality.png) |

The pictures of the builds come from the built-in test model (`fake:demo`).

Latest evaluation: [16 descriptions on Claude Haiku](evals/results.md), one run each. It checks rules and budget, not whether an expert would choose the same parts.

## Run

You need [Bun](https://bun.sh).

In this folder:

```sh
bun install
cp .env.example .env   # choose a model, see below
bun run dev            # http://127.0.0.1:3030
```

The page needs an account of the [system's login](../auth), which runs beside it and keeps the accounts in the shared database: `bun run --cwd ../.. database` and `bun run --cwd ../auth start`, each in its own terminal. Its README says how to make the first account.

| Option | `MODEL` | What you need |
|---|---|---|
| Your Claude subscription | `claude-code:haiku` (or `sonnet`, `opus`) | [Claude Code](https://code.claude.com) installed and logged in; no API key |
| Anthropic | `anthropic:claude-haiku-5-5` | `ANTHROPIC_API_KEY` |
| Google | `google:<model id>` | `GOOGLE_GENERATIVE_AI_API_KEY` |
| OpenAI | `openai:<model id>` | `OPENAI_API_KEY` |
| xAI | `xai:<model id>` | `XAI_API_KEY` |
| No model | `fake:demo` | nothing; answers come from saved rules |

The subscription option is for your own local use and counts towards your plan's limits. An app that serves other people needs an API key. The setting comes from [agent-models](../../packages/agent-models), shared with the other apps of this repository.

## Prices and specifications

- **The prices in this repository are samples:** rounded, and not kept up to date. `bun run prices` replaces them on your computer with estimates for the latest week: typical prices in US shops, converted at the National Bank of Poland rate with Polish VAT added. A running app picks them up without a restart. A Polish shop can charge a different price.
- **Prices from Polish shops** you add yourself: each part has a link to a Ceneo search and a field for the price you found. Your prices replace the estimates in the sum, the budget and the next proposals. The app itself reads nothing from shops.
- **Cooler prices** were read by hand from Polish shops and are not refreshed.
- **Specifications** were read from manufacturers' pages, or from a shop listing when the manufacturer's page could not be read. Each part links to its source. A value that was not found is left empty. Check the important ones before you buy. Where sources disagree, the lower value is used.
- **Performance grades** (1 to 5) are our own judgement, not a measurement.

Sources and licences: [NOTICE.md](NOTICE.md).

## Privacy

- The server saves nothing that you write. Your description and builds stay in the browser tab until you close it or press "Zacznij od nowa" ("Start again"), which asks first.
- Prices that you type stay in this browser until you remove them, separately for each account. They go to the local server and, as part prices, to the model.
- The record of a run for the architecture page has no text of yours and stays in the tab.
- The description goes to the model provider that you chose, and to nobody else. Do not write personal data in it.
- The app has no analytics and loads nothing from other websites.
- It listens only on this computer and answers only people with an account. Do not put it on the internet as it is. See [SECURITY.md](SECURITY.md).

## Screen

- **Needs first, then builds.** When the builds are there, the description and the needs fold to one line. "Zmień potrzeby" ("Change the needs") opens them again.
- **Two views of the builds:** "Porównaj" ("Compare") has a row for each part and a column for each build. "Zmień części" ("Change parts") has the drawing of one build and the slider of budgets from [pc-drawing](../../packages/pc-drawing), and under them its parts with the numbers from the drawing, the sum, the rules, the request to the agent and the shopping list.
- **The look** comes from [ui](../../packages/ui), in a light and a dark mode. The mode, the language and the account are in the menu with your name.

## Another budget

`src/lib/budgets.ts` starts from your own build and goes up and down from it, one amount after another. Parts that you have or chose never change. A build is offered only when it breaks no rule that yours does not, costs no more than the amount, and, for more money, is better for the use without being worse at anything that counts. What counts, and how much is enough, is in `skills/*/worth.json`: a card of the highest grade is wasted in 1080p. These limits are our own judgement, like the grades, and that file is the place to change them. When your own build leaves enough of the budget of now for a better one, the page says so and shows it for the same budget, and no build for more money is worse than that one. `src/lib/trial.ts` puts the result into words, and says only facts of the catalogue. All amounts together take about 0.1 s on the real catalogue.

## Languages

Screens, errors, checks and steps are in Polish or English, as the person chose in the menu ([language](../../packages/language)). The model writes the reasons and the summary in the language of the person's own words, also when the screens are in the other one. A build keeps one name as its key, so it is found again after a switch. What was already written stays in its language.

## Use from another app

[Agent Hub](../../README.md) talks to this agent through three addresses. This app works without it. A guest, who has no account, uses the agent only through the hub, which sends a signed token of the person.

- `GET /api/agent`: name, model state, the graph of the architecture page and a recorded run.
- `POST /api/agent/budgets` with `{ last, name }`: the builds for other budgets, for one build of a card. No model, nothing saved.
- `POST /api/agent/chat` with `{ text, last, selected, artifact, skills, act }`: one answer as an AI SDK UI message stream. `data-step` parts come while the work goes on, `data-pcBuilds` holds ready cards, and `last` is that same data sent back with the next message, because this app saves nothing. Each card with a build is an Artifact in the hub (`data-artifact`): a change gives back the key from `artifact`, and a new computer has none. `act` takes the build that the slider showed: code counts it again from `last`, and when it is not the same one, the answer is a sentence and nothing changes.

A model reads what the next message means: a change, a new computer or a question. An answer with a number that is not on the cards is not shown. From "1000 zł more" the model takes only the difference, and code adds it to the budget. A budget outside 500 to 100,000 zł is refused in words, never changed quietly.

## Many people at once

At most two model calls run at a time, and the others wait. One person has one piece of work at a time, and a whole chat turn counts as one; a second request gets "The agent is already working". At most ten people are served or wait, and the next one hears that the queue is full. Whoever leaves gives the place back, also while waiting. `MAX_MODEL_CALLS`, `MAX_PEOPLE` and `MAX_PER_PERSON` in `.env` change these numbers; the code is in [agent-models](../../packages/agent-models).

Each question to the model is saved with its tokens and cost, never its words, through [model-usage](../../packages/model-usage). The answer does not wait for that, and without the database everything works.

## Test

```sh
bun run test                       # unit tests, no model
bun run typecheck
bun run build && bun run e2e       # browser tests, built-in test model
bun run eval                       # real model, uses your limit; writes evals/results.md
bun run eval:commands              # real model: what 23 chat messages mean, each twice
```

## License

Code: [MIT](../../LICENSE). Data in `catalog/`: see [NOTICE.md](NOTICE.md).
