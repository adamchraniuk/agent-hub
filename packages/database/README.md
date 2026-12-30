# database

The one Postgres of the whole system. Each app has a schema of its own in it, and nobody reads the tables of another app. Only `usage` is shared: every app writes there through [model-usage](../model-usage), and the hub reads it.

| Schema | App | What is in it |
|---|---|---|
| `auth` | apps/auth | accounts, sessions, guests, limits |
| `hub` | apps/hub | conversations, messages, tasks with their history and marks, artifacts with their versions, skills |
| `parcel` | apps/parcel-analysis | the plot projects of each person, the plant species of the garden planner |
| `usage` | packages/model-usage | one row for each model call: tokens, cost, time, for whom; never what was written |
| `northdesk` | apps/northdesk-sales-assistant | customer accounts, orders, recounts, quality, scenarios |
| `invoices` | apps/invoice-assistant | the Office of each person: its Companies, Invoices with the passages of their documents, closed Findings, messages to the Companies, and imports with the original files |

pc-builder and writing-assistant keep nothing of their own and write only to `usage`. Tasks that wait are in Redis; a finished one stays in `hub.runs`.

## Where it runs

`bun run start` starts Postgres from npm by itself, with its data in `.local/postgres` and its address, together with a password made on the first start, in `.local/database.url`. `bun run database` starts only the database, for an agent that runs alone. With `DATABASE_URL` every app uses a Postgres of yours instead.

## Look inside

Any Postgres program opens the address from `.local/database.url` (`cat .local/database.url`). With Docker the database has no port on the computer; `docker compose exec database psql -U agent_hub` opens it.

## In an app

```ts
const db = openDatabase({ schema: "parcel", migrations: ["CREATE TABLE projects (…)"] });
await db.all("SELECT * FROM projects WHERE owner = $1", [owner]);
await db.together(async (inside) => { … }, { lock: owner });
```

- Migrations run by themselves, once each, also when several programs start at once. A published one never changes; add the next one.
- `together` is a transaction. Work with the same `lock` goes one after another in all programs, and other work does not wait.
- `json()` prepares a value for a json column. `testDatabase()` from `database/testing` gives a test an empty database; put `database/preload` in the app's `bunfig.toml`.
