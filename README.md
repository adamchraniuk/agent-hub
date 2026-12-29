# Agent Hub

One chat over four separate AI agents. The hub finds out what a message is about, gives it to the right agent and shows how the agent works, step by step. It also answers for the team itself: what it can do, what is in progress and what was done. It never does a specialist's work. The interface is in Polish.

![Two matters from one message, each with its own agent](apps/hub/docs/two-matters.png)

| Agent | What it does | Port |
|---|---|---|
| [northdesk-sales-assistant](apps/northdesk-sales-assistant) | Orders office supplies; an order goes out only after a click on its card | 3006 |
| [pc-builder](apps/pc-builder) | Chooses parts for a computer; code checks that they fit | 3030 |
| [parcel-analysis](apps/parcel-analysis) | Lays out a house or a garden on a real plot | 3020 |
| [writing-assistant](apps/writing-assistant) | Translates and corrects texts, with a reason for each change | 3010 |

The agents are apps of their own and work without the hub. One that is down does not stop the others.

## Where things are

```
apps/auth                       one login for all: accounts, roles, sessions (NestJS)
apps/hub                        the chat, the router, the queue, skills, marks
apps/northdesk-sales-assistant  NestJS and Vue
apps/pc-builder                 Next.js
apps/parcel-analysis            Next.js
apps/writing-assistant          a server and a Chrome extension
packages/auth-client            how each app asks who sends a request
packages/agent-graph            how a graph is described, drawn and replayed, in React and Vue
packages/language               Polish or English, chosen once for every app
packages/agent-models           one MODEL setting for all: Claude Code login or an API key
```

## Run

