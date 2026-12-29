# agent-models

One `MODEL` setting for an AI agent. It runs on the Claude Code login on your computer, or on an API key. The rest of the agent does not know the difference.

Used by [agent-hub](https://github.com/adamchraniuk/agent-hub), [pc-builder](https://github.com/adamchraniuk/pc-builder), [parcel-analysis](https://github.com/adamchraniuk/parcel-analysis) and [writing-assistant](https://github.com/adamchraniuk/writing-assistant). Before this package each of them had its own copy.

| `MODEL` | Who pays | What you need |
|---|---|---|
| `claude-code:haiku` (or `sonnet`, `opus`) | your Claude subscription | [Claude Code](https://code.claude.com) installed and logged in |
| `anthropic:<model>` | API account | `ANTHROPIC_API_KEY` |
| `google:<model>` | API account | `GOOGLE_GENERATIVE_AI_API_KEY` |
| `openai:<model>` | API account | `OPENAI_API_KEY` |
| `xai:<model>` | API account | `XAI_API_KEY` |

The subscription option is for your own local work and counts towards the limits of your plan. An app that serves other people needs an API key.

## Install

It is not on npm. Take it from GitHub, at a tag:

```sh
bun add github:adamchraniuk/agent-models#v0.1.0 ai zod
```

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
- `images` in a request sends pictures along, also through the Claude Code login.
- Options: `env`, `variable` (the name of your setting, for the messages), `language` (`en` or `pl`), `claudeCodeTimeoutMs`, `apiTimeoutMs`.

| Error | When |
|---|---|
| `ModelUnavailable` | the setting is wrong or its key is missing |
| `ProviderFailure` | no answer: a limit, a timeout, no login, no connection |
| `ModelFailure` | the answer does not fit the schema; `usage` still says what it cost |

Every message is safe to show to a user. Details from the provider stay in `cause`.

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
bun run build                  # writes dist/, which is in git: Bun does not build a dependency from GitHub
bun run try claude-code:haiku  # one real question
```

## License

[MIT](LICENSE)
