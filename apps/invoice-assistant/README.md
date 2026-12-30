# Invoice assistant

The Invoices of an accounting Office in one list, whichever Source they came from. Each person gets an Office of their own with three Companies, filters its Invoices, opens one, imports new ones from a simulated KSeF, from XML files or, as an admin, from accepted orders of [Northdesk](../northdesk-sales-assistant), and can restore the data at any time.

**Everything is made up:** companies, people, addresses, amounts. Tax numbers start with 00, as in Northdesk. There is no connection to KSeF or to any other real service: what the screen calls KSeF is a simulation inside this app, and it says so.

It is the first part of an agent that is being built. It does not answer questions yet and is not in the hub's chat.

![The list of Invoices and one of them open](docs/screen.png)

## Run

`bun run start` in the top folder starts it with the whole system. Alone it needs only Postgres and the login; Northdesk is needed only to import its orders:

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
  API -- Invoices, originals, import jobs --> DB[(Postgres, schema invoices)]
  API -- who is it? --> Auth[(auth, 3050)]
  API -- accepted orders, as the admin who asks --> Northdesk[Northdesk, 3006]
```

- **`api`** owns the data and all rules. **`web`** only shows them and passes `/api/*` on under its own address. `shared` has the types of both.
- **Both listen only on 127.0.0.1**, and the API takes a browser's request only from the screen.
- **Login:** a page of its own needs an account. In the hub's frame (`?embed=1`) a guest is enough. Only the hub may show the frame.
- **Every row belongs to a person.** Data of somebody else looks like something that does not exist.
- **Money is in whole grosze**, in the database and in the API. Only the price of one unit may have a part of a grosz, as in the price of energy. Only the screen turns it into złoty.
- **The address of the page** holds the filters and the open Invoice (`?company=…&month=2026-12&state=to_check&source=ksef&invoice=…`), so a link shows the same view.

| Address | What it does |
|---|---|
| `GET /api/office` | the Companies, and the months that have Invoices; the first visit makes the Office |
| `GET /api/invoices?company=&month=&state=&source=` | the list from the newest, with sums of sales and of costs; rejected Invoices are not in the sums |
| `GET /api/invoices/:id` | one Invoice with its sides and lines |
| `GET /api/invoices/:id/original` | the file from which it was read, byte for byte |
| `POST /api/office/restore` | the demo data again, without the imports; the screen asks before it |
| `POST /api/imports/ksef` | asks the simulated KSeF for Invoices |
| `POST /api/imports/northdesk` | for an admin: the sales Invoices of the orders accepted last in Northdesk, at most 50 |
| `POST /api/imports/file?name=` | adds one file, which is the body of the request |
| `GET /api/imports` | the imports with their state, from the newest, and the Sources from which this person may import |
| `POST /api/imports/:id/retry`, `DELETE /api/imports/:id` | tries a failed import again, or removes it |

## Imports

```mermaid
flowchart LR
  KSeF[simulated KSeF] -- collect --> Jobs[(imports)]
  File[XML files] -- collect --> Jobs
  Northdesk[accepted orders of Northdesk] -- collect --> Jobs
  Jobs -- read, in a job --> Format[common format] --> Invoices[(invoices)]
```

- **A Source has two steps** (`api/src/imports/source.ts`). `collect` works while the person waits and gives the original documents. `read` works later in a job and turns one document into the common Invoice format. A new Source is a new adapter and changes nothing else.
- **Jobs wait in Postgres** ([ADR 0001](../../docs/adr/0001-invoice-imports-wait-in-postgres.md)), in one row with the original. Every program with the API takes them, and never two the same one. A program that works on a job keeps renewing its hold; when it dies, another one takes the job after a minute.
- **Three tries** for a failure that may pass. A document that is wrong itself fails at once, because another try would end the same way. The person sees why and can start it again.
- **Repeating is harmless.** The same document from the same Source is taken once. A file with an Invoice that a file already brought (the same seller and number) adds nothing, and is refused when its date or amounts differ. The same Invoice from two Sources is there twice.
- **An Invoice between two Companies of the Office** is added to both: a sale of one and a cost of the other. An Invoice of nobody in the Office is refused.
- **Limits:** 1 MB for a file, as in KSeF, and 200 imports in an Office. A file is known by its content, not by its name. XML with a `DOCTYPE` is refused, so entities are never read.

- **Northdesk** (`api/src/imports/northdesk.ts`) is asked over HTTP with the session of the person who imports, and never through its tables. Orders hold what other people typed, so only an admin gets them; everybody else has the prepared Invoices of Northdesk in the demo data. When Northdesk does not answer or answers something else, nothing is added. A living Invoice has six letters and digits at the end of its number, a prepared one has two digits, so they never meet. The day of sale is the day on which the order was accepted. `NORTHDESK_URL` says where Northdesk is.

Two files to try are in `samples`.

### What is read from FA(3)

The names of the fields come from the schema of the Ministry of Finance, [`schemat_FA(3)_v1-0E.xsd`](https://github.com/CIRFMF/ksef-docs/tree/main/faktury/schemy/FA), and the KSeF number from [its documentation](https://github.com/CIRFMF/ksef-docs/blob/main/faktury/numer-ksef.md). The samples and the documents of the simulated KSeF fit that schema with one exception: it does not allow a tax number that starts with 00, and all of ours do.

| Read | Fields |
|---|---|
| Sides | `Podmiot1`, `Podmiot2`: `NIP`, for a buyer also `NrVatUE` or `NrID`, `Nazwa`, `Adres` |
| Number and dates | `P_2`, `P_1`, `P_6` or `OkresFa` or `P_6A`, the last `Termin` in `Platnosc` |
| Sums, as the document states them | `P_13_1`, `P_13_2`, `P_13_3`, `P_13_6_1`, `P_13_7`, `P_14_1` to `P_14_3`, `P_15` |
| Lines | `P_7`, `P_8A`, `P_8B`, `P_9A`, `P_11`, `P_12`, `P_11Vat`; without the last one VAT is counted from the rate |

Refused, with the reason: a currency other than PLN, `RodzajFaktury` other than `VAT` (corrections, advances, simplified), rates other than 23, 8, 5, `0 KR` and `zw`, margin and other special procedures, and lines with gross prices only (`P_9B`, `P_11A`). Other fields are not read, but they stay in the original. A file is not checked against the whole schema.

## Demo data

It is in `api/src/office/demo.ts`: what each Company sells and buys every month. Dates are counted from the day on which the Office is made or restored, in Polish time: the current month and three before it, and nothing from the future. A restore on the same day gives exactly the same data. On another day the dates and numbers of Invoices move, and the ids stay, so links keep working.

The simulated KSeF (`api/src/imports/ksef.ts`) has six more documents that are not in the Office at the start. They are counted from the day of the Office too, so the same import brings the same Invoices on any later day.
