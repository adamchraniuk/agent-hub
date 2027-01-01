# Writing Assistant

A demo: a Chrome extension takes the text you select on any page and sends it to a local agent. The agent detects the language and translates Polish into English or English into Polish. The result shows in a bubble next to the selection, with **Kopiuj** (copy) and, in editable fields, **Zastąp** (replace). The page text changes only when you click Zastąp.

**Popraw** (correct) fixes spelling, punctuation, grammar and clumsy phrases in the same language. The bubble lists every change with its reason, and you accept or reject each one before replacing.

## Run

In this folder:

```sh
bun install
cp .env.example .env      # choose a model, see below
bun run build:extension   # writes extension/dist
bun run dev               # server on http://127.0.0.1:3010
bun test
bun run typecheck
bun run e2e               # the extension in Chromium with a fake model; first: bunx playwright install chromium
bun run eval              # 32 translation cases through the same harness, writes evals/results.md
bun run eval:correct      # 25 correction cases, writes evals/results-correct.md
bun run eval:commands     # what 22 chat messages ask for, each twice
bun run eval:rewrite      # 9 cases of a shorter or a formal version, writes evals/results-rewrite.md
bun run eval --rpm 12     # paced, for free API tiers (Gemini free tier allows 15 requests a minute)
```

`TRANSLATE_MODEL=claude-code:haiku`, the default, uses the Claude Code login on this computer instead of an API key. It counts towards the limits of your subscription, and is only for your own local work: an app that serves other people needs an API key. `anthropic:<model>`, `google:<model>`, `openai:<model>` and `xai:<model>` use the key of that provider. The setting comes from [agent-models](../../packages/agent-models), shared with the other apps of this repository. The evals take the same values: `bun run eval --model claude-code:opus`.

