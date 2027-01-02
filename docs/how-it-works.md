# How Agent Hub works

The details behind the short [README](../README.md).

## Start

You need [Bun](https://bun.sh) and [Claude Code](https://code.claude.com) installed and logged in, or an API key.

```sh
bun install
bun run build
bun run start      # http://127.0.0.1:3040, Ctrl+C stops everything it started
bun run --cwd apps/auth admin you@example.com   # once, in another terminal while it runs: the first account
```

One command starts the database (Postgres), the login service, the queue (Redis), the worker, the hub and the agents that are not running yet. `bun run dev` does the same in development mode, `--no-agents` leaves the agents out. Docker is not needed for this: Postgres comes from npm, and the first start builds Redis from source in `node_modules` (needs `make` and a C compiler). `DATABASE_URL` and `REDIS_URL` point to ones of your own. Each app has its own settings: see `.env.example` in its folder. Without a `.env` the agents use the Claude Code login, also the invoices for questions, PDFs and pictures (`MODEL=none` in `apps/invoice-assistant/.env` turns that off). Only the Northdesk chat needs `CHAT_MODEL` set first.

### With Docker

One command builds and starts everything: Postgres, the login, Redis, the worker, the hub, all agents and their pages. Only [Docker](https://www.docker.com) is needed.

```sh
cp .env.example .env    # choose a model; the Claude subscription needs a token from "claude setup-token"
docker compose up -d --build
docker compose exec agent-hub bun run --cwd apps/auth admin you@example.com   # once: the first account
```

- The addresses are the same as without Docker, so stop one before you start the other. The hub is at http://127.0.0.1:3040, Northdesk's panel at http://127.0.0.1:5176, the invoices at http://127.0.0.1:3060.
- Only this computer can open them, because `compose.yaml` gives the ports only to `127.0.0.1`. Do not remove that part: inside the container the apps check only the `Host` header, which stops web pages but not a program that writes its own. Such a program in the same Docker network can reach them, so do not add other containers to it besides the database.
- Postgres has a container of its own. All apps run in one, because the browser and the apps must know each other by one address, `127.0.0.1`.
- Accounts, conversations, projects, orders and invoices are kept in the volume `agent-hub_database`, the keys and the queue in `agent-hub_data`. `docker compose down` keeps them, `docker compose down -v` deletes them. Data made without Docker, in the `.local` folders, is not copied, and neither is data from versions up to 29 December 2026, which used SQLite.
- Without `MODEL` the system starts too. Keywords choose the agent, and pc-builder and the plot agent give prepared demo answers. Northdesk and the translations need a model. The invoices need one only to answer questions, also for a report or a message in the chat, and to read PDFs and pictures, which wait for one.
- `docker compose logs -f` shows what each part does.

**It is a local tool.** The hub answers only at `127.0.0.1`. The router uses the Claude Code login on this computer (`claude-code:haiku`), which counts towards your subscription and is only for your own local work. An API key works too, for example `ROUTER_MODEL=anthropic:<model>`; the setting comes from [agent-models](../packages/agent-models), shared by every app here. Northdesk takes only its queue for model calls and has a model setting of its own. `ROUTER_MODEL=rules` needs no model. `HUB_MODEL` can give the hub's own answers to another model.

## Who may do what

One login works in the whole system. [apps/auth](../apps/auth) keeps the accounts, and every app checks who asks with [auth-client](../packages/auth-client).

| | guest | user | admin |
|---|---|---|---|
| Chat, own conversations and artifacts | yes | yes | yes |
| Own skills | | yes | yes |
| Shared skills, runs, monitoring, log, graphs, marks, agents, accounts, plant species | | | yes |

A visitor is a guest at once, without signing in. After signing in, the guest's conversations and artifacts go to the account, and so does the office with the invoices, unless the account has one. Conversations and skills from before the accounts go to the first admin who signs in.

```mermaid
flowchart LR
  Browser -- one cookie for all --> Hub
  Browser -- one cookie for all --> Panels[Agents' own panels]
  Hub -- who is it? --> Auth[(auth, 3050)]
  Panels -- who is it? --> Auth
  Worker -- token of the person --> Agent
  Auth -- signed token --> Worker
```

The agents' own pages and the Chrome extension work for accounts. Guests reach the agents only through the hub. Northdesk's back office is for admins.

The [invoice assistant](../apps/invoice-assistant) answers in the chat, and its own screen stands beside it in a frame, as the plot editor does. The screen shows the company and month that the answer is about. On a page of its own it needs an account and has a field to ask. Its screen (3060) passes every request on to its API (3070), so the browser and the hub know one address. An admin can import the sales invoices of accepted orders from Northdesk: the API asks Northdesk (3006, `NORTHDESK_URL`) with the session of that admin. Its imports wait in Postgres and not in Redis, because it also has to work without the hub ([ADR 0001](adr/0001-invoice-imports-wait-in-postgres.md)).

The invoices are also an app of the hub, at `/apps/invoices`. It is the same screen in the same frame, on the whole page. The column has its places in place of its own list of views, and the address of the hub names the place, the company, the month and the open invoice. A question written there goes straight to the invoice assistant, without the router, and the conversation stands beside the screen ([protocol](../apps/hub/docs/protocol.md#a-screen-as-an-app)). Each conversation keeps the list of agents that answered in it, so the app lists only its own, and the whole hub lists them all. The number at the app is how many matters wait to be checked one by one. The invoice assistant counts them, so it is the same in the column, on a phone, on its screen and at the way from the Desk to the app. The first place is the start: the matter to begin with, the next ones, the costs with no payment noted, by the day they are due, the costs of a month by company, and what was added last. The API of the invoices counts all of it, without a model, and says when a sum may hold an invoice twice.

The plots are an app in the same way, at `/apps/plots`, with the places Projects and Tasks and a button for a new plot. An open project has its own address with the variant and the step, and its editor fills the page. The field says which project a question is about, and one button asks without it. The agent checks that the project belongs to the person, and its answer names the project that it changed. The number at the app is how many projects break a rule in every variant and have no decision. The plots agent counts it with the function that its own heading uses, and until all are counted neither shows a number. While the agent works, the editor can be looked at and not changed.

## How a task goes

```mermaid
flowchart LR
  Page -- message --> Hub
  Page -- files --> Hub
  Hub -- files, passed on and not kept --> Agent
  Hub -- 1. writes it down --> DB[(Postgres)]
  Hub -- 2. queues it --> Redis[(Redis, BullMQ)]
  Redis --> Worker
  Worker -- 3. which agent? --> Router
  Worker -- 4. asks --> Agent
  Agent -- steps, cards, text --> Worker
  Worker -- progress --> Redis
  Redis -- live view --> Page
```

- **The hub has a queue of its own** for choosing agents and for its own answers, so it can say what is going on, or stop a task, while all agents are busy.
- **A page can be closed.** The worker is a program of its own, so the work goes on, and the page shows it again when it comes back. Only "Stop" ends it.
- **Two matters in one message** go to two agents at the same time. Matters for the same agent go one after another. An open confirmation card holds back only its own agent.
- **Nothing repeats by itself,** so an order never goes out twice. The worker takes a task with a database write that succeeds only once. After a crash the task is marked as interrupted.

## What is inside

- **The hub as an agent:** ask what it offers, who takes a matter, what is going on or what was done, or tell it to stop a task. The model reads only facts from the program, points to tasks by number, and code does the stopping. It decides by itself: what the user wants done goes to the agents at once. Only an order still needs a click on its card.
- **What waits:** the Desk shows what only the person can move on: an order without a decision, findings, a message that was not sent, an import without a company, and invoices to check. Of the matters of an app, the invoices or the plots, it shows only the first one, and "Go to the Invoices" or "Go to the Plots" with the number of all. When that one is done or put off, the next takes its place. The first of the invoices is the one with which their queue begins: the newest month, and in it duplicates, wrong sums and tax numbers before the rest. The first of the plots is the project saved last, as on their screen. The way to the app stays also when all its matters are put off, and a line under the lists says why the number of the app is then higher. Its button opens the place of the decision, and nothing is approved, sent, ordered or paid from the Desk itself. The hub asks the agents, so a silent one is named and the rest stays. The list is asked for again when an answer ends, when a window closes or something in it changed, when a thing is put off or closed, and when the person comes back to the tab with the Desk. Computer builds and texts wait for nobody and stand under "Recently".
- **Clearing the Desk:** things of one kind that are alike share one row from two up, also in the two closed lists under the Desk. A single finding can be closed as fine with a reason, which is the same closing as in the invoices, and taken back. One that stops an approval has no ready reasons. Every thing can be put off until a day: the hub keeps that for each person in its own table, no agent is told, and the thing comes back in the morning of that day in Poland, or at once when there is more of it or its values changed. A finding named in a sent message stands under "Waits for an answer of the company" for seven days. An order that is put off is not sent, and the menu says that its card may lose its validity. The heading counts what waits for the person, each matter of an app and each other row once, and the rest is counted apart in two lists that start closed.
- **The list of conversations:** a column on the left of every page has a button for a new conversation, the Desk with the number of things that wait, Artifacts, the person's conversations and the account. The conversations stand under today, yesterday, the last 7 days and older. The open one is marked, one in which an agent works says so, and each can be deleted there. Titles that repeat have their time. With more than ten a field finds them by title, and "All conversations" opens them as a page. The column folds to icons, and the browser remembers it. Beside a docked window it folds by itself, so that the chat keeps its width. The number on the Desk is known only after the desk has asked the agents, and it goes away when something may have changed.
- **Apps:** under the Desk the column lists the apps, "Invoices" and "Plots", each with the number of things that wait there. Inside an app the column shows its places and the conversations with its agent, and a way back to the whole hub. Each place has its own address, so a bookmark, Back and a reload keep it. On a phone the places are a row at the top, and the conversation lies over the screen.
- **The desk and its tabs:** a new conversation starts on the Desk. At the top is a tab for each open conversation, artifact or trail. A tab is a link with an address, so Back works, and closing one deletes nothing. The tabs seen last stay in sight, and the rest are in a menu beside them. A message that is not sent waits in its conversation while the person looks at another tab, and only the page remembers it. The browser keeps only the ids of the open things, apart for each person, and the names come from the hub, so the next person on the same browser sees none of them. The other pages, such as Skills and Runs, are in the menu "Account" at the bottom of the column.
- **Chat:** the chosen agent and the reason are above each answer. A wrong choice can be handed over to another agent.
- **The window of an artifact:** nothing opens by itself after an answer. A click on a card opens its artifact on the full screen. From there the window can float, be dragged and resized, or stand left or right of the chat with a divider that moves. All of it works from the keyboard. Back and Escape close it, and the work in it stays until the person opens another plot or conversation, or leaves the page. When something typed there is not saved, the hub asks first.
- **Plots:** a click on the card opens the agent's own editor in the window. It waits while the agent works on the plot. In a garden the heading says which rule is broken, and an element can be tried in another place before anything is saved. Paving can be drawn point by point, with the green area that is left. On the full screen it has a field for changes that go straight to this agent.
- **Computer builds:** the card names each build with its graphics card, sum and verdict. A click opens the window with an assembly drawing of one build and its parts under the same numbers; the other build and the comparison side by side are one click away. The slider "What if the budget were" shows the build for another amount: what changes, what the person gains and loses, and when more money buys nothing better. The PC builder counts all amounts at once by code, so moving the slider asks nothing and saves nothing. "Take the budget" makes a new version with exactly the build that was shown, also without a model. The hub draws all this from the card and from [pc-drawing](../packages/pc-drawing), so there is no frame. A request on the full screen goes to the PC builder, about the build chosen for changes, and the window then shows the new builds.
- **Texts:** the card has the finished text, "Copy", and what is missing or was left out. A click opens the window with the text as an editor's correction. Old words are crossed out with the new ones beside them, and the reasons stand in the margin, or under the text on a phone. Both texts side by side and only the finished text are one click away.
  - **The person takes or leaves each fix**, with a click on it in the text or in the margin, or with the keyboard. All of them start as taken. One that was left out because something would disappear cannot be taken. "Copy" copies what the page shows, and "Save this version" makes a version with exactly that text, counted by the agent without a model. A choice that is not saved is not lost without a question.
  - **"Shorter" and "More formal"** ask the model for a next version, and so do "Correct again" and "Translate", which goes into the other of the two languages. The one before stays. These versions have no list of differences, because their words are new.
  - **The versions stand under the text**, and an older one can be looked at. A corrected text keeps what it was before, also when its conversation is deleted. Texts from before this took the old words from the conversation: without it the page shows only the finished text and says why.
- **Office supplies:** the card has the checked products, what is in stock and the net sum. A click opens one window with the availability, the order and the history. A changed quantity is counted there at once from the unit price, as a preview, and one click asks the agent to check it. An order waits on a card with the company, the address, the document, the products and the sums. The same card is in the chat and in the window, and a click on either is the same decision. To withdraw a request the window asks the agent. The history has only what the agent returned after it checked the customer.
- **Invoices:** the window shows the agent's own list, set to the company and month of the answer. A click on an invoice in the answer opens it there, as a document with its findings as notes in the margin. "What if it were paid today?" shows which finding would go, and saves nothing. "Prepare a report of Kwarcowa Piekarnia for last month" gives a month report, and the tab "Report" in the window makes the same one, which "Save in Artifacts" keeps. When the invoices have changed since the last saved version, the window says so and offers a new one. The page of the hub gets only its key, and the hub's server asks the agent for the content. "Write a message to Kwarcowa Piekarnia about last month's findings" gives a draft. The person edits it in the window and sends it there with a click; the sending is simulated, and nothing leaves the computer. The draft, each edit and the sent message are versions of one artifact. The agent only answers and drafts, and the person approves, rejects and sends in the window. A decision can be taken back at any time, and the invoice keeps the history of them.
- **Trail:** "Show the trail" on an order, or "Trail" beside an invoice in an answer, a report or a message, puts the documents of one matter side by side: the request, the order, the decision of Northdesk, the invoice, the month reports and the messages. A thread joins the places of one value, the amount, the quantity or the company, and breaks where the value changes. The same is said in words under it. The links are only stored numbers and ids, and nothing of a trail is saved. A person sees their own requests, orders and invoices; an admin also sees the orders of others, without the conversation. When an agent does not answer, the rest is shown and only that agent is asked again. "What if it were paid today?" shows which findings of a cost invoice would go. It is a trial and saves nothing ([protocol](../apps/hub/docs/protocol.md#the-parts-of-a-trail)).
- **Files:** add them to a message with the paperclip, drop them on the page or paste them. The hub passes each one on to the agent that takes such files, now only the invoice agent, and keeps only its name. The answer says what became of each: the values of a read invoice, why a file failed, that it was already there, or that its company is not in the office yet. A click on that last one opens the window, where the person adds the company. The reading goes on also when the answer was stopped ([protocol](../apps/hub/docs/protocol.md#files-with-a-message)).
- **Graphs:** each agent sends a graph of how it is built, and every real run can be replayed on it.
- **Artifacts:** the page keeps computer builds, texts, month reports and messages to companies with all their versions, each with its date and conversation. A change adds a version, and the same result again adds nothing. "Continue" opens the conversation of a version, or a new one when it was deleted, and gives the agent that version. A month report keeps the numbers of its time, and going on from it uses the invoices of now. A plot has one artifact with the times of its changes in the chat, and it always opens the current project, which stays with the plot agent. It opens in the same window as in the chat, and a message written there goes on in the conversation about the plot. A person can search, rename and delete their artifacts, and nobody else sees them, not even an admin.
- **Log:** who signed in, and who opened, downloaded, changed or removed an invoice, for admins. It never says what was in the invoice, and keeps 12 months ([audit-log](../packages/audit-log)).
- **Runs:** the latest 200 tasks, by agent, by period and only those that failed or were interrupted; the filter is in the address of the page, and the monitoring opens it for its period. One run shows the way of one answer: the task, the choice of the agent with the reason, the steps and the result.
- **Monitoring:** what goes on now (tasks at work and in the queue, places in use, whether the worker and the agents are up), and for today, 7 or 30 days: errors, times of work and in the queue, who chose the agent, and the tokens and cost of the model calls by model, agent, purpose, source, account and day. The cost with an API key and the worth of the work on a subscription are kept apart. Tests of models are left out until you ask for them. The hub and all agents save their calls. Northdesk's judge Jev is a service of its own and is not counted.
- **Skills:** instructions that a user writes once on the "Skills" page and gives to chosen agents. They work in that user's conversations, or in everyone's when an admin shares them. The hub sends them with each task. A saved version never changes: an edit, also going back to an old text, adds a new one. Every run keeps the versions that its agent got, so each version shows how many answers it gave and how many of them were bad.
- **Marks:** a bad answer goes with a short reason to a list on the "Evaluations" page, and one click makes a test case of it in `apps/hub/.local/cases`. In `apps/hub`, `bun run eval` runs the cases about a wrong choice of agent, `bun run eval:hub` the ones about the hub's own answers. The invoice assistant plays its own with `bun run eval:talks --saved`; the others belong to the tests of the agent.
- **Phone:** the column is a drawer behind a button at the top, the open thing has its tab beside it, with the others in a menu, and the window is always on the full screen. Escape, a click beside the drawer or a choice in it closes it.

## Languages

The pages, statuses, errors and names of steps are in Polish or English. The buttons PL and EN are in the hub's menu under "Account" and on the login page, and one choice works in every app. Until somebody chooses, the browser's language counts. An agent answers in the language of the message. Texts inside graphs are always in English. New texts are written in both languages with [language](../packages/language).

The look comes from [ui](../packages/ui): colours for a light and a dark mode, type and controls. The login, the hub, the plot editor, the screen of invoices, the PC builder, Northdesk's panel and the Chrome extension use it, and the other screens follow one by one. The choice of the mode is a cookie for the whole system, and until somebody chooses, the setting of the computer counts. The buttons are in the hub's menu under "Account" and on the login page, and the hub tells an open frame about a change, so the screen in it changes without loading again.

## Adding an agent

An agent needs two addresses, `GET /api/agent` and `POST /api/agent/chat`, and an entry in `apps/hub/src/lib/agents/registry.ts`. The protocol is an AI SDK UI message stream with a few parts of its own, described in [docs/protocol.md](../apps/hub/docs/protocol.md).

## Where data is kept

One Postgres holds everything that people make: accounts, conversations, artifacts, the task log with the marks, skills, plot projects, orders and invoices. The plant species of the garden planner are there too: a migration puts them in, and an admin edits them at `/species` of the planner. Each app has its own schema in it, listed in [packages/database](../packages/database), which also says how to look inside. Tasks that wait are in Redis, and a finished one stays in the table `hub.runs`. Each program that asks a model writes a row about the call to the schema `usage`, through [model-usage](../packages/model-usage); the hub reads them for the monitoring. The login and the invoices write who did what to the schema `audit`, through [audit-log](../packages/audit-log).

How well an agent works is measured by commands of its app, never in CI when they ask a model. Northdesk and the invoice assistant compare each result with a baseline through [evals](../packages/evals).

On this computer the data is in `.local/postgres`, outside git. On macOS `bun run backup` makes an encrypted copy of it while the system runs ([backups](../packages/database/README.md#backups)). Deleting a conversation deletes its messages and runs, but not its artifacts, which a person deletes on their own page, and not the test cases made from it: those are files in `apps/hub/.local/cases`.

## Checks

```sh
bun run test        # every app and package; no model, but a real Postgres, Redis and worker
bun run typecheck
bun run build
bun run test:e2e    # after the build: every app in a real browser, with a fake model; the hub also with the real plot editor, invoices and Northdesk
```

The browser tests need Chromium once: `bunx playwright install chromium` in `apps/hub`. Northdesk's panel has its own, and it also takes part in the story that goes through the whole hub, from an order to a message to a company (`apps/hub/e2e-real/story.spec.ts`); both use the ports 3048 and 3049, so run them one after the other. Those of writing-assistant use the port 3013, so that agent can run beside them. `bun run e2e` in the folder of an app runs only its own, and `bun run e2e:real` in `apps/hub` only the ones with real agents. The writing agent runs there on port 3038 without a model, so only what its code answers is tested. They start the plot editor on port 3021, as the tests of parcel-analysis do; `PLOTS_TEST_PORT` gives them another one. They also start the PC builder on port 3031, as its own tests do, from its last `bun run build`.

GitHub Actions runs all of this only for `main`: in a pull request to it and after every push, the browser tests of each app in a job of its own. Nothing is tested there on the way to `staging`, so run the checks above before that merge. One more job builds the Docker image, starts it without a model and waits until every app answers. When one fails, its screenshots and Playwright traces (writing-assistant has only screenshots) are kept with the run for 7 days; `bunx playwright show-trace trace.zip` opens a trace.

In the folder of an app: `bun run eval` for runs on a real model. One agent alone starts with `bun run dev` in its folder; it needs the login service and, except pc-builder and writing-assistant, the database (`bun run database`).
