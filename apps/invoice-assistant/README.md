# Invoice assistant

The Invoices of an accounting Office in one list, whichever Source they came from. Each person gets an Office of their own with three Companies, filters its Invoices, opens one, and can restore the data at any time.

**Everything is made up:** companies, people, addresses, amounts. Tax numbers start with 00, as in Northdesk. There is no connection to KSeF or to any other real service.

It is the first part of an agent that is being built. It does not answer questions yet and is not in the hub's chat.

![The list of Invoices and one of them open](docs/screen.png)

## Run

`bun run start` in the top folder starts it with the whole system. Alone it needs only Postgres and the login:

```sh
bun install
bun run --cwd ../.. database                  # the shared Postgres, in its own terminal
bun run --cwd ../auth start                   # the login, in its own terminal
bun run --cwd ../auth admin you@example.com   # once: the first account
bun run dev                                   # http://127.0.0.1:3060
```

No model is needed. Settings are in `.env.example`; none has to be set.

```sh
bun run test                   # the API over HTTP, with a real Postgres
bun run typecheck
bun run build && bun run e2e   # the screen in Chromium; first: bunx playwright install chromium
```

## How it is built

```mermaid
flowchart LR
  Browser --> Web[web: Next.js, 3060]
  Hub -. frame .-> Web
  Web -- /api/* --> API[api: NestJS, 3070]
  API --> DB[(Postgres, schema invoices)]
  API -- who is it? --> Auth[(auth, 3050)]
```

- **`api`** owns the data and all rules. **`web`** only shows them and passes `/api/*` on under its own address. `shared` has the types of both.
- **Both listen only on 127.0.0.1**, and the API takes a browser's request only from the screen.
- **Login:** a page of its own needs an account. In the hub's frame (`?embed=1`) a guest is enough. Only the hub may show the frame.
- **Every row belongs to a person.** Data of somebody else looks like something that does not exist.
- **Money is in whole grosze**, in the database and in the API. Only the screen turns it into złoty.
- **The address of the page** holds the filters and the open Invoice (`?company=…&month=2026-12&state=to_check&source=ksef&invoice=…`), so a link shows the same view.

| Address | What it does |
|---|---|
| `GET /api/office` | the Companies, and the months that have Invoices; the first visit makes the Office |
| `GET /api/invoices?company=&month=&state=&source=` | the list from the newest, with sums of sales and of costs; rejected Invoices are not in the sums |
| `GET /api/invoices/:id` | one Invoice with its sides and lines |
| `POST /api/office/restore` | the demo data again; the screen asks before it |

## Demo data

It is in `api/src/office/demo.ts`: what each Company sells and buys every month. Dates are counted from the day on which the Office is made or restored, in Polish time: the current month and three before it, and nothing from the future. A restore on the same day gives exactly the same data. On another day the dates and numbers of Invoices move, and the ids stay, so links keep working.
