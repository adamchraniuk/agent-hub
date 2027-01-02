# Agent Hub

One chat, five AI agents. You write what you need, and the hub finds the right agent, shows its work step by step and keeps the history.

![The desk, with the Invoices and Plots apps in the column on the left: an order that waits for a click, a duplicate invoice with the way to the 14 matters of the invoices, a message that is not sent, an import that needs a company, and a plot that breaks rules with the way to the 2 plots](apps/hub/docs/chat.png)

## The agents

| | What it does |
|---|---|
| [Plots of land](apps/parcel-analysis) | Finds any plot in Poland, also from a PDF or a photo of an extract from the land register, reads its zoning and lays out a house or a garden on it. Neighbouring plots can be joined into one site. A garden gets real plants and 800 pieces to choose from, such as sheds, swings and furniture, and you can walk through it in 3D. You can also lay it out by hand, with a right click on the plan. Code checks each layout against the law. |
| [Office supplies](apps/northdesk-sales-assistant) | Answers a wholesaler's customers about products, stock and prices, and takes orders. An order goes out only after a click. |
| [PC builder](apps/pc-builder) | Chooses parts for a computer within your budget. Code checks that they fit together. |
| [Translation and correction](apps/writing-assistant) | Translates between Polish and English, corrects texts, and writes them shorter or more formally. You take or leave each fix. Also in a Chrome extension, without the shorter and formal versions. |
| [Invoices](apps/invoice-assistant) | Answers an accountant's questions about the invoices of several made-up companies: what is missing or wrong, costs and sales, and what stands in the documents. They come from accepted orders of office supplies, from a simulated KSeF, and from XML, PDFs and photos. Prepares a report of a month and drafts a message to a company, which only a person sends, simulated. Code finds and counts, and only a person approves. |

Each agent is an app of its own and works without the hub.

![A garden from the plot agent in 3D: a gazebo with a table, a corner sofa and beds](apps/parcel-analysis/docs/garden-3d.png)

## How it works

```mermaid
flowchart LR
  You -- message, files --> Hub
  Hub --> DB[(Postgres)]
  Hub --> Queue[(Redis queue)]
  Queue --> Worker
  Hub -- files, not kept --> Agents
  Hub -- what became of an order --> Agents
  Worker -- which agent? --> Router
  Worker --> Agents[Five agents]
  Agents -- steps, cards, text --> Worker
  Agents -- plots, orders, invoices, model costs --> DB
  Agents -- an accepted order becomes an invoice --> Agents
  Worker -- answers, artifacts --> DB
  Worker -- live progress --> You
  You -- plot editor and invoices, beside the chat --> Agents
```

- **The model decides, code checks.** Prices, stock, building rules and sums are calculated in code, not by the model. A number about invoices that code did not count never reaches you.
- **Files go in with the message.** Drop invoices into the chat as PDFs, pictures or XML, and the invoice agent says what became of each. Drop a document of a plot, and the plot agent finds the plot. When nothing tells whom a file is for, the page asks. The hub keeps only the names.
- **Work goes on without you.** Close the page and come back: the answer is there. Two matters in one message go to two agents at once.
- **Results stay.** Computer builds, texts, month reports and messages to companies are kept as artifacts with every version, and you can go on from any of them. A plot opens with its current project.
- **The invoices and the plots are apps too.** Their screen takes the whole page, each place in it has an address, and a question beside it goes straight to their agent. Beside an open plot project the field says which project the question is about.
- **Your conversations stay at hand.** A column on the left of every page lists them by day, says in which one an agent works, and folds to icons.
- **The desk shows what waits for you.** Orders without a decision, findings, drafts, invoices to check and plots whose every design breaks a rule come from all agents in one list. Of the invoices and of the plots it shows the first matter each, and the way to the rest in the app. The number at the desk adds up the matters of the apps that wait for you now and every other row of the list; what you put off is not in it, but the app still counts it, and the desk says so. A button leads to the decision. Things that are alike share one row. On the desk itself you can put a thing off until a day, or close a finding as fine with a reason, and take both back. It never approves, orders, sends or pays.
- **An order is a form.** Type another quantity, and you see at once the sum, what comes from the shelf and what must wait. The agent gives the date, and nothing goes out without your click.
- **One matter, one trail.** From an order you can follow its amount, quantity and company through the invoice, the month report and the message. The hub asks the agents each time and saves nothing of it.
- **One database.** Accounts, conversations, artifacts, tasks, plots, orders and invoices are in one Postgres, each app in a schema of its own.
- **One login.** Guests chat, users also write their own skills for the agents, admins see everything.
- **Polish or English.** You choose the language of the screen, and an agent answers in the language of your message.

Every real run can be replayed on the agent's own graph:

![A run of the plot agent replayed on its graph](apps/hub/docs/graph.png)

## Run it

You need [Docker](https://www.docker.com) and a model: an API key or a Claude subscription.

**With your AI agent.** Paste this to Claude Code, Codex, Cursor or another agent that can use a terminal:

```
Run https://github.com/adamchraniuk/agent-hub for me on this computer. Clone it if it is not here, and follow its AGENTS.md step by step.
```

**By yourself:**

```sh
cp .env.example .env            # choose the model here
docker compose up -d --build    # http://127.0.0.1:3040
docker compose exec agent-hub bun run --cwd apps/auth admin you@example.com   # once: your admin account
```

It is a local tool: only your computer can open it. To run it without Docker, see [how it works](docs/how-it-works.md#start).

### Save the key of the invoices

The files of uploaded invoices are encrypted in the database. You do not have to make the key: the program makes one at its first start. **Save a copy of it in your password manager.** Without the key nobody can open those files again, and it is in no backup.

```sh
cat apps/invoice-assistant/.local/originals.key                                # without Docker
docker compose exec agent-hub cat /data/invoice-assistant/originals.key        # with Docker
```

- **Never put it in git or in a chat.** The `.local` folders are already outside git.
- **Lost the file?** Put the saved key back in the same place and start the system again. The program makes no new key while there are files that need the old one.
- **Without the key** the list, the sums and the answers still work, but new files wait and the originals do not open.

What is encrypted and what is not: [invoice assistant](apps/invoice-assistant/README.md#imports). Encrypted backups of everything, on macOS: [database](packages/database/README.md#backups).

## What it is built with

Bun, TypeScript, Next.js, NestJS, Vue, AI SDK, BullMQ on Redis, Postgres, Better Auth.

```
apps/hub                        chat, router, queue, skills, artifacts, trails   :3040
apps/auth                       one login for every app                  :3050
apps/parcel-analysis            plots of land                            :3020
apps/northdesk-sales-assistant  office supplies                          :3006, panel :5176
apps/pc-builder                 PC builder                               :3030
apps/writing-assistant          translation, Chrome extension            :3010
apps/invoice-assistant          invoices of an accounting office         :3060, API :3070
packages/                       database, login check, graphs, languages, models, model costs, the log of who did what, evaluations, opening of documents, the drawing of a computer, look: shared by the apps
```

`bun run test`, `bun run typecheck` and `bun run test:e2e` check everything. Run them before a merge to `staging`, because GitHub Actions does it only for `main`: in a pull request to it and after every push. There it also builds the Docker image and starts it.

More: [how it works](docs/how-it-works.md) · [protocol for a new agent](apps/hub/docs/protocol.md)

## License

[MIT](LICENSE). Some data in `apps/pc-builder/catalog` and `apps/parcel-analysis/fixtures` comes from other sources, named in the README of each app.