You need [Bun](https://bun.sh) and [Claude Code](https://code.claude.com) installed and logged in, or an API key.

```sh
bun install
bun run build
bun run --cwd apps/auth admin you@example.com   # once: the first account
bun run start      # http://127.0.0.1:3040, Ctrl+C stops everything it started
```

One command starts the login service, the queue (Redis), the worker, the hub and the agents that are not running yet. `bun run dev` does the same in development mode, `--no-agents` leaves the agents out. Docker is not needed for this: the first start builds Redis from source in `node_modules` (needs `make` and a C compiler). `REDIS_URL` points to a Redis of your own. Each app has its own settings: see `.env.example` in its folder. Without a `.env` the agents use the Claude Code login; only the Northdesk chat needs `CHAT_MODEL` set first.

### With Docker

One command builds and starts everything: the login, Redis, the worker, the hub, all agents and their pages. Only [Docker](https://www.docker.com) is needed.

```sh
cp .env.example .env    # choose a model; the Claude subscription needs a token from "claude setup-token"
docker compose up -d --build
docker compose exec agent-hub bun run --cwd apps/auth admin you@example.com   # once: the first account
```

- The addresses are the same as without Docker, so stop one before you start the other. The hub is at http://127.0.0.1:3040, Northdesk's panel at http://127.0.0.1:5176.
- Only this computer can open them, because `compose.yaml` gives the ports only to `127.0.0.1`. Do not remove that part: inside the container the apps check only the `Host` header, which stops web pages but not a program that writes its own. Such a program in the same Docker network can reach them, so do not add other containers to it.
- All apps run in one container, because the browser and the apps must know each other by one address, `127.0.0.1`.
- Accounts, conversations and projects are kept in the volume `agent-hub_data`. `docker compose down` keeps it, `docker compose down -v` deletes it. Data made without Docker, in the `.local` folders, is not copied.
- Without `MODEL` the system starts too. Keywords choose the agent, and pc-builder and the plot agent give prepared demo answers. Northdesk and the translations need a model.
- `docker compose logs -f` shows what each part does.

**It is a local tool.** The hub answers only at `127.0.0.1`. The router uses the Claude Code login on this computer (`claude-code:haiku`), which counts towards your subscription and is only for your own local work. An API key works too, for example `ROUTER_MODEL=anthropic:<model>`; the setting comes from [agent-models](packages/agent-models), shared by every app here but Northdesk. `ROUTER_MODEL=rules` needs no model. `HUB_MODEL` can give the hub's own answers to another model.

## Who may do what

One login works in the whole system. [apps/auth](apps/auth) keeps the accounts, and every app checks who asks with [auth-client](packages/auth-client).

| | guest | user | admin |
|---|---|---|---|
| Chat and own conversations | yes | yes | yes |
| Own skills | | yes | yes |
| Shared skills, runs, graphs, marks, agents, accounts | | | yes |

A visitor is a guest at once, without signing in. After signing in, the guest's conversations go to the account. Conversations and skills from before the accounts go to the first admin who signs in.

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

## Languages

The pages, statuses, errors and names of steps are in Polish or English. The buttons PL and EN are in the hub's menu and on the login page, and one choice works in every app. Until somebody chooses, the browser's language counts. An agent answers in the language of the message. Texts inside graphs are always in English. New texts are written in both languages with [language](packages/language).

## How a task goes

```mermaid
flowchart LR
  Page -- message --> Hub
  Hub -- 1. writes it down --> DB[(SQLite)]
  Hub -- 2. queues it --> Redis[(Redis, BullMQ)]
  Redis --> Worker
  Worker -- 3. which agent? --> Router
  Worker -- 4. asks --> Agent
  Agent -- steps, cards, text --> Worker
  Worker -- progress --> Redis
  Redis -- live view --> Page
```

- **The hub has a queue of its own** for choosing agents and for its own answers, so it can say what is going on, or stop a task, while all agents are busy.
- **A page can be closed.** The worker is a program of its own, so the work goes on, and the page shows it again when it comes back. Only "Zatrzymaj" ends it.
- **Two matters in one message** go to two agents at the same time. Matters for the same agent go one after another. An open confirmation card holds back only its own agent.
- **Nothing repeats by itself,** so an order never goes out twice. The worker takes a task with a database write that succeeds only once. After a crash the task is marked as interrupted.

## What is inside

- **The hub as an agent:** ask what it offers, who takes a matter, what is going on or what was done, or tell it to stop a task. The model reads only facts from the program, points to tasks by number, and code does the stopping. It decides by itself: what the user wants done goes to the agents at once. Only an order still needs a click on its card.
- **Chat:** the chosen agent and the reason are above each answer. A wrong choice can be handed over to another agent.
- **Plots:** the panel next to the chat is the agent's own editor in a frame. It waits while the agent works on the plot.

  ![The plot editor next to the chat](apps/hub/docs/plot.png)

- **Graphs:** each agent sends a graph of how it is built, and every real run can be replayed on it.

  ![A run replayed on the agent's graph](apps/hub/docs/graph.png)

- **Skills:** instructions that a user writes once on the "Skille" page and gives to chosen agents. They work in that user's conversations, or in everyone's when an admin shares them. The hub sends them with each task. A saved version never changes: an edit, also going back to an old text, adds a new one. Every run keeps the versions that its agent got, so each version shows how many answers it gave and how many of them were bad.
- **Marks:** a bad answer goes with a short reason to a list on the "Oceny" page, and one click makes a test case of it in `apps/hub/.local/cases`. In `apps/hub`, `bun run eval` runs the cases about a wrong choice of agent, `bun run eval:hub` the ones about the hub's own answers; the others belong to the tests of the agent.
- **Phone:** the list of conversations and the plot open over the chat.

## Adding an agent

An agent needs two addresses, `GET /api/agent` and `POST /api/agent/chat`, and an entry in `apps/hub/src/lib/agents/registry.ts`. The protocol is an AI SDK UI message stream with a few parts of its own, described in [docs/protocol.md](apps/hub/docs/protocol.md).

## What the hub saves

Conversations with their owners, the task log and the marks are in `apps/hub/.local/hub.sqlite`, and test cases in `apps/hub/.local/cases`, both outside git. Deleting a conversation deletes its runs, but not the test cases made from it. The agents save on their side what they always save.

## Checks

```sh
bun run test        # every app and package; no model, but a real Redis and worker
bun run typecheck
bun run build
bun run test:e2e    # after the build: every app in a real browser, with a fake model
```

The browser tests need Chromium once: `bunx playwright install chromium` in `apps/hub`. Northdesk has none. Those of writing-assistant use its fixed port 3010, so stop that agent first. `bun run e2e` in the folder of an app runs only its own.

GitHub Actions runs all of this on every push, the browser tests of each app in a job of its own. When one fails, its screenshots and Playwright traces (writing-assistant has only screenshots) are kept with the run for 7 days; `bunx playwright show-trace trace.zip` opens a trace.

In the folder of an app: `bun run eval` for runs on a real model. One agent alone starts with `bun run dev` in its folder.

## License

[MIT](LICENSE). Data in `apps/pc-builder/catalog` and `apps/parcel-analysis/fixtures` comes from other sources, see the README of each app.
