# Northdesk sales assistant

An AI ordering assistant for a B2B office-supplies wholesaler. Customers write in Polish or English to find products, check stock, prices and delivery dates, and send order requests that staff then confirm.

"Northdesk", its customers, orders and conversations are fictional.

![An order that waits for the customer's click](docs/images/chat.png)

## What is interesting here

- **Business rules live in code, not in the prompt.** Tools calculate prices, VAT, stock and dates. The model talks to the customer and picks the tools.
- **Nothing is sent without the customer.** An order request needs a click on a confirmation card. Before the card appears, code checks the call against what the customer really wrote: address, e-mail, quantities, company.
- **Customer data needs proof.** Past orders are shown only for the account whose registered e-mail the customer gave.
- **Two languages.** The panel, the customer's cards and the errors are in Polish or English, by the choice in the account menu or the browser's language. The light or dark mode chosen in the hub holds here too. The assistant answers in the language of the customer's last message.
- **Quality is measured.** There are 110 test scenarios (106 Polish and 4 English), 103 of the Polish ones played as conversations against the real model, and a judge model checks recorded chats against 19 written rules. A person can overrule the judge, and the app shows how often the two agree.
- **Model faults are handled in code.** Examples: an empty answer is asked for again, a made-up outage is not shown (on a Claude subscription), and add-ons are always looked up after an order.

Latest full run: **200 of 206 plays passed** on Claude Haiku, two plays per scenario. The scenarios were also used to improve the assistant, so this is a regression score, not a measure on unseen conversations.

## Views

| Quality: a judge checks chats against the rules | Flow: replay of a saved chat |
|---|---|
| ![Quality](docs/images/quality.png) | ![Flow](docs/images/flow.png) |

| Back office: staff accept or reject requests | Scenarios: test conversations are edited and run |
|---|---|
| ![Back office](docs/images/back-office.png) | ![Scenarios](docs/images/scenarios.png) |

## Run

You need [Bun](https://bun.sh).

In this folder:

```sh
bun install
cp .env.example .env                      # choose a model, see below
bun run --cwd ../.. database              # the shared Postgres, in its own terminal (the hub starts it too)
bun run --cwd ../auth admin you@example.com   # once: the first account
bun run --cwd ../auth start               # the login, in its own terminal (the hub starts it too)
bun run dev                               # panel on http://127.0.0.1:5176, API on :3006
```

Pick one way to run the chat in `.env`:

| Option | `CHAT_MODEL` | What you need |
|---|---|---|
| Your Claude subscription | `claude-code:haiku` (or `sonnet`, `opus`) | [Claude Code](https://code.claude.com) installed and logged in; no API key |
| Google | `google:gemini-3.5-flash-lite` | `GOOGLE_GENERATIVE_AI_API_KEY` |
| Anthropic | `anthropic:claude-haiku-5-5` | `ANTHROPIC_API_KEY` |
| OpenAI | `openai:<model id>` | `OPENAI_API_KEY` |
| xAI | `xai:grok-4.7` | `XAI_API_KEY` |

The subscription option is for your own local use and counts towards your plan's limits. An app that serves other people needs an API key.

Without a model, everything except the chat and the judges works.

Each question to the model is saved with its tokens and cost, never its words, through [model-usage](../../packages/model-usage). The answer does not wait for that.

## Who may do what

The [login of the whole system](../auth) knows who asks. Without it the API answers 503.

| | guest | user | admin |
|---|---|---|---|
| Chat in the hub | yes | yes | yes |
| Chat in this panel | | yes | yes |
| Back office, Quality, Scenarios, Flow | | | yes |

The API listens only on this computer (`127.0.0.1`) and answers only the panel and local programs such as the hub; other hosts and websites get 403. To run it on another machine, set `API_HOST`, `ALLOWED_HOSTS` and `ALLOWED_ORIGINS`, see [.env.example](.env.example). Do not put it on the internet as it is.

## Test

```sh
bun run test           # unit and integration tests, no model needed; they start a Postgres of their own
bun run e2e            # after the build: the panel in a real browser, with a fake model; uses the ports 3046 to 3049
bun run scenarios      # tool checks of the scenarios, no model needed; --no-save runs them without the database
bun run eval:agent     # plays every scenario on CHAT_MODEL; uses its quota
```

## More

[Reference](docs/REFERENCE.md): tools, rules, scenarios, evaluations and limits.

Stack: Bun, TypeScript, NestJS, Vercel AI SDK, Vue 3, Postgres.

## License

[MIT](../../LICENSE)
