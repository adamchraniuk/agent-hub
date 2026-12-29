# Agent Hub

One chat over four separate AI agents. The hub finds out what a message is about, gives it to the right agent and shows how the agent works, step by step. It also answers for the team itself: what it can do, what is in progress and what was done. It never does a specialist's work. The interface is in Polish.

![Two matters from one message, each with its own agent](docs/two-matters.png)

| Agent | What it does | Port |
|---|---|---|
| [northdesk-sales-assistant](https://github.com/adamchraniuk/northdesk-sales-assistant) | Orders office supplies; an order goes out only after a click on its card | 3006 |
| [pc-builder](https://github.com/adamchraniuk/pc-builder) | Chooses parts for a computer; code checks that they fit | 3030 |
| [parcel-analysis](https://github.com/adamchraniuk/parcel-analysis) | Lays out a house or a garden on a real plot | 3020 |
| [writing-assistant](https://github.com/adamchraniuk/writing-assistant) | Translates and corrects texts, with a reason for each change | 3010 |

The agents are apps of their own and work without the hub. One that is down does not stop the others.

## Run

```sh
bun install
bun run build
bun run start      # http://127.0.0.1:3040, Ctrl+C stops everything it started
```

One command starts the queue (Redis), the worker, the hub and the agents from the neighbouring folders that are not running yet. `bun run dev` does the same in development mode, `--no-agents` leaves the agents out. Docker is not needed: the first start builds Redis from source in `node_modules` (needs `make` and a C compiler). `REDIS_URL` points to a Redis of your own. Settings are in `.env.example`.

**It is a local tool without a login.** The router uses the Claude Code login on this computer (`claude-code:haiku`), which counts towards your subscription and is only for your own local work. An API key works too, for example `ROUTER_MODEL=anthropic:<model>`; the setting comes from [agent-models](https://github.com/adamchraniuk/agent-models), which all the agents share. `ROUTER_MODEL=rules` needs no model. `HUB_MODEL` can give the hub's own answers to another model.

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

  ![The plot editor next to the chat](docs/plot.png)

- **Graphs:** each agent sends a graph of how it is built, and every real run can be replayed on it.

  ![A run replayed on the agent's graph](docs/graph.png)

- **Skills:** instructions that the user writes once on the "Skille" page and gives to chosen agents. The hub sends them with each task. A saved version never changes: an edit, also going back to an old text, adds a new one. Every run keeps the versions that its agent got, so each version shows how many answers it gave and how many of them were bad.
- **Marks:** a bad answer goes with a short reason to a list on the "Oceny" page, and one click makes a test case of it in `.local/cases`. `bun run eval` runs the cases about a wrong choice of agent, `bun run eval:hub` the ones about the hub's own answers; the others belong to the tests of the agent.
- **Phone:** the list of conversations and the plot open over the chat.

## Adding an agent

An agent needs two addresses, `GET /api/agent` and `POST /api/agent/chat`, and an entry in `src/lib/agents/registry.ts`. The protocol is an AI SDK UI message stream with a few parts of its own, described in [docs/protocol.md](docs/protocol.md).

## What the hub saves

Conversations, the task log and your marks are in `.local/hub.sqlite`, and test cases in `.local/cases`, both outside git. Deleting a conversation deletes its runs, but not the test cases made from it. The agents save on their side what they always save.

## Checks

```sh
bun run test       # no model and no agents, but a real Redis and worker
bun run typecheck
bun run build && bun run e2e
bun run eval       # the router on the real model
bun scripts/record.ts   # records the agents' answers for the tests, see the file
```

## License

[MIT](LICENSE)
