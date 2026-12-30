# agent-models

One `MODEL` setting for an AI agent. It runs on the Claude Code login on your computer, or on an API key. The rest of the agent does not know the difference.

The hub and the agents in this repository share it. Northdesk's assistant needs tools, so it has its own version of the model and shares only the [queue](#many-people-at-once).

| `MODEL` | Who pays | What you need |
|---|---|---|
| `claude-code:haiku` (or `sonnet`, `opus`) | your Claude subscription | [Claude Code](https://code.claude.com) installed and logged in |
| `anthropic:<model>` | API account | `ANTHROPIC_API_KEY` |
| `google:<model>` | API account | `GOOGLE_GENERATIVE_AI_API_KEY` |
| `openai:<model>` | API account | `OPENAI_API_KEY` |
| `xai:<model>` | API account | `XAI_API_KEY` |

The subscription option is for your own local work and counts towards the limits of your plan. An app that serves other people needs an API key.

## Use

```ts
import { resolveCall } from "agent-models";
import { z } from "zod";

const call = resolveCall(process.env.MODEL ?? "claude-code:haiku", { env: process.env });
const { value, usage } = await call({
  system: "Answer in one word.",
  prompt: "What is the capital of Poland?",
  schema: z.object({ city: z.string() }),
});
```

- `resolveModel(spec, options)` gives a model for the [AI SDK](https://ai-sdk.dev), for your own `generateText`.
- `modelCall(model)` asks one question and checks the answer against the schema. `resolveCall` does both.
- `resolveImageModel(spec, options)` gives a model that makes pictures, from `google` or `openai`. `takesSeveralPictures(model)` says whether it may get more than one input picture.
- `images` in a request sends pictures along, also through the Claude Code login.
- Options: `env`, `variable` (the name of your setting, for the messages), `language` (`en` or `pl`), `claudeCodeTimeoutMs`, `apiTimeoutMs`.

| Error | When |
|---|---|
| `ModelUnavailable` | the setting is wrong or its key is missing |
| `ProviderFailure` | no answer: a limit, a timeout, no login, no connection |
| `ModelFailure` | the answer does not fit the schema; `usage` still says what it cost |

Every message is safe to show to a user. Details from the provider stay in `cause`.

## Many people at once

Each call through the Claude Code login starts a program, and each call through a key costs money. `agent-models/places` limits how much of it an app does at once.

```ts
import { createPlaces, limitsFrom, PlaceRefused } from "agent-models/places";

const places = createPlaces("my-app", limitsFrom(process.env, { calls: 2, people: 10, perPerson: 1 }));
await places.forPerson(user.id, () => places.run(() => call(request), { signal }));
```

- `run(work, { signal, waitMs })` waits for one of the places for model calls. `gated(call)` does it for each call of a function, `model(model)` for each call of an AI SDK model, also a streaming one. Work inside `run` takes no second place.
- `forPerson(id, work)` refuses with `PlaceRefused` when the person has enough work (`"person"`) or too many people do (`"full"`). `enter(id)` is the same for work that ends elsewhere: it gives back a function that counts the person out.
- Whoever aborts gives the place back, also while waiting. Start a timeout inside `run`, or the wait counts too.
- `limitsFrom` reads `MAX_MODEL_CALLS`, `MAX_PEOPLE` and `MAX_PER_PERSON`. The state belongs to one process: two processes have two queues.

PC builder, the writing assistant, the invoice assistant and Northdesk use it. The plot agent has a queue of its own, which also limits the calls of one person.

## Skills of the user

A person keeps instructions for all agents in the hub, which sends them with each message. `agent-models/skills` has their schema (`hubSkills`) and the part of the system prompt that they make: `skillsPrompt(skills, rules)`, where `rules` say how far they reach in the agent. `withHubSkills(skills, work)` keeps them for one message, and `skilled(call)` adds them to each model call made in it.

The hub, PC builder, the plot agent and the invoice assistant use it. Northdesk and the writing assistant build this part of the prompt in their own way.

## What it takes care of

- **Your key is never used by accident.** The `claude` program gets only a short list of variables. With `ANTHROPIC_API_KEY` in the environment it would bill the API instead of the subscription.
- **The prompt goes through standard input**, so other programs do not see it in the process list. The system prompt is an argument and is visible there.
- **The model gets no tools**, settings or project files.
- **No silent change of provider.** A missing key is an error, not a reason to use another account.

## Limits

- Through the Claude Code login: one question with text and images, no tools, no earlier answers, no streaming.
- The tests use saved answers. Only the Claude Code login was tried with a real model, not the four API providers.

## Work on it

```sh
bun install
bun run test
bun run try claude-code:haiku  # one real question
```

## License

[MIT](../../LICENSE)
