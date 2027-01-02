# auth

One login for the hub and every agent. NestJS on [Better Auth](https://better-auth.com), with accounts in the [Postgres](../../packages/database) of the whole system. Port 3050.

## The first admin

```sh
bun run --cwd apps/auth admin you@example.com
```

The database has to run: start the system first, or only the database with `bun run database`. The command asks for the password. For an account that exists it sets a new password and gives the admin role, so it also helps when the password is lost. Nobody can register alone: the other accounts are made by an admin, at `/accounts`. There an admin sees the role and the state of every account, and blocks or unblocks it in its row. Behind a name are the role and a new password. Guests are not listed. A block ends all sessions of the person. Nobody changes their own role or blocks themselves: the service refuses it, so one admin always stays. A block, the admin role and a new password are asked about once.

## Roles

| | guest | user | admin |
|---|---|---|---|
| Chat and own conversations | yes | yes | yes |
| Own skills | | yes | yes |
| Chat on the agents' own pages | | yes | yes |
| Everything else: runs, graphs, marks, accounts, Northdesk's back office | | | yes |

A guest is a visitor without an account, known by a cookie for 30 days. After signing in, what the guest made belongs to the account. Guests are made only when somebody opens a page, at most 60 in a minute. One who never came back within an hour, or whose session is over, is removed: without a password nobody can be that guest again.

## How an app knows who asks

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as App (hub or agent)
  participant L as auth
  B->>A: request with the session cookie
  A->>L: GET /api/identity/token (at most once in 30 s for a session)
  L-->>A: token for 5 minutes, signed: id, role, earlier guests
  A->>A: checks the signature with the public key
  A-->>B: answer, or 401 / 403
```

- **The cookie** is for the host `127.0.0.1`, so the browser sends it to every app on this computer, whatever the port. Under `localhost` it does not exist: pages move to the right address.
- **The hub works after the page is closed.** It then asks `POST /api/identity/act-for` for a token of that person, with a key from `.local/service.key` that only the hub reads.
- **A person comes only with the cookie.** An app accepts a token as `Bearer` only when the hub got it with its key, so a copied token is of no use after a sign-out or a block.
- **A page on another port** cannot use the cookie: an app accepts only its own address, and the ones it names in `origins`.
- **Only an admin names people.** A name stands beside decisions and orders, so nobody changes their own.
- **When the service does not answer, or does not give its keys,** an app answers 503 and nobody is signed out.
- **A sign-out, a block or a changed role** reaches every app after 30 seconds at the latest, and an open conversation after a minute. A task that the hub already gave to an agent is finished.

The apps do this with [auth-client](../../packages/auth-client).

## Inside

| Folder | What it does |
|---|---|
| `src/accounts` | Better Auth: accounts, sessions, roles, and which guest became which account |
| `src/identity` | The tokens for the other apps |
| `src/pages` | `/login`, `/accounts` for admins, and `/guest`, which gives a visitor a guest's session and sends them back |
| `src/pages/browser` | The styles and the small scripts of these pages |
| `src/core` | Settings, validation, errors, the check of the address |

The server draws the pages as HTML, so the mode and the language from the cookies are there before the first paint. Their styles, scripts and font come from [ui](../../packages/ui) and [language](../../packages/language): the service puts them together in memory when it starts (`src/pages/assets.ts`), so there is no build step. After a change in `src/pages/browser` or `ui`, start the service again. The pages may load only files of this service, and nothing written inside the page itself runs or styles it.

On `/accounts` the address says who is open beside the list (`#u-…`), so the browser's Back works on a phone, where the person takes the place of the list. After a change the page takes only the new state of the accounts from the server, and what is typed stays.

## Events

Sign-ins, also failed ones, sign-outs and every change of an account go to the [log](../../packages/audit-log), which an admin reads in the hub. A failed sign-in names the account when there is one, and never what was typed.

## On a server

The apps answer only on this computer today. What the login already has for a server: over `https://` the cookie is secure, `AUTH_SECRET` and `AUTH_SERVICE_KEY` replace the files with keys, and `AUTH_IP_HEADER` makes the limits of sign-ins and new guests count for each visitor behind a proxy. The proxy must replace that header, not add to it, because a visitor could otherwise write a new address each time. It must also pass on the public `Host`.

What is missing: apps on subdomains (the cookie and the checks of the origin work for one host), and one limit of new guests for all copies of the service: today each copy counts its own.

Known limits:

- `AUTH_URL` is four things at once: where the apps call the service, who signs the tokens, the name of the cookie, and where people are sent. A server needs an inner and a public address.
- All apps accept the same tokens (one audience), so a token for one agent also works at another.
- The apps get the session cookie itself, so each of them has to be trusted with it.
- The conversations and plots of a removed guest stay in the tables of the hub and the plot agent, where nobody can reach them.
- What a guest made is handed over by a check at every request, not once at the sign-in.

`bun run test` runs the whole service over HTTP with an empty database. `bun run e2e` opens the pages in a browser, with made-up people, on port 3081.
