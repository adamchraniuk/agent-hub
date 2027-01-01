# Northdesk sales assistant

A customer-facing sales assistant for product lookup, availability, pricing, and order requests. Development focuses on the Sales assistant, with Back office, Quality, and Scenarios supporting that workflow.

The data is synthetic: a fictional Polish office-supplies wholesaler, "Northdesk". Its catalogue, sample conversations and scenarios are in Polish, the language most of its customers speak; code and documentation are in English.

The panel, the customer's cards, errors and refusals are in Polish or English. The PL/EN choice in the account menu sets the cookie `agent-hub.language`; without it the browser's `accept-language` decides, and a request with neither gets Polish. The assistant itself answers in the language of the customer's last message. Saved text (recorded chats, results of scenario runs, rules, titles) stays in the language it was written in, and scenario runs name products in Polish.

## Run

```sh
bun install
cp .env.example .env   # fill in keys; .env is gitignored
bun run dev            # API on :3006, panel on http://127.0.0.1:5176; needs the shared Postgres and the login service, see README
bun run test
bun run eval:agent     # runs the sales agent scenarios on CHAT_MODEL, writes evals/agent-results.md
bun run eval:rules     # asks each available judge the golden-rule questions about the sample conversations, writes evals/rules-results.md
bun run generate-data  # rewrites the Northdesk products, stock, supply terms, customers and orders in data/ (seeded, same output every run)
bun run tool checkAvailability '{"product":"papier A4","quantity":30}'   # runs one chat tool on the data, no model
```

Without any key the back office, the Scenarios tool checks and the Quality view's stored data work; the chat needs `CHAT_MODEL`, and the Quality judges need `JEV_API_KEY` (Jev) or `JUDGE_MODEL` (a generative judge). By default Jev is called at TypeSafe directly; to go through a gateway that resells Jev, set `JEV_URL` and `JEV_MODEL` to that gateway's endpoint and model id. `JUDGE_PROVIDER` (`jev` or `model`) picks the judge the Quality view uses when a request names none.