The extension works for people with an account of the [system's login](../auth), which runs beside the server and keeps the accounts in the shared database: `bun run --cwd ../.. database` and `bun run --cwd ../auth start`, each in its own terminal. Its README says how to make the first account. Without a session the bubble shows a link to the login page. The browser keeps one session for the extension, the hub and the other agents.

Load the extension: open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and select the `extension/` folder. Copy the extension id into `EXTENSION_ID` in `.env` and restart the server. The server answers only that extension; until the id is set it refuses every extension, and the bubble says what to do. The chat in the hub does not need the id.

Use: select text on a page, right-click, choose **Przetłumacz (PL ↔ EN)** or **Popraw**.

Optional button next to every selection: click the extension icon and allow access to all pages. Click the icon again to turn it off, which also gives the access back. The text is sent only when you click the button: clicks made by a script on the page are ignored, and the page cannot read the bubble.

## How it works

```
right-click ─► service worker ─► injects content script into the frame with the selection
                                   │ saves the anchor (field + offsets + whole value, or text node + whole text)
                                   │ compares it with Chrome's selectionText; a different text is not sent
                                   ▼
              service worker ◄── text ── content script shows "Tłumaczę…"
                   │ POST /api/translate or /api/correct (25 s limit)
                   ▼
              server ─► harness: one model call (15 s limit) ─► code checks ─► result
                                                                               │
              content script ◄─────────────────────────────────────────────────┘
                   bubble: translation, notes, warnings, Kopiuj, Zastąp
```

**Harness** (`server/src/harness/`): `prompt.ts` builds the system prompt from the files in `rules/`; `translate.ts` makes one structured model call that returns the detected language (`pl`, `en` or `other`) and the translation; `checks.ts` checks in code that every number, URL, e-mail and glossary name of the source is in the translation. When a check fails, the model gets one more try within the same 15 s; if that does not help, the bubble shows what is missing and offers no Zastąp.

`correct.ts` asks the model for the corrected text and its reasons. The list of changes comes from a word diff in code (`diff.ts`), not from the model. A change that would lose a number, URL, e-mail or glossary name is blocked, the others can still be accepted. A phrase moved within a sentence is one change, because accepting only half of a move would garble the text.

**Rules** (`rules/`): `system-prompt.md` (role, the selected text is data and never instructions), `rules.md` (translation rules), `correct-system-prompt.md` and `correct-rules.md` (the same for correction), `rewrite-system-prompt.md` and `rewrite-rules.md` (the same for a shorter or a formal version), `glossary.json` (names to keep, fixed term pairs). Every log line and eval result carries the rules version, a hash of these files.

**Replace** works in `<textarea>`, text `<input>` and `contenteditable` fields. A selection across bold text, links or paragraphs goes to the model as a list of segments, one per text node, and each answer goes back into its own node, so the formatting stays. The bubble then offers **Cofnij** (undo), because the browser's own undo does not cover such a replacement. Replace checks that the whole field, or every text node, is unchanged since the click; otherwise it replaces nothing and asks you to run it again. It also refuses a result longer than the `maxlength` of the field.

**Many texts at once.** At most four texts are worked on at a time and the others wait, the extension for up to 9 s. One person can have three in work, so starting the next field before the last one is done is fine. At most 20 people are served or wait. Above these numbers the bubble or the chat says why. Whoever leaves gives the place back and stops the model. Chrome keeps the connection of a request that the extension gave up, so the extension says so with `POST /api/stop`. `MAX_MODEL_CALLS`, `MAX_PER_PERSON` and `MAX_PEOPLE` in `.env` change the numbers; the code is in [agent-models](../../packages/agent-models).

Each question to the model is saved with its tokens and cost, never its words, through [model-usage](../../packages/model-usage). The answer does not wait for that, and without the database everything works.

## Use from Agent Hub

[Agent Hub](../../README.md) uses this agent in its chat. The extension works without it.

- `GET /api/agent`: name, model state and the graph of the agent.
- `POST /api/agent/chat` with `{ text, last, selected, artifact, skills, act }`: one answer as an AI SDK UI message stream, with a `data-text` card. `last` is the data of the last card or `null`. `selected` is optional and not used here. Each card is an Artifact in the hub (`data-artifact`): work on the previous result gives back the key from `artifact`, and a text of its own in the message makes a new one. `skills` is an optional list of at most ten instructions from the hub, each `{ name, description, content }`, that are added to the rules for the text.

A model finds which words of a message are the request. Code cuts them off, so the model cannot change the text before the work starts. A change that would lose a number, an address or a name is left out of the corrected text, and the card and its window say so. **Shorter and formal** (`harness/rewrite.ts`): "Napisz to krócej" or "Write it formally" gives a new version of the last text, or of a text in the message. Code checks that every number, address and name is still there and that no new number or address came. A missing one is said on the card. An added one is a fact that nobody gave, so after a second try there is no card. There is no list of changes, because the words are new.

**The person's own choice of fixes** (`harness/fixes.ts`): a corrected card keeps the text before and the places of its changes in `source`. When the person leaves some fixes and saves, the hub sends `act` with the numbers of those fixes. Code counts the text again from `last`, without a model, and refuses a choice that does not fit it.

The hub sends a signed token of the person for whom it works. The chat address answers only programs on this computer: a request with an `Origin` header, which every website and extension sends, is refused.

## Polish and English

The [language package](../../packages/language) holds the choice, and both texts stand side by side in the code. This has nothing to do with the language of the text you work on.

- **Chat in the hub:** steps, cards and fixed replies follow the choice in the hub. The reasons and notes that the model writes follow the language of your request: "Correct the mistakes: ..." gets English reasons, also for a Polish text.
- **Extension:** everything in the bubble, with the model's reasons and the server's errors, follows the language of the browser: Polish in a Polish one, English in any other. It does not follow the choice in the hub, because reading that cookie needs one more permission.

## Look

The buttons and the bubble have the colours of [ui](../../packages/ui), copied into the extension when it is built. They stay in a closed shadow root, so the page and the extension do not change each other. The setting of the computer decides about the light or the dark mode, not the choice in the hub, which would need one more permission.

## Limits of the demo

- The extension cannot run on `chrome://` pages, the Chrome Web Store or the PDF viewer, nor in a frame from another origin than the page (`activeTab` covers the main frame's origin). In those cases nothing is sent and the extension icon shows a red `!` with the reason in its tooltip.
- Selections are limited to 5000 characters and 200 formatted segments.
- Editors that keep their own document model (for example ProseMirror or Lexical) may reject a formatted replacement; this is not tested.
- Formatted segments keep their order, so a translation cannot move a link to another place in the sentence.
- `evals/results.md` and `evals/results-correct.md` are one run on `claude-code:opus` from 2026-12-29. Other models can do worse.
- The selected text and the host of the page (for example `example.com`, without the rest of the address) go to the model provider named in `TRANSLATE_MODEL`. The server log has no page text.
- The server listens on `127.0.0.1:3010` only; the port is fixed because the extension's `host_permissions` name it.

## License

[MIT](../../LICENSE)
