# database

The one Postgres of the whole system. Each app has a schema of its own in it, and nobody reads the tables of another app. Two are shared, and the hub reads both: every app writes to `usage` through [model-usage](../model-usage), and the login and the invoices to `audit` through [audit-log](../audit-log).

| Schema | App | What is in it |
|---|---|---|
| `auth` | apps/auth | accounts, sessions, guests, limits |
| `hub` | apps/hub | conversations, messages, tasks with their history and marks, artifacts with their versions, skills |
| `parcel` | apps/parcel-analysis | the plot projects of each person, the plant species of the garden planner |
| `usage` | packages/model-usage | one row for each model call: tokens, cost, time, for whom; never what was written |
| `audit` | packages/audit-log | who signed in, and who opened, took, changed or removed an Invoice; never what was in it |
| `northdesk` | apps/northdesk-sales-assistant | customer accounts, orders, recounts, quality, scenarios |
| `invoices` | apps/invoice-assistant | the Office of each person: its Companies, Invoices with the passages of their documents, closed Findings, messages to the Companies, and imports with the original files |

pc-builder and writing-assistant keep nothing of their own and write only to `usage`. Tasks that wait are in Redis; a finished one stays in `hub.runs`.

## Where it runs

`bun run start` starts Postgres from npm by itself, with its data in `.local/postgres` and its address, together with a password made on the first start, in `.local/database.url`. `bun run database` starts only the database, for an agent that runs alone. With `DATABASE_URL` every app uses a Postgres of yours instead.

## Look inside

Any Postgres program opens the address from `.local/database.url` (`cat .local/database.url`). With Docker the database has no port on the computer; `docker compose exec database psql -U agent_hub` opens it.

## Backups

```sh
bun run backup before-release          # in the top folder; the words name the copy
bun run backup:restore .local/backups/<file>.sparseimage <empty folder>
```

- **It works while the system runs.** Postgres makes a base backup of itself, so nobody has to stop, and the waiting tasks of Redis are copied with it.
- **The copy is one encrypted disk image** (AES-256, `hdiutil`) in `.local/backups`, or in `BACKUP_DIR`. It works only on macOS and only for the database that `bun run start` keeps.
- **It counts only after a trial.** A second Postgres starts from it on a free port, and the rows of every table are compared. A copy that fails is removed.
- **The password is in the keychain of the Mac**, under `agent-hub backup`, made with the first copy. Keep it in a password manager too: without it nobody opens the copies. To see it: `security find-generic-password -s "agent-hub backup" -w`. On another Mac give it as `BACKUP_PASSWORD`.
- **Restoring never touches the running system.** It unpacks `postgres`, `redis` and `database.url` into an empty folder. To go back to them, stop the system and put them in the place of `.local/postgres`, `apps/hub/.local/redis` and `.local/database.url`.
- **The keys are not in a copy.** Without those of the login everybody signs in again. Without `originals.key` of the [invoices](../../apps/invoice-assistant/README.md#imports) nobody opens their original files.

## In an app

```ts
const db = openDatabase({ schema: "parcel", migrations: ["CREATE TABLE projects (…)"] });
await db.all("SELECT * FROM projects WHERE owner = $1", [owner]);
await db.together(async (inside) => { … }, { lock: owner });
```

- Migrations run by themselves, once each, also when several programs start at once. A published one never changes; add the next one.
- `together` is a transaction. Work with the same `lock` goes one after another in all programs, and other work does not wait.
- `json()` prepares a value for a json column. `testDatabase()` from `database/testing` gives a test an empty database; put `database/preload` in the app's `bunfig.toml`.