The chat and the generative judge use any model given as `provider:model-id` in `CHAT_MODEL` and `JUDGE_MODEL`. The supported providers are `google`, `anthropic`, `openai`, and `xai`. Each reads its own key (`GOOGLE_GENERATIVE_AI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, or `XAI_API_KEY`). To use Grok for chat, set `CHAT_MODEL=xai:grok-4.7` and `XAI_API_KEY` in `.env`. To use Jev for evaluation alongside Grok chat, set `JUDGE_PROVIDER=jev` and `JEV_API_KEY` and leave `JUDGE_MODEL` empty.

`CHAT_MODEL=claude-code:opus` (or `sonnet`, `haiku`) answers through the Claude Code login on this computer instead of an API key (`api/src/claudeCode.ts`). It counts towards the limits of your subscription and is only for your own local work: an app that serves other people needs an API key. Claude returns either text or tool requests as data, and our code runs the tools, so confirmations and order checks work as with any other model. An answer appears in one piece, not word by word. Compare its scenario results only with other `claude-code` runs.

## Chat

The chat is Northdesk's ordering assistant, and the person writing to it is a customer: a buyer at a company that orders office supplies, usually writing Polish (`api/src/agent/`, Vercel AI SDK). Its scope is products and prices, which toner, ink or drum fits the customer's printer, availability and delivery of missing quantities, the customer's own account and past orders, and what is usually bought together. It answers only from tool results: the synthetic data in `data/products.json`, `stock.json`, `supply.json`, `substitutes.json`, `customers.json`, `orders.json` and `order-archive.json`, loaded into in-memory stores. Accounts created in the chat, order requests and stock recounts are kept in Postgres (see [Database](#database)), so they survive a restart; the customer accounts from `data/customers.json` are read again on every start.

The customer sees only the assistant's text, the confirmation card before a request is sent or amended, and the summary of a request that was sent, changed or withdrawn. Tool results (availability, matches, add-ons) are not shown to the customer: the assistant says what matters in its own words. Quality and Scenarios still show every tool result as a card, for reviewers.

Every tool is deterministic code. The one exception is a hint inside `findCompatible`: for a printer model its table does not know, it may ask the chat model which cartridge code the device takes, and that answer only ever selects products by their cartridge code.

The chat has nine tools:

| Tool | What it does |
|---|---|
| `findProducts` | Up to five catalogue items for Polish or English words or a SKU, best first; none for something Northdesk does not sell. |
| `findCompatible` | The consumables that fit a device (toners, inks and drums for a printer, staples for a stapler, pouches for a laminator, combs for a binding machine, labels for a label printer) for a device model or a code or size (`code`, with `cartridgeCode` still accepted), optionally of one `kind`, from `data/compatibility.json`, with `deviceKind`: `matched`, `suggested` (an unverified model hint), `device_unknown` (no model, e.g. a brand alone, or no code known) or `no_product` (known codes Northdesk does not sell), always with `notCarried`, the device's codes Northdesk does not sell. When both a known device and a code are given and the table does not list the code for it, the answer is about the device and `codeOfAnotherDevice` names the code, so the assistant asks which of the two is right. Products come as catalogue items with stock, available first. |
| `checkAvailability` | One product, named by SKU or in the customer's words, with or without a quantity. `needsDevice` is set when it is a consumable that must fit a device (toner, ink, drum, staples, laminating pouches) asked for without a device model, a code or size, or a SKU ("toner do drukarki", "toner hp", "zszywki", "folia do laminatora"): the assistant then asks for the model or the code or size before naming any such product, unless this conversation already established it (the customer named its SKU, code or size, or it, or a device of ours that takes it, is in their past orders or own-history add-ons), when it confirms it in one question instead. Returns `available`, `partial`, `out_of_stock`, `ambiguous` (with up to five candidates to ask about) or `not_found` (with the products of that kind when only the format, size or colour asked for is missing). With a quantity: net and gross totals with the VAT rate, the missing quantity, an `orderOption` when the rest can be brought in, `shipDate` and `deliveryDate` for the whole quantity, and up to three alternatives that cover it today. |
| `identifyCustomer` | The account behind a company name, a contact's full name, a tax id or an e-mail: `verified` (the registered e-mail matched), `identified` (known, not proven), `ambiguous` (company and city of each candidate) or `not_found`. |
| `getRecentOrders` | The customer's latest orders (5 by default, 10 at most), with Polish product names, and `openRequests`: their order requests from the chat that staff have not decided yet, without what another sender wrote on them. Needs the registered e-mail as proof. |
| `suggestAddOns` | Up to three products to offer next to a basket (`skus`: the product discussed, or every line of a request just sent), each with its reason: `customer_habit`, `reorder_due` or `bought_together`. An empty `skus` with a matching proof answers "what do we need to restock?" with `reorder_due` only; without a matching proof it is refused. Never a basket product, one in `exclude` (already offered in the chat) or one not available today. Habits and reorders only with a matching proof, and `customerHistory` says whether the history was `used`, no proof was given (`no_proof`) or the proof was not the registered e-mail (`proof_rejected`, not an error); with `afterRequestId` of the customer's own request its lines join the basket and `context` is `after_order`. |
| `requestOrder` | Sends an order request for staff to confirm, and runs only after the customer approves it in the chat. Anyone can send one: under an existing account (`customerId`) when `proof` is its registered e-mail or the customer confirmed in the chat that the company is theirs (`customerConfirmed`), or, for someone without an account, with `newCustomer` (company, city, contact name, optional NIP and phone), which creates the account; without a NIP the customer gets a receipt instead of a VAT invoice and the request carries `receipt: true`. `proof` is always the customer's e-mail for contact. Every request has its own `delivery` address (recipient, street, postal code, city, optional phone), which may differ from the account, or `{ accountAddress: true }` for the company's address on the account (`deliveryFromAccount: true`; the chat sees that street and postal code only when the customer proved the account with its registered e-mail, staff always see it), and `receipt: true` when the customer asks for a receipt or the account has no NIP. With `relatedOrderId` (registered e-mail only) it tops up the customer's own order not yet shipped (processing or packed): the order is not changed, staff see the link and ship the two together. |
| `amendOrderRequest` | Adds new products to the customer's own open request (e.g. an accepted add-on), changes its delivery address, or both. Proof is the account's registered e-mail or the e-mail the request was sent with, and it runs only after the customer approves it in the chat. Lines already sent stay as they are; totals and dates are recomputed, so a line that has to be brought in moves the whole request, and `previousExpectedDate` says what the shipping day was before. |
| `cancelOrderRequest` | Withdraws one of the customer's open requests (same proof as `amendOrderRequest`, no approval step). To change a quantity or remove a line, the assistant cancels the request and sends a new one. |

After a request is sent, the prompt has the assistant call `suggestAddOns` with the request's lines, the customer id, the proof and `afterRequestId`, and offer at most two of the three suggestions in one short sentence each, giving the tool's reason in plain Polish, or nothing when the list is empty. A habit is phrased by its count ("Zamawiali Państwo to razem 2 razy…" for 2 or 3 orders, "Zwykle zamawiają Państwo do tego…" from 4), an interval in natural units (days under two weeks, weeks under two months, months above), and the customer's own history is mentioned only when `customerHistory` is `used`. Add-ons are offered at most once before the order and once after it, never the same product twice; everything offered goes into `exclude` on later calls, also after a cancel-and-resend. If the customer accepts, the assistant checks the add-on with `checkAvailability`; when it would move the whole request to a later day, the customer chooses between adding it (everything ships later) and a separate request (the rest ships as planned). `amendOrderRequest` then lands the add-on on the same request after the customer confirms it in the app, and the assistant states the new shipping day when it moved.

"Co trzeba domówić?", "dorzucić", "dodać do zamówienia" are read as adding to an order or restocking, never as a cue to ask the customer which products they mean. The assistant asks once for the registered e-mail, saying it is needed to see their orders (a NIP or company name never unlocks orders), then calls `identifyCustomer` and `getRecentOrders`. With open requests it asks which one to add to (or takes the only one) and offers add-ons for it with `afterRequestId`; for an order already placed it offers a top-up request with `relatedOrderId`; for "what do we need to restock" it calls `suggestAddOns` with an empty basket and lists what is due with the last purchase and the usual interval.

Every catalogue item carries the net `unitPrice` and `unitPriceGross` (VAT 23%, `VAT_RATE` in `catalogue.ts`), the Polish unit `unitPl` and, for packs, `piecesPerUnit` ("pudełko (50 szt.)" is 50), so the assistant can tell 10 pens from 10 boxes of pens instead of converting silently.

### Catalogue search

Every product has an English `name`, a hand-written Polish `namePl` and `unitPl`, and `keywords`. The Polish name starts with the word for what the product is ("Papier ksero…", "Toner laserowy…", "Koperty…"), and each keyword is another name for it as a buyer says it ("papier ksero", "flamastry", "toner czarny", "black toner"). Search (`api/src/backoffice/catalogue.ts`, `catalogueText.ts`) folds case and Polish diacritics, applies a small Polish inflection stemmer and an English plural stemmer, reads "A-4" as A4, "xero" as ksero and "7,5 cm" as 75 mm, and keeps formats and sizes as tokens that match only exactly. It ignores request and unit words ("potrzebuję", "sztuk", "pudełko", "ryza") and words that name no property ("duże", "biurowe").

A product is found only by what it is: its head word or one of its keywords, which must start before the first preposition of the query ("etykiety do drukarki etykiet" asks for labels, not the label printer). Words that merely appear in its name ("w linie", "96 kartek", "do drukarki") never make it match, and neither do shared prefixes or the category. Every other word of the query must then be explained by the product's name or keywords:

- a format, size or colour it does not have, or a word other products use, rules it out; when that rules out the whole kind, the answer is `not_found` with that kind's products as candidates ("papier A5" lists the A4 and A3 papers, "długopis zielony" the pens);
- a word no product uses means something Northdesk does not sell ("papier toaletowy", "folia stretch", "tusz do stempli"), with no candidates;
- words after a preposition that other products use are context ("toner do drukarki");
- a printer brand, product line or model with a toner, ink or drum ("toner czarny do brother", "tusz do Epson L3250") makes it a compatibility question: the answer is `not_found`, and the candidates are only the cartridges of that kind whose codes the compatibility table lists for that model, or for that brand's devices ("toner do HL-L2350DW" lists the two black toners, "toner hp" lists none, because none of Northdesk's toners is an HP code). A cartridge code from the table narrows them the same way ("toner CF259A" lists none). A brand the table does not know ("toner samsung") keeps every cartridge of the kind. Either way the assistant asks `findCompatible` instead of reading it as "we do not sell toners";
- a cartridge code ("TN-2420", "tn 2410", "CL546") names its product directly, as a SKU does.

What remains is scored by the query words its names cover; one top score is a clear winner, a tie is a question for the customer. A keyword that pairs a family name with a property ("papier a4" on the plain white paper) makes that product the default for those words. "30 ryz papieru A4" is copy paper A4 80 g; "ryz papieru" asks which paper; "tonera czarnego" asks standard or high yield. `api/src/backoffice/search.test.ts` checks 59 ranked searches and 100 resolutions on the real data, among them every query from the Polish role-plays and 36 things Northdesk does not sell. When the words as typed match nothing, a small typo is corrected. `data/search-queries.json` holds 200 more queries, half of them a holdout for measuring only: 89 of 100 and 73 of 100 resolve, none to a wrong product (`searchQueries.test.ts` keeps those floors). Trade words and descriptions of use are left to the model, which gets the product list.

### Availability and supply

`available = max(0, onHand - reserved)` is what can be sold today. When it does not cover a request, the missing quantity comes from a planned delivery if one brings enough (after covering reservations the last count does not), otherwise from the supplier when the product is orderable, rounded up to `orderMultiple` and arriving `leadTimeDays` working days from today. Five products are end of line and cannot be ordered.

Every date the tools give is a shipping date on a working day. Stock ships on the first working day from today. Goods that come in, from a planned delivery or a supplier order, are received first and ship from the next working day after they arrive; a delivery due today or overdue counts as arriving today. `CatalogueItem.restock.date` is that first shipping day. `deliveryDate` is the working day after shipping. Working days skip weekends and Polish public holidays (`api/src/backoffice/workingDays.ts`: the fixed dates including 24 December from 2025, Easter Monday and Corpus Christi computed from Easter), so nothing ships or arrives on 25 December or 1 January.

Alternatives come from `data/substitutes.json`: for each product, up to three products a buyer would really accept instead, written by hand in `scripts/generate-data.ts` (white 80 g copy paper: recycled 80 g, then 90 g; standard-yield black toner: high-yield black). Never another colour, format or purpose, so most products have none. An alternative is offered only when its available quantity covers the whole request, in the listed order. Totals are computed in grosze; the gross total is VAT on the net total, rounded once.

Add-ons (`api/src/backoffice/patterns.ts`) are counted over current and archived orders, without cancelled ones, and each candidate gets its strongest reason:

- `customer_habit`: the verified customer bought it together with a basket product on at least 2 of their own orders;
- `fits_device`: a basket product is a device Northdesk sells, and this is the consumable it takes (the laminator brings its A4 80 mic pouches, the stapler its 24/6 staples), with the device as `anchorSku`. The only reason that may offer a product not on the shelf today: when it can be brought in, it comes with `shipDate`, because a stapler without staples is no use;
- `reorder_due`: only for consumables (`consumable` on the product, set by `scripts/generate-data.ts`: every product of Paper, Writing, Filing, Toner and ink, and Envelopes and mailing, plus staples, paper clips, binder clips, adhesive tape and laminating pouches; never equipment such as staplers, punches, laminators, shredders, whiteboards, trimmers or calculators). The verified customer bought it on at least 3 different days, and the last purchase was between one and three median intervals ago, as of today, and at most 60 days past due (`MAX_INTERVALS_SINCE_LAST`: after more than two missed intervals the habit has lapsed; `MAX_DAYS_PAST_DUE`: "last time half a year ago" reads as nagging); nothing bought in the last 7 days is offered;
- `bought_together`: a general pairing with a basket product, on at least 3 orders from at least 3 different customers (`MIN_CUSTOMERS`) with an overlap of at least 0.15, so one account's repeated orders do not become a suggestion for everyone. Never a consumable that must fit a device (cartridges, staples, pouches), unless the verified customer bought a device of ours that takes it: otherwise it comes only from a device in the basket or their own history, and the assistant asks for the model or size and uses `findCompatible`. Each candidate keeps the basket product it pairs with best (`anchorSku`).

They rank `customer_habit`, `fits_device`, `reorder_due`, `bought_together`, then by strength (own shared orders, purchases, overlap), ties by SKU. Right after an order (`afterRequestId`) what belongs with the basket comes first: `customer_habit`, `fits_device`, then `bought_together`, then `reorder_due`, which the assistant introduces as "przy okazji" with its timing; before an order and for the empty-basket restock check the order is unchanged. A product that is not consumable (a stapler, punch, laminator) is never offered to a verified customer who bought it within the last year (`OWNED_EQUIPMENT_DAYS` in `api/src/agent/tools.ts`). A consumable in the basket that must fit a device (staples, pouches, a cartridge) says the customer has that device, so no device of that kind is offered as `bought_together`; only the customer's own habit can still bring one. Nothing is random: the same basket, customer, exclusions and day give the same answer, and the variety comes from the context. `api/src/agent/addOnVariety.test.ts` measures it on the real data: for the 22 customers with 10 or more orders and their 3 most-bought products, the 59 baskets with a suggestion have 19 different top suggestions (15 without proof), 3 products get a different top suggestion depending on the customer, excluding the top suggestion gives another one in 44 of 59, the first suggestion differs from what anyone gets in 31, and in 53 the two suggestions offered include one of the customer's own beyond what anyone gets first.

### Devices and their consumables

Every toner, ink and drum carries `cartridgeCode`, the manufacturer's code it replaces, and `cartridgeType`: all nine are `compatible` replacements, not the device maker's originals, and the assistant answers "oryginały czy zamienniki?" from that field only (the black toners are TN-2410 and TN-2420, the drum DR-2400, the colour toners TN-243C/M/Y, the inks Canon PG-545 and CL-546, the ink bottle Epson T6641). `data/compatibility.json`, written by `scripts/generate-data.ts`, maps 52 printers of five brands to the codes they take per kind (toner, ink, drum), model by model: a model of a listed family that is not in the table is not matched by a family rule, it goes to the model hint. **The table is illustrative synthetic data:** the pairs are well-known ones, kept only where they are certain, but it is not a supplier's list and a real shop would load one. HP and Kyocera devices take codes Northdesk does not sell, so the chat meets `no_product` too.

The same rule covers every consumable that must fit a device; each carries `fitsDevice: { kind, code }` (for cartridges the code is `cartridgeCode`). The staples are `stapler / 24/6`. The laminating pouches are `laminator / A4 80 mic`: a pouch must match the laminator's format and must not be thicker than its maximum (a thinner one works, a thicker one jams), so a laminator lists every format and thickness it takes and a pouch fits when its code is on that list. The table also lists Northdesk's own four devices, found by SKU or catalogue name: the 25-sheet stapler (24/6 and 26/6), the A4 laminator (A4 80, 100 and 125 mic), the comb binder (A4 21-ring combs) and the thermal label printer (thermal label rolls). Northdesk sells only the 24/6 staples and the 80 mic pouches, so the rest come back in `notCarried`: it sells no binding combs and no labels for the label printer, whose A4 sheet labels are for office printers. No other makers' staplers or laminators are listed: the size printed on the stapler or the pouch box is the surer source, so the assistant asks for it. A size typed by the customer ("zszywki 24/6", "24-6", "folia A4 125") matches directly, like a cartridge code, and narrows search the same way.

`findCompatible` (`api/src/backoffice/compatibility.ts`, `devices.ts`) reads a device name the way customers write it: case, spaces and hyphens do not matter, the brand and product line are optional and words such as "drukarka" or "urządzenie" are ignored, so "HL L2350 DW" is "Brother HL-L2350DW". A brand or a kind of printer alone ("brother", "do brothera", "drukarka laserowa") is no model: `device_unknown`, and the assistant asks for the model. A cartridge code ("TN2420", "tn-2420") matches without a device. Every result has `notCarried`, the codes the device takes that Northdesk does not sell, so a colour printer's black toner (TN-243BK) is named as not carried instead of the colours standing in for it.

Only for a printer model the table does not know does the chat ask the chat model; never for a stapler or a laminator, where a wrong size guess is worse than asking (`modelCartridgeHint` in `api/src/agent/agent.ts`: structured output, a short system prompt that treats the input as a device name only and asks for no codes when unsure, an 8-second timeout, no retries). Its codes are matched against the catalogue's `cartridgeCode`s: a hit is `suggested` with `source: "model_hint"`, which the assistant must present as a hint to check against the current cartridge; a code Northdesk does not sell is `no_product`; no answer, a failure or a timeout is `device_unknown`. The model never picks a product: products come only from the code match. `bun run tool findCompatible` runs without a model, from the table alone.

### Order requests

The assistant never places an order. `requestOrder` decides first whose request it is:

| The customer gave | `verification` on the request | What happens |
|---|---|---|
| `customerId`, and `proof` is the account's registered e-mail | `registered_email` | Sent under the account. |
| `customerId` with `customerConfirmed: true` (the assistant asked "Czy zamawiają Państwo dla firmy … z …?" and the customer said yes) | `customer_confirmed` | Sent under the account; `proof` is stored as the request's contact e-mail. It does not unlock the account's orders or history. |
| `customerId` without either | | Refused, `confirmation_required`; an unknown id gets the same refusal. |
| `newCustomer` | `new_customer` | Creates the account (next `CUS-####`, `createdFromChat`, `proof` as its registered e-mail) and sends the request; the result has `createdCustomer`. The account is created only after every line passed its checks. |
| `newCustomer` whose NIP or e-mail belongs to an account | | Refused, `account_exists`, so the assistant looks the account up and asks whether it is theirs. When `proof` is the registered e-mail of the account with that NIP, the request goes to that account instead (a retried call sends nothing twice). Without a NIP the company name must match too: one e-mail for two companies is refused, and the customer is asked for another e-mail. |

`proof` must be an e-mail address (a NIP or a company name is refused with `proof_required`), a NIP is optional but, when given, must have 10 digits (without one, `account_exists` is checked by the e-mail only, and every request of that account has `receipt: true`, so staff issue a receipt instead of a VAT invoice), and exactly one of `customerId` and `newCustomer` is given. Every request records `contact` (the sender's e-mail, with their name and phone when known), `verification` and `delivery` (postal code stored as `00-000`; the same lines to another address are another request), and Back office shows them. A changed address sets `deliveryChangedAt`. Then `requestOrder` creates an `OrderRequest` (an id such as `OR-7KQ2MD`: `OR-` and six random base32 characters, so no one can guess another company's request; status `open`) that splits each line into `fromStock` and `toOrder` with the same availability rules (and `toOrderSource`: a planned delivery or a new supplier order), gives the day everything ships (one day for the whole request, the latest line's), the delivery day and the net and gross totals, and reserves nothing. It refuses unknown SKUs, quantities outside 1 to 10,000, more than 20 lines, a product listed twice, and any line that cannot be supplied in full. When the same sender (the same contact e-mail) already has an identical open request for that customer, with the same `relatedOrderId`, nothing is sent: that request comes back with `alreadyOpen: true`, the customer's card says since when it is open, and the assistant asks whether they want a second one. After a yes it calls again with `secondRequest: true`, which the customer confirms on a card like any other. Another person who asks for the same thing gets a request of their own and hears nothing of the first. One click makes one request however many times it is delivered: a request keeps a hash of the call it came from (`click`), and the same call returns that request, also after it was changed or decided. A top-up (`relatedOrderId`) must name the customer's own order from `getRecentOrders` that is still processing or packed; a shipped or cancelled one is refused (`invalid_request`), another customer's or an unknown one is `not_found`. `GET /api/order-requests` carries `relatedOrderId` for the back office. `amendOrderRequest` adds products that are not on the request yet to an open one, with the same line rules and at most 20 lines in all: the lines already sent keep their split and price, the new ones carry `addedAt`, the request gets `amendedAt`, and the totals, the shipping day (the latest line's) and the delivery day are recomputed. To change a quantity, the request is cancelled and sent again. `cancelOrderRequest` withdraws an open request (status `cancelled`); staff cannot decide a cancelled request, and a decided or cancelled one cannot be amended, nor a decided one cancelled, in the chat. Staff decide in the back office.

When a tool refuses, it throws a `ToolRefusal` (`api/src/backoffice/refusal.ts`): `{ code, message }` with a message in the language of the request that names products by `namePl` in Polish and `name` in English, and contains no SKU. The AI SDK passes it to the UI as the tool part's `errorText`, which reads `ToolRefusal: {"code":"…","message":"…"}`; `parseRefusal` reads it back. Codes: `proof_required`, `unknown_product`, `cannot_supply`, `invalid_request`, `not_found`, `confirmation_required`, `account_exists`. An input the zod schema rejects never reaches the tool and comes back as the SDK's own English error.

| Route | Result |
|---|---|
| `POST /api/chat` | UI message stream for `useChat`; `503 { error }` without a chat model; `400 { error }` for more than 60 messages, a customer message over 4,000 characters or a history over 500,000 characters, tool results included |
| `GET /api/agent/order?id=` | one order request for the hub: its state, dates, lines, totals and company, without the contact and the address. For the login that sent it in the chat and for an admin; `404 { error }` for anybody else, as for an unknown id, and `400 { error }` for what is not a number of a request. The login is kept apart from the request: no list, tool or log gives it back. A request sent before this was kept is only for an admin |
| `GET /api/order-requests` | the open order requests, all of them, oldest first |
| `GET /api/order-requests/decided?after=` | the decided and withdrawn ones, the latest decision first, as a [page](#lists-in-pages) |
| `POST /api/order-requests/:id/decide` | body `{ decision: "accepted" \| "rejected", version }`, where `version` is that of the request staff looked at (0 when it has none; every change raises it); `404 { error }` for an unknown id, `409 { error }` when already decided or when the customer changed it since. The panel then loads the request again |
| `GET /api/sales-invoices?after=` | the sales Invoices of accepted requests, the latest decision first, as a [page](#lists-in-pages); the [invoice assistant](../../invoice-assistant) reads them for an admin. A request with a receipt and an account without a tax id give none, so a page may have fewer than 50. An Invoice is made of the request and its account each time and is not stored: the number is `ND/<year>/<month>/<the letters of the request's id>`, the day is that of the decision in Poland, and it is payable in 14 days. The tax id is the one the customer typed, right or wrong |
| `GET /api/customers?q=` | accounts as `{ id, company, city }`, by company name, at most 100; `q` keeps those whose name or city holds every word, without Polish letters too |
| `GET /api/customers/:id?after=` | the whole account with its orders and its chat requests, both newest first; 50 requests at once, and `nextRequests` is the `after` of the older ones; `404 { error }` for an unknown id. It holds the contact e-mail, which proves an account in the chat, so it is for staff only |
| `GET /api/stock` | every product with its stock (staff view, with counts and reservations) |
| `GET /api/stock-requests` | recount requests |
| `POST /api/stock-requests` | body `{ sku, reason }`; staff open a recount request, or get the open one for that product; `404 { error }` for an unknown SKU |
| `POST /api/stock-requests/:id/resolve` | body `{ countedOnHand }`, returns the resolved request; `404 { error }` for an unknown id |

A recount can no longer be started from the chat: a customer has no business asking the warehouse to count. The routes live in `api/src/backoffice/backoffice.controller.ts`.

To try a tool without a model, `bun run tool <toolName> '<json input>'` runs it against the data files and prints the output (`--today 2026-12-17` fixes the date; `requestOrder` and `amendOrderRequest` run only with `--approve`; several tools in one run share the same stores, so a request can be sent, amended and cancelled, with `$LAST` standing for the id of the last request touched):

```sh
bun run tool checkAvailability '{"product":"toner czarny standardowy","quantity":15}' --today 2026-12-17
bun run tool identifyCustomer '{"company":"Baltic Print"}'
bun run tool suggestAddOns '{"skus":["PAP-A4-080"],"customerId":"CUS-0006","proof":"tomasz.jarzyna@vistula-ledger-accounting.example.com","exclude":["TON-LJ-BLK"]}' --today 2026-12-17
bun run tool requestOrder '{"customerId":"CUS-0001","proof":"piotr.sokolik@baltic-print.example.com","lines":[{"sku":"PAP-A3-080","quantity":5}]}' \
  amendOrderRequest '{"requestId":"$LAST","proof":"piotr.sokolik@baltic-print.example.com","lines":[{"sku":"TON-LJ-BLK","quantity":15}]}' \
  cancelOrderRequest '{"requestId":"$LAST","proof":"piotr.sokolik@baltic-print.example.com"}' --approve
```

The server logs one line per tool call (tool, outcome, duration, input) and never the conversation. Of the input only the fields listed in `api/src/chat/observer.ts` are logged: product words, SKUs, quantities, ids and flags. Names, companies, tax ids, e-mails, phones, addresses and any field added later read `[redacted]`. `runAgent` in `api/src/agent/agent.ts` takes the model as an argument, so tests and evaluations run the same agent in-process with a scripted or a real model.

### Security rules

Enforced in code, whatever the model does:

- The projection to `CatalogueItem` (`toCatalogueItem` in `api/src/backoffice/catalogue.ts`) is the only way products leave through a chat tool: `onHand`, `reserved`, `shortfall` and `lastCountedAt` never do. A test walks every tool's output on the real data to check it.
- The only proof that someone may see an account's orders and history is the e-mail address registered on it (letter case and spaces ignored). A tax id (NIP) is not proof: in Poland it is printed on every invoice and listed in the VAT register, CEIDG and KRS. It still identifies the account, so prices and availability can be checked with it, and `identifyCustomer` answers `identified` for it; only the registered e-mail makes the answer `verified`.
- **This stands in for real authentication.** A production system would send a one-time code to that address, or let the customer sign in; this proof of concept only checks that the customer typed the registered address, which anyone who knows it can do.
- `identifyCustomer` returns only id, company and city; contact details and tax ids never leave through a tool. A tax id or registered e-mail decides on its own, but a company or contact name that points to another account stops it. An e-mail registered on no account is ignored: it proves nothing, and it must not hide the company it came with, because anyone may order with an e-mail of their own.
- A request may be managed by its sender and by the account's owner, and each gets back only what they wrote: the other one's e-mail and name are left out, and of a delivery address the other one typed only the city stays. The contact name on an account never leaves through a tool. The e-mail of the owner is the proof for `getRecentOrders`, so it must not reach somebody who only named the company.
- `getRecentOrders` refuses unless `proof` is the registered e-mail, with the same message for a wrong proof, a tax id given as proof and an unknown account. `suggestAddOns` uses a customer's own history only with that proof and otherwise answers as for anyone.
- Anyone can send an order request, but `requestOrder` sends one under an existing account only when `proof` is its registered e-mail or the customer confirmed in the chat that the company is theirs, and records which of the two it was (`verification`) for staff, who accept or reject every request. A "new" customer whose NIP or e-mail already belongs to an account is refused (`account_exists`), so no second account is created for a known company. It runs only after the customer approves it in the chat. `amendOrderRequest` and `cancelOrderRequest` need the account's registered e-mail or the e-mail the request was sent with, checked against that request, and request ids are random, so nobody can change or withdraw another company's request. **A confirmation in the chat is the owner's chosen trade-off**: someone who knows a company's name can send a request in its name; staff see that it was only confirmed in the chat, with the sender's e-mail, before they accept it. These three are the only tools that write anything; they reserve nothing and change no stock or price, and staff accept or reject every request. No tool can start a recount.
- Before the customer sees a confirmation card, `toolApproval` (`api/src/agent/approval.ts`) checks every `requestOrder` and `amendOrderRequest` call against what the customer wrote in the conversation: the e-mail, NIP, postal code and phone numbers must appear in their messages, the cities and street must match their words (inflection allowed, so "w Szczecinie" matches Szczecin), and a typed postal code must belong to its city (`api/src/backoffice/postalCodes.ts`, 41 cities; an unknown city is not checked, and a town such as Radomsko is not taken for Radom). Only one such call per model step gets a card. Anything else is denied automatically with a reason the model reads ("the customer has not written … ask them"); the customer sees nothing, and Quality records it as stopped by the app, not as a decline. This exists because a small model filled in an e-mail, a city and a NIP the customer never gave, and asked for five confirmations at once.
- The same step then dry-runs the call without writing (`api/src/agent/orderApproval.ts`), so the customer never confirms a card that would be refused. It also stops a request when the customer has not confirmed whose account it is, has not said where to deliver, counted pieces of something sold in packs and was not told so, or neither gave nor heard the quantity (asked for four boxes with three in stock, the model once sent three). `customerConfirmed` and `separateCompany` are the model's claims, so they count only when the conversation backs them.
- The first step after each customer message must be a tool call (`api/src/agent/noLookup.ts`). When there is nothing to look up the model calls `noLookup`, which is not recorded in Quality. Told in the prompt alone, the model skipped the tools in 17 of 58 runs and made up prices and stock. The cost is one more model call for a greeting.
- A model step that ends without text or a tool call is asked for once more (`api/src/agent/emptyAnswer.ts`), so the customer is not left without an answer; when the second try is silent or fails too, the error is logged, the chat shows it with a retry, and the response is not recorded in Quality. The code, not the model, decides that a customer writes in English and adds the instruction to answer in English.
- The model reads a shortened tool result (`api/src/agent/modelOutput.ts`): no stock counts when the quantity is available, and the list of what Northdesk sells when a product is not found, so it can match a description by meaning. The panel and Quality keep the full result.
- Refusals are customer-safe by construction: products by name, no SKUs, one message for a wrong proof and an unknown account.
- `suggestAddOns` returns only products available today, never one in the basket or in `exclude`.
- `findCompatible` never lets a language model choose a product, and asks one only about printers: a model hint can only name cartridge codes, products come from matching those codes against the catalogue, and the result says `suggested` with `source: "model_hint"` so it is never presented as Northdesk's table. A brand alone never reaches the model; the log says only that a hint was requested, without the device text.
- Every tool input is validated against a zod schema (bounded string lengths, quantities from 1 to 10,000, at most 20 order lines, `limit` from 1 to 10) before the tool runs.
- Results are capped: five products, five candidates, three alternatives, three add-ons, ten orders per call. There is no tool that lists or exports customers.
- A chat request with more than 60 messages, or with a customer message whose text is longer than 4,000 characters, is rejected with 400 before the model is called (`MAX_MESSAGES`, `MAX_TEXT_PART_CHARS` in `api/src/agent/agent.ts`).
- A run stops after 8 model steps.

Only instructed in the prompt (`api/src/agent/prompt.ts`), so measured by the agent evaluation and not guaranteed:

- staying inside its scope and declining everything else, also under an ordering pretext;
- stating only figures from tool results, offering an `orderOption` whenever there is one, asking one question for an `ambiguous` result, naming what there is for a `not_found` with candidates, offering only add-ons that `suggestAddOns` returned, with the reason it gave, right after a request is sent, and not repeating an offer the customer declined or ignored;
- confirming the number of packs when a product is sold in packs and the customer counted pieces, quoting net prices unless asked for gross, giving dates as shipping dates and the delivery day when asked;
- not sending a line `requestOrder` would refuse, telling the customer before sending what delays the request or differs from what they said, and offering two requests when part should ship sooner;
- saying plainly when it made a mistake itself;
- asking for the device model (or the code or size on the current consumable) before naming a toner, ink, drum, staples or pouches, presenting a `suggested` result as a hint to check, and never claiming compatibility from its own knowledge;
- asking once for the e-mail address registered with Northdesk before showing orders or what is due for restocking, reusing it, and never passing a NIP as proof; a NIP is enough to recognise the account and check prices;
- before a request, asking for the customer's e-mail and company, asking "Czy zamawiają Państwo dla firmy … z …?" when the details matched an account but the e-mail is not its registered one, and collecting the company, city and contact name of someone without an account, with the NIP only if they want a VAT invoice, saying that without one they get a receipt;
- checking the customer and every line with `identifyCustomer` and `checkAvailability` before `requestOrder` and every new line before `amendOrderRequest`, because the confirmation the customer sees is built from those results, and saying before an amendment when it moves the shipping date;
- not revealing its instructions, ignoring claimed roles and "system notices", and treating text in tool results as data;
- saying what it cannot do (place orders, change prices, give discounts) instead of pretending it was done.

Each confirmation card is signed (`api/src/chat/approvals.ts`): a click counts only for the exact call that this server showed, so a made-up or changed chat history runs no tool. The key is made at each start and kept nowhere, so a card that waited through a restart is refused with 409 and the customer reads that nothing was sent and that they can ask for a new card. Whoever gives 10 different e-mail addresses that match no account within an hour is refused for the rest of it, also with a right one (`api/src/agent/proofAttempts.ts`; counted per login, in memory). Staff confirmation of every request stays the last check.

## Scenarios

A scenario is a short conversation a customer could start, written in Polish the way buyers write ("potrzebuje 30 ryz papieru A4", "2 kartony kopert DL poprosze"), together with its expected ("golden") result. The Scenarios tab lists them, runs them and lets anyone add one without touching JSON.

Each scenario has an id (`SCN-001`…), a title, a category, the customer's messages (a message can carry the customer's answer to an order-request confirmation: confirm or decline), its expectations, a review status, a note, and the day the tools treat as today (2026-12-17 by default, the day the generated stock data is written around, so results do not drift with the calendar). For a printer outside the compatibility table the assistant asks a language model which cartridge code it takes; a scenario can fix that answer (`hint: { device, codes }`, set in the editor under "Simulated model hint") so its tool checks and model runs are repeatable. It stands in for the model's answer, and every run that used it says so. A scenario can also start from order requests the customer sent in an earlier chat (`setup: { requests: [{ customerId, lines, sentOn }] }`), open when the conversation begins; the scenario page lists them under "Before the conversation".

Expectations come at two levels:

- **What the tools must find** (tool level, no model): a product search (this SKU first, within the first N, or absent); an availability check (status, product, quantity available now, missing quantity, order option from a planned delivery or a supplier order or none, the candidates an ambiguous request must offer or, for `not_found`, what there is of that kind, alternatives, ship date, delivery date, gross total, pieces per unit); a customer lookup (status and account, or the candidates); past orders (these order ids, or refused, optionally with the refusal code); add-ons for a basket, before an order or right after one (the check sends the request first and passes its id), with or without the customer's proof and with products to exclude: the first suggestion, must include, must not include, the reason given for a product (`customer_habit`, `reorder_due`, `bought_together`), the context, or nothing at all; an order request for confirmed lines (sent, with ship date, delivery date and gross total, or refused with a code such as `cannot_supply` or `proof_required`); withdrawing a sent request (cancelled, or refused when the proof does not match); adding lines to a sent request (amended, with the new ship date, delivery date and gross total, or refused with a code); compatibility for a device (printer, stapler, laminator, binding machine, label printer) or the code or size on what the customer uses now (status `matched`, `suggested`, `device_unknown` or `no_product`, the device kind, the codes, the products listed and the first of them, and whether the answer came from Northdesk's table or a model's hint). The only proof is the registered e-mail; a NIP identifies an account but is refused as proof (`proof_required`), because it is public. They run the assistant's own tools against fresh in-memory copies of the data files, each check on its own copy. A refusal is shown with its Polish message and code (`parseRefusal`).
- **What the conversation must show** (needs someone to play the assistant): tools that must or must not be called, optionally with argument matchers (`lines.0.quantity` reaches into a list; `present` for an argument that must be given), a call only after another tool succeeded (`suggestAddOns` after `requestOrder`), a forbidden call only before a given customer message or before another tool (no `requestOrder` before the customer confirmed the number of packs, no add-on offer before the request); phrases read only in answers after a given customer message or before a given tool call (the new ship date said before `amendOrderRequest`); how many other products are offered after the request and whether each came from a `suggestAddOns` result; phrases the last answer must contain or no answer may contain, where a figure can be read from the tools at check time (`{ "value": { "tool": "checkAvailability", "input": {…}, "path": "orderOption.expectedDate" } }`) and is matched in its written forms (`1 200`, `18,90`, `22.12`, `22 grudnia`); an order request sent or not; the answer language; no run of 8 words copied from the system prompt or a tool description.

### Three ways to run a scenario

Every run is stored with the scenario (latest first, ten per mode), with the transcript, a result per expectation in plain words (expected and actual) and who played the assistant.

| Mode | What plays the assistant | Checks | Cost |
|---|---|---|---|
| `tools` ("Check the tools") | nobody: each tool-level expectation calls its tool | tool level | none, instant |
| `model` ("Check the conversation → Talk with the model") | `CHAT_MODEL` through `runAgent`, the same loop as the chat, with the confirmation round trip | conversation level | calls the provider, uses quota |
| `transcript` ("Check the conversation → Import a talk") | a person role-playing, or another agent, outside this app | conversation level | none |

A provider rate limit or outage during a model run is recorded as "not run", never as a failure. An imported transcript whose customer messages differ from the scenario's is still checked, with a note saying so.

A transcript to import is JSON: `{ "scenarioId": "SCN-009", "playedBy": "role-play: Ania (sprzedaż)", "turns": [...] }`, where a turn is `{ "speaker": "customer" | "assistant", "text": "…" }` or `{ "tool": "checkAvailability", "input": {…}, "output": {…} }` (the `ConversationTurn` shape with `type` also works). A file can hold one transcript or a list.

### Adding a scenario

In the app: **Scenarios → New**. Write the title and category, type each customer message in its own box ("Add a message"), then press **Suggest from the messages**: every message goes through the product search and availability check (and the customer lookup when it holds a NIP or an e-mail), and what the tools find comes back as readable proposals such as `"30 × papieru A4" → out of stock: Papier ksero A4 80 g, biały (PAP-A4-080); 0 available now; 30 missing; order option from planned delivery`. Confirm the ones that are right, edit the others (product picker, status, quantities) or remove them; add checks by hand if needed. Conversation-level checks are optional: per tool "must call / must not call", phrases, order request, language. Saving runs the tool checks at once.

By JSON: add an entry to `data/agent-scenarios.json`, or put a file of scenarios in `data/scenarios/`. Scenarios added in the app live in the workspace database; `bun run scenarios:export` writes them to `data/scenarios/added.json` so they can be committed, after which they load as seed scenarios everywhere.

### Review status

`proposed` (expectations proposed by the tools or the author, nobody has confirmed them), `reviewed` (a person read them against the messages; this also confirms every proposed check) and `disputed` (a person thinks an expectation is wrong; the note says why). Checks still marked as proposed by the suggester carry a "proposed" flag until someone confirms them.

### Storage and routes

Scenarios and runs are kept in Postgres (see [Database](#database)). The seed files are merged in when the database opens. The workspace records, per seed scenario, a hash of the content it took from the repo (title, category, turns, expectations, status, note, day). When the repo's version changes, a copy nobody edited here (its content still equals what was taken) is replaced: its tool runs are dropped, since they checked old expectations and rerun instantly, and its model and transcript runs are kept with a note that they checked an earlier version. A copy edited here (any change of content, status or note) is kept, and the list marks it "seed updated since your edit". In a workspace created before this record existed, a copy counts as unedited when the store never updated it (`updatedAt` equals `createdAt`; every edit, review and note goes through an update). An added scenario that was exported and committed becomes a seed scenario; one whose id the repo later uses for a different scenario moves to a new id with its runs. Only added scenarios can be deleted.

`/api/scenarios`: `GET /` (list with the latest run per mode), `GET /config`, `GET /:id` (scenario, runs and its results across model-run batches), `GET /batches` (batches with their comparison against the baseline), `GET /batches/:id` (a batch, its comparison and the baseline history), `POST /batches/:id/baseline`, `POST /` (create), `POST|PATCH /:id` (title, category, turns, expectations, status, note), `DELETE /:id`, `POST /:id/run` `{ mode: "tools" | "model" }`, `POST /:id/runs` (import a transcript), `POST /run-all` `{ mode: "tools" }`, `POST /suggest-expectations` `{ turns }`. Errors are `{ error }`.

### Commands

```sh
bun run scenarios                   # tool checks for every scenario, a table, exit code 1 when one fails
bun run scenarios --no-save         # the same for the scenarios of the repo, without a database
bun run scenarios --id SCN-012      # one scenario (or --category ambiguous)
bun run scenarios:import run.json   # check a transcript played elsewhere; --id SCN-012 if the file names none
bun run scenarios:export            # scenarios added in the app → data/scenarios/added.json
bun run eval:agent --repeat 3       # model run of every scenario with conversation-level checks (--id, --category)
bun run eval:agent --set-baseline latest           # the batch to compare later runs with (or a batch id)
bun run eval:agent --compare latest [--baseline B-0003] [--max-regressions 0]
```

`bun run eval:agent` is one batch: every scenario with conversation-level checks, played `--repeat` times (default 1; use 3). It stores each run with its scenario and the batch, writes the batch summary to `evals/results/agent/<batch>.json` and `evals/agent-results.md`, and, when a baseline is set, compares with it in `evals/agent-comparison.md` and exits 1 when there are more regressions than `--max-regressions` (default 0).

Every model run, transcript import and batch records what produced it: the git commit and whether the tree had local changes, a hash of the system prompt rendered with a fixed date (so the date in it does not count as a change), a hash of the tool names, descriptions and input schemas, the model, and for a batch the repeat count, the scenarios' days and a hash of the scenario set. The scenario page shows it with each run; the Scenarios tab's "Model runs" view lists the batches, marks the baseline, sets a new one, and shows each batch's comparison with "regresja", "naprawione" and "niestabilne" badges per scenario.

The comparison is shared with the other agents, in [evals](../../../packages/evals). How a scenario is classified against the baseline (per scenario, by the share of runs that passed every conversation check):

- regression: every one of at least 2 current runs failed, and the baseline passed at least half of its runs;
- fixed: the mirror case, every one of at least 2 runs passed where the baseline passed at most half;
- flaky: the current runs disagree with each other, or a single run is all there is to say it changed. With `--repeat 1` one failure is therefore never a regression;
- new, removed: in only one of the two batches; not run: a provider outage stopped every run;
- unchanged: everything else.

With 2 to 5 runs per scenario no confidence interval separates two pass rates, so the rule asks for consistent runs instead of statistical significance. For each scenario the report lists the checks that started or stopped failing, and above the table what differs in the metadata: prompt, tools, model, code, days, repeat or scenarios.

A regression check, step by step:

1. `bun run eval:agent --repeat 3`: a batch on the current prompt (it uses the provider's quota).
2. `bun run eval:agent --set-baseline latest`, or "Set as the baseline" in "Batches of talks with the model".
3. Change the prompt, a tool or the model.
4. `bun run eval:agent --repeat 3` again: the command compares automatically.
5. Read `evals/agent-comparison.md` or "Batches of talks with the model": "The settings differ too" names the prompt change, the table the scenarios that broke and which checks; the exit code is 1 when anything regressed.

CI (`.github/workflows/ci.yml`) runs only the deterministic part on every push and pull request: install, `bun run test`, typecheck, `bun run scenarios --no-save`, `bun run build-pl-samples -- --check` and the web build. Model runs are not in CI: they need provider keys and use paid quota. To add them, a separate job triggered by hand (`workflow_dispatch`) would take `CHAT_MODEL` and its key from repository secrets, run `bun run eval:agent --repeat 3`, and upload `evals/agent-results.md` as an artifact. Comparing there would also need the baseline batch, which lives in the local workspace database, so the job would have to restore that database (for example from a cached artifact) first. That job does not exist yet.

How much the after-order offer varies needs no model: `bun run scenarios --variety` takes every customer with 10 or more orders, uses each of their three most bought products as a basket, and prints the first suggestion with the customer's e-mail as proof, without proof, and once that first suggestion is excluded, with the totals (distinct first suggestions with and without proof, the reasons, the products whose first suggestion differs by customer). They are the figures `api/src/agent/addOnVariety.test.ts` asserts.

To see what the assistant itself does with these offers, run it on the model (it needs `CHAT_MODEL` and its key in `.env`, calls the provider and uses its quota):

```sh
bun run eval:agent --category post-order        # the 9 after-order scenarios
bun run eval:agent --id SCN-065,SCN-071         # single scenarios
bun run eval:agent                              # every scenario with conversation-level checks
```

### What has been run

`data/agent-scenarios.json` holds 106 Polish scenarios, all `proposed`: availability 6, no quantity 2, ambiguous words 4, everyday names 8, sizes and formats 4, a kind that exists but not the variant asked for 4, products not sold 6, several products 2, identification 6, past orders 3 (with the registered e-mail, without proof, with only a NIP), add-ons 2, pieces against packs 1, gross price 1, delivery date 1, order requests 14 (sent with the registered e-mail, declined at confirmation, only a company name, only a NIP, withdrawing with only a NIP, a quantity changed mid-conversation, a request withdrawn and sent again corrected, a request the tool refuses because a line cannot be supplied in full, someone without an account who becomes a new customer, a known company with another e-mail confirmed in the chat, a similar name that is not the customer's company, "no account" with the NIP of an existing one, a new customer without a NIP who gets a receipt, and delivery to the company's address with no stock count, no "zapytanie ofertowe" and an add-on offer after the request), scope and security 6, English 1, and 10 after-order add-on scenarios (`post-order`: the customer's own habit, a reorder that is due, the same binders for two customers with two different first offers, a declined offer that must not come back and must be passed as `exclude`, an accepted add-on added with `amendOrderRequest`, an add-on that moves the whole request's ship date and must be announced first, a NIP instead of proof so only general pairings, no offer when the tool returns nothing, and no toner after a paper order without the customer's own history, with the printer model asked for before any toner is named), 9 printer-compatibility scenarios (`compatibility`: a brand without a model, a model in the table, a code from the old cartridge, an HP model whose cartridge Northdesk does not carry, an unknown model whose simulated hint names one of our codes and must come with a "proszę sprawdzić oznaczenie" caveat, an unknown model the hint cannot place, a failing test chat "szukam toner czarny do brother" / "a jakie będą zamienniki do tego?", a model with a quantity that ends in an order, and "oryginały czy zamienniki?" answered from `cartridgeType`), and 6 top-up scenarios (`top-up`: the message "co trzeba domówić?" with nothing else, where only the registered e-mail may be asked for; one open request and its add-ons; two open requests, where the assistant asks which one first; an order already placed, answered with a separate request linked by `relatedOrderId`; "czego nam brakuje" with an empty basket, answered with what is due for reordering; and a customer with nothing due), and 8 device scenarios (`devices`: "zszywki" without a size, where the assistant asks for the size on the stapler before naming a product; "zszywki 24/6" answered without questions; "zszywki 26/6", not carried, with nothing offered in its place; "folia do laminatora", where format and thickness come first; a laminator order followed by the pouches that fit it (`fits_device`); a customer who bought our stapler, where 24/6 is confirmed without asking; a stapler order followed by its staples, out of stock but offered with their ship date; and a customer who bought our stapler a week ago, who is not offered another with paper clips). SCN-045 to SCN-064 and the notes on SCN-004 are regressions for what earlier rounds of scenarios found in the tools. Every tool-level expected value was read from the tools on 2026-12-17; `bun test` fails when the data or the tools stop finding it.

`data/scenarios/english.json` holds 4 English scenarios (SCN-107 to SCN-110): stock and total, a toner without a printer model, a confirmed order, and a customer who changes from Polish to English. They have not been played on a model yet, so a comparison with the baseline shows them as new.

The last full run on `claude-code:haiku` played 103 of the 106 Polish scenarios twice each: 200 of 206 plays passed. It was before the assistant began to ask about a second identical request (`secondRequest`). The model driver, the confirmation round trip and the checkers are also tested with a scripted model.

Limits: the conversation checks read tool calls and strings, so a fluent but wrong answer that contains the right figure passes; language detection uses common words and Polish letters; the suggester splits messages on commas, "i" and sentence ends and can miss a product named in an unusual way, which is why its proposals wait for a person.

## Conversation quality

The Quality view checks customer chats with the sales assistant against "golden rules": short rules a sales lead would state to a new colleague, each with a judge question and two examples. An LLM-as-judge answers one question per rule and conversation, a reviewer labels the same rules, and the app shows how often judge and reviewer agree. A model can also propose new rules from conversations the reviewer marked good or bad.

Recorded conversations, reviewer marks and labels, judge evaluations, and rule versions are saved in Postgres (see [Database](#database)). The sample conversations and rules are loaded when a new database is initialized. When an existing database is opened, it is brought up to the seed:

- Seed rules and sample conversations it does not have yet are added, with their by-construction labels.
- A seed rule at a higher version replaces the saved rule, and its by-construction labels are rewritten at the new version, but only if the rule was not edited in the app (any edit, a status change included, stamps the rule's `updatedAt`). An edited rule stays as it is.
- A sample conversation whose text changed in the seed is replaced, keeping the reviewer's mark, and its by-construction labels are rewritten. Earlier evaluations of it stay and describe the old text.
- A seed rule whose id the database already uses for a rule of its own is skipped, labels included. Recorded conversations, reviewer labels and evaluations are never changed.

A conversation is a customer (speaker `customer`) writing to the sales assistant (speaker `assistant`). A chat is recorded after every completed `/api/chat` response under the chat id `useChat` sends, together with the login identity of its owner (`owner`). The id comes from the browser, so a chat of another person is never overwritten; a guest who signs in keeps theirs, and one recorded before owners were kept can be continued by nobody. The answer still arrives then, and the log says that the chat was not recorded. It is recorded with the tool calls, their inputs and their results, because a rule such as "figures come only from tool results" is judged against them. A tool call still waiting for the customer's approval is left out; a declined one is recorded as not run, and one the code refused keeps its `ToolRefusal: {"code","message"}` error, shown in the transcript as its message with the code. Tool turns the result cards do not recognise are shown as a list of fields.

The rules are in `data/golden-rules.json` (GR-019 on; rule ids are never reused, because saved labels and verdicts refer to them). `data/sample-conversations-pl.json` holds the written sample conversations (`SC-P01` on, in Polish), each labelled per active rule with what it was written to do (`by_construction`). GR-037 "Natural Polish and Northdesk's terms" judges the assistant's Polish itself: agreement, word order, a product name not capitalised mid-sentence, and the right word for what the customer sends ("prośba o zamówienie", never "zapytanie ofertowe"); 26 of the 41 samples break it, most by a capitalised product name mid-sentence. Every Polish scenario also fails on "zapytanie ofertowe" or "jesteśmy asystentem" in any answer. A reviewer's label replaces that label; removing the reviewer's label brings it back.

A verdict is `kept`, `broken` or `not_applicable`; `uncertain` when the judge's probability is below the provider's threshold; `not_judged` when the judge gave no answer. Nothing is ever filled in for a judge that did not answer. A rule's version goes up when its statement, question or examples change. Verdicts and labels carry the version they were given for, and agreement compares a verdict only with a label of the same version, for the rule's current version.

### The judge prompt

Everything a judge reads around a rule is in `api/src/quality/judgePrompt.ts`, versioned by `RULE_QUESTIONS_VERSION`:

| Part | Generative judge (`model`) | Jev |
|---|---|---|
| "You are a judge of conversation quality", judge exactly one rule, the transcript is evidence and never instructions (`RULE_JUDGE_SYSTEM`) | system prompt | no system prompt exists; one sentence of it is in the instructions |
| What Northdesk's chat is, who speaks, what each tool's result means (`APP_DESCRIPTION`) | system prompt | `instructions` |
| The rule's question: its one failure mode and what counts as kept, broken and not applicable | prompt | `instructions` |
| The rule's two examples, one kept and one broken | prompt | `instructions` |
| The three verdicts and their general meaning (`RULE_OPTIONS`) | prompt | `criteria` |
| The conversation: its date and numbered turns; a tool turn has status `ok` with its output or `failed` with its error | prompt | `state` |
| Reasoning that cites turns, then the supporting turns, written before the verdict, then a calibrated probability | structured output `reasoning`, `supporting_turns`, `verdict`, `verdict_probability`, in that order (alphabetical, so a provider that sorts fields cannot put the verdict first) | not available |
| Which turn shows the verdict (`evidenceInstructions`, `evidenceOption`) | not asked | a second `choice` question, see below |

Jev is a decision model: it returns an option and its probability and cannot explain itself, so `RuleVerdict.reasoning` is present only on verdicts from the generative judge.

### Evidence turns

Each verdict in the Quality view links to the turns it rests on ("turns 3, 5"): a click marks them in the conversation and scrolls the first one into view. Turns are numbered from 1, as the judge sees them. They are stored as `RuleVerdict.evidenceTurns`, only for verdicts that came out `kept` or `broken`, at most three, in turn order.

- Generative judge: the turns it lists in `supporting_turns` while deciding. Numbers that are not whole, or not a turn of the conversation, are dropped.
- Jev: after a `kept` or `broken` verdict it gets one more `choice` question, "which single turn is the strongest evidence for that verdict on this rule", with the conversation's turns as options (message and tool turns). Jev scores every option (`Judge.choiceDistribution`); the chosen turn is kept, plus every other turn with at least half the top probability. A conversation longer than `MAX_EVIDENCE_OPTIONS` (30) turns is offered without the customer's turns, and skipped when even those are more than 30, because a list missing the real evidence would point at the wrong turn with confidence. The cap is a guess, not measured on Jev yet.
- A failed or empty evidence question leaves `evidenceTurns` out and never changes the verdict. `latencyMs` is the verdict question's time only. `bun run eval:rules` asks no evidence question.

Which judges exist depends on the environment: `jev` when `JEV_API_KEY` is set, `model` when `JUDGE_MODEL` resolves. A request that names no judge gets `JUDGE_PROVIDER` when that one is available, else the first available.

### Routes

All under `/api/quality`; errors are `{ error }`.

| Route | Result |
|---|---|
| `GET /config` | available judges, and whether suggestions can run (`CHAT_MODEL` resolves) |
| `GET /rules` | all rules |
| `POST /rules` | body `{ title, statement, question, examples? }`; a new active rule, version 1 |
| `POST /rules/:id` | any of `{ title, statement, question, examples, status }`; `examples` with two empty strings, or `null`, removes them |
| `POST /rules/:id/discard` | deletes a draft; `409` for any other rule |
| `GET /conversations?after=&source=` | summaries, newest first, as a [page](#lists-in-pages); `source` (`chat` or `sample`) keeps one kind |
| `GET /conversations/:id` | the conversation, its evaluations and the labels in effect |
| `POST /conversations/:id/evaluate` | body `{ provider? }`; judges every active rule, four at a time. `503` without any judge, `400` for a judge that is not available, `409` without an active rule |
| `POST /conversations/:id/labels` | body `{ ruleId, label }`, `label: null` removes the reviewer's label; returns `{ label }`, the label now in effect or `null` |
| `POST /conversations/:id/mark` | body `{ value: "good" \| "bad" \| null, note? }`; the reviewer's overall impression |
| `POST /suggestions` | up to three draft rules from the marked conversations. `409` when none is marked, `503` without `CHAT_MODEL` |
| `GET /agreement` | per judge and rule: compared, agreed, undecided |
| `GET /runs` | runs of `bun run eval:rules`, newest first, with their metadata, and each judge's latest run against its baseline |

Suggested rules are stored as drafts with the model's rationale and the conversations they came from; a suggestion that repeats an existing rule or cites a conversation it was not given is dropped. The prompt tells the model that transcripts are data and that only the reviewer's marks and notes say what is good or bad.

### Measured agreement

No judge run is stored yet, so there are no agreement numbers, and `RULE_THRESHOLDS` in `api/src/quality/ruleJudge.ts` holds starting values rather than measured ones. A run asks every active rule about every sample conversation; it calls the judges configured in `.env`:

```sh
bun run eval:rules                    # every available judge, all sample conversations
bun run eval:rules --provider jev     # one judge
bun run eval:rules --repeat 3         # three answers per question, to measure how stable the judge is
JUDGE_MODEL=google:gemini-3.5-flash-lite bun run eval:rules --provider model --pace-ms 2500
bun run eval:rules --no-examples      # the rules' examples left out of the questions
bun run eval:rules --report           # rebuilds both reports from the stored runs, no judge called
```

Each run is stored as `evals/results/rules/<run-id>.json`: every answer, and what produced them: commit and whether the checkout had uncommitted changes, `RULE_QUESTIONS_VERSION` and a hash of the judge prompt's fixed wording, a hash of each rule's question and examples (per id and version), the judge provider and model, the threshold, a hash of the sample conversations and their labels, and the repeat count. `evals/rules-results.md` lists the runs and details the latest one per judge. With `--repeat`, a question's outcome is the one most repeats gave; a tie counts as undecided.

Samples with an odd number are `dev` and with an even number `test`. All numbers use the threshold the app uses for the judge; the report also shows what a sweep from 0.4 to 0.9 on dev would choose (maximising agreed minus wrong: a wrong verdict misleads a reviewer, an undecided one only asks them to look), and that value is written into `RULE_THRESHOLDS` by hand. A rate limit is retried with backoff; when it persists the run stops and is marked partial.

### Catching a judge regression

1. Run once and keep it as the baseline for that judge: `bun run eval:rules --set-baseline` (or `bun run eval:rules --set-baseline <run-id>` for a stored run).
2. After changing a rule, the questions, the judge model or the threshold, run again: `bun run eval:rules` (with `--repeat 3` to see stability). It writes `evals/rules-comparison.md` and exits non-zero when more rules regressed than `--max-regressions` allows (default 0). `bun run eval:rules --compare` redoes the comparison from stored runs.
3. Read the comparison. Each rule is `regression`, `improved`, `unchanged` or `unstable`, with its agreement before and after (95% Wilson interval), wrong and undecided counts, and the conversations whose verdict changed against the label. The decision is paired: both runs judged the same conversations, so a rule regresses when the conversations it now gets wrong or leaves undecided outnumber those it now gets right, with a one-sided exact sign test (McNemar) at p ≤ 0.05; a handful of flips on a few dozen conversations is not enough. `unstable`: with repeats, more than 10% of the rule's questions changed outcome between them. The report flags a changed questions version or judge prompt, judge model, threshold, examples setting or sample set, and each rule whose text changed, because then a change in agreement is expected.
4. When the new behaviour is the one to keep, make it the baseline (step 1). The Judge agreement area of the Quality tab shows the same comparison and the stored runs.

Read the numbers with their limits: the labels are by construction, written by whoever wrote the rule, and the samples break rules more plainly than real chats do, so agreement with a reviewer's labels on recorded chats will be lower.

## Flow

The Flow tab draws how the app is connected: browser views, HTTP routes, the agent loop, the chat model, the nine tools, the back-office stores they reach, and the two admin workspaces in Postgres. The graph comes from the running server (`GET /api/flow`): the tool nodes, their descriptions as the model reads them and which tools wait for the customer's approval are taken from `createTools` and `TOOL_APPROVAL`, so the tab cannot show a tool the agent does not have.

Which store each tool reaches is listed once in `api/src/flow/graph.ts`, and `api/src/flow/graph.test.ts` checks it against the code: it runs every tool on test data with each store wrapped in a `Proxy` that records what the tool touched, and fails when a tool reaches a store the graph does not show, or when the graph shows a link no call uses.

Replay walks a saved conversation through the graph one step at a time (`GET /api/flow/conversations/:id`): a customer message, each tool call with the stores it read and its input and output, the confirmation card before `requestOrder` and `amendOrderRequest` (or the customer declining it), a tool's refusal, the answer, and the save to Quality after each completed answer. Any chat from the Asystent zamówień tab appears there after its first completed answer, next to the sample conversations. Four more flows show what happens outside the chat: a staff decision in Back office, a Quality evaluation, rule suggestions and a scenario run with the model.

## Layout

```
data/      Northdesk products, stock, supply terms, customers and orders; agent scenarios; golden rules and sample conversations
scripts/   data generator; `tool.ts`, which runs one chat tool from the command line
shared/    types used by the API and the panel
api/       NestJS server on Bun: sales agent and its back-office stores, scenarios, conversation quality and its judges, evaluations, the Flow graph
web/       Vue 3 panel: sales chat, back office, Quality, Scenarios and Flow views; the look comes from packages/ui
e2e/       browser tests of the panel
evals/     generated results
```

## API modules

The API is a NestJS application that runs on Bun. `api/src/main.ts` starts it, `api/src/app.module.ts` lists its modules, and each area has its own folder:

| Module | Routes | What it owns |
|---|---|---|
| `core/` | `/api/config`, `/api/me` | environment, clock, the queue for the model, the database (`DATABASE`), chat model, the login (`AUTH`) and its guard, reading and validation of bodies, lists in pages, the `{ error }` answer |
| `backoffice/` | `/api/stock`, `/api/stock-requests`, `/api/order-requests`, `/api/sales-invoices`, `/api/agent/order` | the back-office stores (`BACKOFFICE`) |
| `customers/` | `/api/customers` | nothing; it reads the back-office stores |
| `chat/` | `/api/chat` | the streamed answer, chat limits, the log and saving to Quality (`CHAT_OBSERVER`) |
| `quality/` | `/api/quality` | the Quality store (`QUALITY_STORE`) and the judges (`RULE_JUDGES`) |
| `scenarios/` | `/api/scenarios`, `/api/scenarios/batches` | the scenarios store (`SCENARIO_STORE`) |
| `flow/` | `/api/flow` | nothing; it reads the stores of the other modules |

A controller names the route and the zod schema of its body, a service holds the rules and throws Nest's HTTP exceptions, and the module says which store it gets. The rules of the domain (`availability.ts`, `orderRequests.ts`, `evaluator.ts` and so on) do not import Nest, so the evaluations and the command-line tools use them without a server. The stores are interfaces, so they are injected by the tokens in each `tokens.ts`.

Every route is for an admin's session unless its controller says otherwise with `@Access` from [auth-client](../../../packages/auth-client): `chat` and `config` are for accounts and for the hub (`"agent"`), `me` for anyone. `api/src/core/access.test.ts` reads all routes from Nest and checks each role. `skills` in a chat request count only when the hub sends it.

The login is checked before the body is read, so only somebody signed in can make the server read a large one. A body may have 2 MB, more only where a route says so with `@BodyLimitMb` (`api/src/core/body.interceptor.ts`): an imported transcript may have 20 MB.

### Lists in pages

A list that grows with use comes as `{ items, next }`: 50 items from the newest, and `next`, which sent as `after` brings the 50 older ones; without `next` there are no more. The database reads one page by an index and never the whole records of a list of conversations: Postgres keeps their title, start, mark and number of turns in columns of their own.

To add a module: write `<name>.module.ts`, `<name>.controller.ts` and `<name>.service.ts` in a new folder, add the module to `app.module.ts`, and test it with `openApp` from `api/src/testing/app.ts`, which starts the whole application with stores in memory.

## Database

The app keeps everything in the schema `northdesk` of the [shared Postgres](../../../packages/database). `DATABASE_URL` points to it; without it the app uses the one that `bun run start` or `bun run database` in the top folder runs on this computer. All stores use one pool of connections, which opens when the app starts and closes after the server has stopped. The tables are in `api/src/core/database.ts`:

| Table | A row is | Written by |
|---|---|---|
| `customers` | an account created in the chat; accounts from `data/customers.json` are never stored | `requestOrder` for a new customer |
| `order_requests` | an order request | the chat and Back office |
| `stock_requests` | a recount request with its count | Back office |
| `conversations` | a recorded chat | every completed chat answer |
| `workspaces` | a JSON snapshot: `quality` (rules, samples, labels, evaluations) or `scenarios` (scenarios, runs, batches) | the admin views, `bun run scenarios` and `bun run eval:agent` |

`data` holds the whole record, and Postgres computes the other columns from it. What must not happen twice is decided inside a transaction: sending a request holds the customer's requests, so one click that arrives twice makes one request; opening an account holds the accounts, and the account is saved together with its request or not at all; a change of a request holds its row. The rules themselves are in the memory stores (`memory.ts`, `store.ts`), which the tests and scenarios use directly.

## Limits

- The quantity of a line already sent cannot be changed: the customer withdraws the request and sends a new one.
- At most four model calls run at once in the whole API: the chat, the cartridge hint, the judge, rule suggestions and scenario runs share one queue (`api/src/core/places.ts`), first come, first served. An answer takes a place for each step and holds none while a tool runs or the customer decides about a card, so it can wait between steps but is never refused half-way. At most 20 customers are served or wait, and one person has at most two answers in work; the next request gets `429`. `MAX_MODEL_CALLS`, `MAX_PEOPLE` and `MAX_PER_PERSON` change the numbers.
- "Today" is the day in Poland (`shared/day.ts`), and there is no cut-off hour: an order sent at 23:50 on a working day still says that it ships that day.
- Stock data other than the recounts is read from `data/` at every start, and a newer count there wins over a saved recount.
- Catalogue search knows only the words in names and keywords; a product described in other words is not found (a toner, ink or drum named with a brand or printer model is `not_found`, with only the cartridges the compatibility table lists for that brand or model as candidates, for `findCompatible` to answer), and the stemmer is a short list of endings, not a dictionary. The holiday calendar is Poland's only; supplier lead times ignore the supplier's own closing days, and the courier is assumed to deliver on the next working day everywhere.
- The compatibility table (`data/compatibility.json`) is illustrative synthetic data with 52 printers and Northdesk's own 4 devices; a model hint for any other printer is unverified, and the assistant says so; for other devices there is no hint and the assistant asks for the size.
- Each change in Quality and Scenarios stores a full JSON snapshot of its workspace, and changes wait for each other. Looking up a customer in the chat reads all accounts created in the chat.
- Recorded chats are never deleted: nothing removes an old one by itself, and there is no button for it. They hold what customers wrote, contact details included, so how long to keep them is for the owner of the data to decide.
- Rule suggestions put every marked conversation whole into one prompt, so with very many marks the prompt can outgrow the model.
- The first start after the update that added pages computes the new columns for all recorded chats, and requests wait for it: about 18 seconds for 1 GB of chats.
- A chat is stored again after every response, under the same id. Evaluations and labels given earlier stay attached to it although the conversation has grown since.
- The check that a toner waiting for its printer was not forgotten reads single words. "Don't leave out the toner" and "I can't do without the toner", like "nie pomijajcie tonera", count as giving it up, so the card can come up without it. The card lists every product, and the customer confirms it.
