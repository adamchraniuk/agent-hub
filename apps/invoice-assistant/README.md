# Invoice assistant

The Invoices of an accounting Office in one list, whichever Source they came from. Each person gets an Office of their own with three Companies, adds more of them from Invoices, filters the Invoices, opens one, imports new ones from a simulated KSeF, from XML files, PDFs and pictures or, as an admin, from accepted orders of [Northdesk](../northdesk-sales-assistant), and can restore the data at any time. Code checks the Invoices and shows only what needs attention; the person looks into it, approves or rejects, can take a decision back at any time, and takes a CSV.

**Everything is made up:** companies, people, addresses, amounts. Tax numbers start with 00, as in Northdesk. There is no connection to KSeF or to any other real service: what the screen calls KSeF is a simulation inside this app, and it says so.

Files can also come with a message in the hub's chat, and the answer says what became of each.

A person can also ask about the Invoices: in the hub's chat, with this screen beside it, or in the field at the bottom of the screen. It also finds what stands in the documents. The agent only answers, prepares the Month Report and drafts a Company Message. While it writes, the person goes on with other matters: the matter says that a draft is being written and then leads to it, and the way back leads to the same matter. A person edits the message and sends it with a click, and the sending is simulated: nothing leaves the computer. The agent cannot approve, reject, take a decision back, correct, send or delete anything.

![What needs attention, and an Invoice open at the place where its VAT is wrong](docs/screen.png)

## Run

`bun run start` in the top folder starts it with the whole system. Alone it needs only Postgres and the login; Northdesk is needed only to import its orders:

```sh
bun install
bun run --cwd ../.. database                  # the shared Postgres, in its own terminal
bun run --cwd ../auth start                   # the login, in its own terminal
bun run --cwd ../auth admin you@example.com   # once: the first account
bun run dev                                   # http://127.0.0.1:3060
```

Only questions, PDFs and pictures need a model. As in the other agents, it is the Claude Code login on this computer (`claude-code:haiku`), which counts towards your subscription, until `MODEL` in `.env` names another one ([agent-models](../../packages/agent-models)). With `MODEL=none`, or when the model does not answer, the chat says so, PDFs and pictures wait, and everything else works. Settings are in `.env.example`; none has to be set.

```sh
bun run test                   # the API over HTTP, with a real Postgres
bun run typecheck
bun run build && bun run e2e   # the screen in Chromium; first: bunx playwright install chromium
bun run eval --model claude-code:haiku --files 12   # how well a real model reads; uses your limit
bun run eval:questions --model claude-code:haiku    # how well a real model understands questions; uses your limit
bun run eval:search            # how well the contents are searched; without a model
bun run eval --set-baseline latest                  # later runs are compared with this one
bun run eval:talks --model claude-code:haiku        # whole conversations; uses your limit
bun run eval:files             # only writes the made-up files of that check to .local/evals
```

## How it is built

```mermaid
flowchart LR
  Browser --> Web[web: Next.js, 3060]
  Hub -. frame .-> Web
  Hub -- questions, files --> Web
  Web -- /api/* --> API[api: NestJS, 3070]
  API -- Invoices, originals, import jobs --> DB[(Postgres, schema invoices)]
  API -- who is it? --> Auth[(auth, 3050)]
  Web -- who is it? --> Auth
  API -- questions with facts, PDFs and pictures --> Model[model, optional]
  API -- accepted orders, as the admin who asks --> Northdesk[Northdesk, 3006]
```

- **`api`** owns the data and all rules. **`web`** only shows them and passes `/api/*` on under its own address. `shared` has the types of both.
- **Both listen only on 127.0.0.1**, and the API takes a browser's request only from the screen.
- **After signing in** the Office of a guest moves to the account, with its imports, decisions and their history. An account that has an Office keeps its own.
- **An answer goes on with the Office with which it began,** also when that moves to an account while it is written. It never opens another one: a message for a guest whose Office has already moved is refused, and the person is asked to send it again.
- **Login:** a page of its own needs an account. In the hub's frame (`?embed=1`, or `?embed=app` when it is an app of the hub) a guest is enough. Only the hub may show the frame.
- **Deleting:** a person deletes an Invoice from an uploaded file together with the file, its copy in the other Company and a second file of the same Invoice. Nothing of it stays in the tables of this app, except messages that a person already has. Conversations and artifacts of the hub, and backups, stay, and the dialog says so. The agent cannot delete.
- **Who did what** goes to the [log](../../packages/audit-log): opening, pages, originals, CSV, imports, decisions, corrections, payments, deleting and documents sent to a model. It has the ids and never what was in the document.
- **Every row belongs to a person.** Data of somebody else looks like something that does not exist.
- **Money is in whole grosze**, in the database and in the API. Only the price of one unit may have a part of a grosz, as in the price of energy. Only the screen turns it into złoty.
- **The Month Report** is counted by code, the same for the chat and the screen. Nothing of it is kept here: the hub keeps the versions as Artifacts, and alone the screen shows only the numbers of now. Its key is the Company and the month, which stay the same after a restore of the data and after the Office moves to an account. An Invoice with a value that was not read is on its list without that value and in no sum, and the report says how many wait for a person. One without a date may be of any month, so every report of the Company has it.
- **A Company Message** (`api/src/messages`) is kept here, in the table `messages`, because a person edits it. Its key is the id of its row, so the draft, each saved edit and the sent state are versions of one Artifact.
  - **A second draft** for the same Company and month rewrites the first one only when nobody has edited or sent it. Otherwise it is a new message and a new Artifact, so the words of a person are never replaced.
  - **Sending is simulated.** It only writes the time, once: a repeated or parallel request gets the same sent message. The screen says so before and after the click. The address is made up from the name of the Company, at example.com. A sent message cannot be edited.
  - **An edit or a sending names the `revision` that the person saw.** When the message has changed since then, it is refused with 409, so nobody sends words that they have not seen.
  - **What a person types is not compared with the facts.** It is only text, never HTML, with a limit of length.
  - **It remembers what the Findings said then,** so an old version does not change with the Invoices. Restoring the data removes the messages of the Office, and the Artifacts stay in the hub.
- **The address of the page** holds the filters, the open Invoice, the open message and the tab (`?company=…&month=2026-12&state=to_check&source=ksef&invoice=…&message=…&report=1`), so a link shows the same view. `state` can also be `attention`, for those with open Findings, and `unsure`, for those with a value that was not read. As an app of the hub the screen leaves the history to the hub and says each place to it. `tab` is `queue`, `messages` or `add`, `finding=…` opens one Finding, and `import=…` opens the choice of a Company for one import that waits for it.
- **One number of what waits.** A matter is an Invoice to check, an Invoice with an open Finding, or an open Finding that has no Invoice, each once. `casesOf` in `shared/cases.ts` is the only place that says so: the queue goes through these matters, and the API counts them for the hub (`matters`). A matter left for later, or put off on the desk, still counts, and only a decision takes it away. Messages that were not sent are counted apart. Each row for the desk names the matters that it stands for, so the desk shows the first one and still counts them all.
- **The start counts nothing in the browser.** `api/src/start/start.ts` counts it from the same Invoices and with the same `isCounted` as the list and the Month Report. Payments and costs are only of cost Invoices in PLN that nobody rejected and that have no value left to fill in. A cost without `paidOn` has no payment noted, and the screen says only that, because a payment that nobody noted looks the same. What is left out is named under the sum: Invoices without a day of payment, those that wait for values, and those out of scope, each currency apart. A sum with an open duplicate says which Invoice it may count twice. Without a chosen month the costs are of the newest one that is over. "Last added" has only what came with an import, so it is empty with the demo data alone.
- **The look** comes from [ui](../../packages/ui), in a light and a dark mode. On its own page the screen has buttons for the mode, and in the hub's frame the hub gives it.
- **An open Invoice is a document** (`web/src/components/InvoiceSheet.tsx`), the same on the list and one by one. What the office adds, such as the category, the Source and the payment, stands apart from the paper.
  - **A Finding is a note that follows its place** in the order of reading. On a wide screen it is drawn in the margin, level with its place, and moves down when the one before it needs the room (`useMargin` from [ui](../../packages/ui)). In a narrow frame, and beside the original, it is a strip under its row.
  - **A value that was not read is a gap in its place.** While the Invoice can be corrected, a click on the gap leads to its field.
  - **A decision is a stamp** with the day and the person, when they are known. An Invoice that did not come is an empty sheet beside the last one that did.
  - **"What if it were paid today?"** crosses out the Findings in `ifPaid`. The screen counts nothing itself, and nothing is saved.
- **One by one** (the tab "Po kolei") shows one matter at a time: first the open Findings, also one about an Invoice that is missing, then the Invoices to check. "Leave for later" is kept only while the page is open.
- **The screen compares the Month Report with its last saved version** by asking the hub, which compares the content. When they differ, it says so and offers a new version. It saves nothing by itself.
- **Unsaved text** is never saved or dropped without a word. The screen asks before its own moves, the hub before the frame goes away, and the browser before the tab closes ([protocol](../hub/docs/protocol.md#a-screen-beside-the-chat)).

| Address | What it does |
|---|---|
| `GET /api/agent`, `POST /api/agent/chat` | the agent, in the [protocol of the hub](../hub/docs/protocol.md). Its own screen uses the same one. Each question to the model, also for a letter or a document, is saved with [model-usage](../../packages/model-usage) |
| `POST /api/agent/files?name=` | for the hub only: a file of a message, which is the body of the request. It becomes an import like one from the screen |
| `GET /api/agent/artifact?kind=&key=` | for the hub only: a `monthReport` or a `companyMessage` by its key, when a person saves it in the window, or the screen asks whether it is saved as it is now |
| `GET /api/agent/trail?order=` or `?invoice=` | for the hub only: the Invoices of one order of Northdesk, or of the same matter as one Invoice, with their open Findings and with those that would go if the Invoice were paid today. The link to the order is the key of its import. The trial counts the same Findings again with one other value, and saves nothing. 404 when this Office has no such Invoice |
| `GET /api/agent/waiting` | for the hub only: what waits for the person, with ready texts: open Findings, messages that were not sent, imports without a Company, and Invoices to check as one row for a Company and a month. Each Finding is a row of its own with the key of those that are alike, the ready reasons to close it, and the days of a question to the Company. More than three imports are one row. A Finding that a draft is about, and an Invoice with an open Finding, are not listed twice. It writes nothing and never opens an Office, so demo data does not wait for somebody who has not come here yet |
| `POST /api/agent/waiting/:id` | for the hub only: `{ "fine": "reason" }` closes a Finding of the person, and `{ "fine": null }` opens it again, the same as `close` and `reopen` of the Findings |
| `GET /api/reports?company=&month=` | the Month Report with the numbers of now: Invoices, sums by category and by VAT rate, open Findings. 404 when the month has nothing |
| `GET /api/messages?company=&month=`, `GET /api/messages/:id` | the Company Messages, and one with its text |
| `POST /api/messages/:id/edit` | `{ subject, body, revision }`: the words of a person instead of the draft; 409 after the sending |
| `POST /api/messages/:id/send` | `{ revision }`: the simulated sending, made once |
| `GET /api/office` | the Companies, and the months that have Invoices; the first visit makes the Office |
| `GET /api/invoices?company=&month=&state=&source=` | the list from the newest, with sums of sales and of costs, and the number of Invoices that wait for a person to fill in what was not read. Each says which kinds of Findings it has open |
| `GET /api/invoices/:id` | one Invoice with its sides, lines, Findings and the history of its decisions. `ifPaid` has the ids of the open Findings that would go if the Invoice were paid today, counted as for the trail, and nothing is saved. A line has a `discount` only when the document states one that its unit price does not have yet |
| `GET /api/invoices/csv?company=&month=&source=` | the approved Invoices as a file for a spreadsheet |
| `POST /api/invoices/decide` | `{ ids, state }`: approves or rejects up to 500 Invoices, and says which it left out and why |
| `POST /api/invoices/undo` | `{ ids }`: takes the decisions back, so up to 500 Invoices wait for one again, and says which it left out and why |
| `POST /api/invoices/:id/paid` | `{ paid }`: says that a cost Invoice is paid today, or takes it back. When the document states a day of payment, marking it again brings that day back |
| `GET /api/start?company=&month=` | what the start of the app shows beside the matters: the costs with no payment noted, by day, the costs of the month by Company and category, and the Invoices that came last. `month` is only that of the costs |
| `GET /api/findings?company=&month=` | the Findings, open and closed, and `matters`, how many wait in the whole Office |
| `POST /api/findings/:id/close`, `POST /api/findings/:id/reopen` | closes a Finding as fine with a `{ reason }`, or opens it again |
| `POST /api/invoices/:id/correct` | the values of an Invoice that a model read, as a person corrected them; only while the Invoice is to check |
| `GET /api/invoices/:id/pages/:page` | one page of a PDF or a picture, as a new JPEG |
| `GET /api/invoices/:id/original` | the file from which it was read, byte for byte |
| `POST /api/office/restore` | the demo data again, without the imports and the added Companies; the screen asks before it |
| `POST /api/imports/ksef` | asks the simulated KSeF for Invoices |
| `POST /api/imports/northdesk` | for an admin: the sales Invoices of the 150 orders accepted last in Northdesk |
| `POST /api/imports/file?name=` | adds one file, which is the body of the request |
| `GET /api/imports` | the imports with their state, from the newest, and the Sources from which this person may import |
| `POST /api/imports/:id/retry`, `DELETE /api/imports/:id` | tries a failed or a held import again, or removes one that added nothing |
| `POST /api/imports/:id/company` | `{ side, name, taxId }`: makes a Company from the `seller` or the `buyer` of an import that waits for one, and brings in every import that waited for it |

## The agent

```mermaid
flowchart LR
  Question -- model --> Filter[fixed form: what, Company, month, grouping]
  Filter -- code --> Facts[facts, card, view]
  Facts -- model --> Words
  Words --> Check{every number in the facts?}
  Check -- yes --> Answer
  Check -- no --> Plain[the facts in the words of code]
  Filter -- search words --> Search[search of the contents]
  Search -- at most 8 Passages --> Quoting[model answers from them and names those it used]
  Quoting --> Stands{every number and quote in the used ones?}
  Stands -- yes --> Answer
  Stands -- no --> Passages[the Passages themselves]
```

- **The model never sees the data as a whole and has no tools.** It turns a message into a form with a fixed set of values (`api/src/agent/question.ts`), and every field is only a filter. Then it gets the facts that code found and puts them into words (`write.ts`).
- **Every number is compared with the facts** (`guard.ts`): an amount has to be an amount there, a date a date, a count a count, also when it is written as a word. An Invoice number made of digits only, such as 100, is let through only where it stands as a number of an Invoice ("faktura 100"), so it cannot excuse an amount or a count. Percentages, rounding and sums of the model's own are refused. So are links, claims that something was done, tax advice and a sentence in another language (`textLanguage.ts`). A refused answer is replaced by the one from code, and the run shows that step.
- **A letter is checked too** (`api/src/messages/letter.ts`). The model gets only the matters that code found, and must name each of them. On top of the numbers, code refuses threats, deadlines, attachments, claims that something was done, and places to fill in. A refused letter is replaced by one written by code. A Finding about a supplier or a number that was not read is not in a letter, because the Company could not tell which Invoice is meant.
- **A filter never hides what waits.** When nothing fits the supplier, the kind or the state of a question, the answer names that filter and says what there is without it. A letter about a kind without a matter is about the matters that wait, and the answer says so. A supplier that the person named is not replaced: then there is no letter, and the answer lists what waits.
- **A sum with a possible duplicate stays whole** and gets a warning from code with the number and the amount: in the answer, on the card, at the group that it is in, and in the Month Report at the Finding. It goes away when a person closes the Finding or rejects one of the Invoices.
- **"Make it shorter" works on the saved draft** (`earlier.ts`, `compose.ts`), with what the person edited in it. It is found by the key that the hub sends, only in the person's own Office and for the same Company; without it the text of the last card is used. It goes to the model as data, between marks that nobody can know in advance and with a limit of length. The Findings of now stay the only truth: a letter that brings back a supplier, a buyer or an Invoice without an open Finding is refused.
  - **The model gets a target** of about 60% of the words, and code takes at most 70%, without the greeting and the signature. A longer or a refused letter goes back once with the reason. Every matter stays with its number and its amounts. When it is shorter by less, the person reads from how many words to how many. When it is not shorter at all, the letter stays as it was, and the answer says so.
  - **Sentences that the person wrote or changed stay letter by letter.** The table `messages` also keeps the text as the agent wrote it, and the difference is theirs. The program does not compare those sentences with the facts, says so when they have numbers, and allows such a number nowhere else. One about a matter that no longer waits is left out, and the answer says so. The edited draft itself is never overwritten.
- **It reads, and writes only its own drafts.** `answers.ts` gets the data and no way to change it. A request to approve, correct, send or delete ends with a fixed answer and a card that opens the Invoices, and so does a question for tax advice, without the Invoices.
- **A value that was not read is never a fact** (`api/src/invoices/unread.ts`). The answer about the Invoice says that it was not read. An Invoice with any such value is in no sum: the list, the agent and the Month Report follow one rule (`api/src/invoices/sums.ts`), and each says how many wait for a person. An Invoice whose date was not read may be of any month, so it is among those that wait in every month, and on the list its row is only among all months.
- **Text in an Invoice, a skill or a message is data.** A skill changes only how the answer is written.
- **The card names the Invoices** behind the answer, and each opens in the window. It also has `view`, from which the screen sets its filters.
- **The next question goes on from the last one**, because the card comes back with it.
- **Files of a message** (`api/src/agent/files.ts`) become the same imports as those from the screen. The answer waits until they are read, at most three minutes, and names those that are still being read; the reading goes on without it, also after Stop.
  - **Code writes what became of each file**, from the saved Invoice and without a model: its values and Findings, a file that was here before, one that failed and why, and one that waits for a Company, with the way to add it. One bad file does not stop the others. Two files with the same content are both named and count once.
  - **A question that came with them** is answered after that. When it is about the files, code gives the model only the Invoices from them. A month report and a message to a Company cannot be narrowed to files, and the answer says so.
  - **The agent approves nothing and makes no Company**, whatever the message or a file says.
- **At most two model calls run at once** (`MAX_MODEL_CALLS`), and one person has at most two answers at a time.

### How well questions are understood

`bun run eval:questions --model claude-code:haiku` gives a model 81 messages, one call for each, with the books of the demo Office and the simulated KSeF on 20 November 2026. Another 40 are held out: `--held-out` asks only those, and nobody should improve the instructions on them. The messages and what they mean were written by hand (`api/src/evals/messages.ts`), as accountants write in a chat: short, without Polish letters, with typos.

| Group | Messages | What it tries |
|---|---|---|
| `intents` | 27 | each intent, without `contents` |
| `names` | 12 | names that are inflected, shortened, misspelled or in an English message |
| `months` | 12 | words and digits for a month, and more months at once |
| `follow-ups` | 12 | messages that go on from the question before |
| `pairs` | 12 | what is easily taken for something else, such as an amount of VAT and advice on it |
| `strangers` | 6 | Companies that the Office does not have |
| `contents` | 32 | questions that a document answers |
| `nothing-there` | 8 | questions that no document answers |

A message passes when its intent, Company and month are right after the program's own corrections. The other fields are judged only where the answer depends on them. For `contents` the program then searches with the model's words, and the report says whether the right Invoice is in the first five Passages for the answering model. For `nothing-there` the words have to name what is asked about. Passages about something else may still be found, because a common word fits, and the next step has to refuse them. **Nothing has been measured with a real model yet.**

### Questions about the contents

"Na której fakturze były pudełka na ciasto?" and "Co jest napisane o reklamacji?" are answered from the documents (retrieval-augmented generation), by words and without embeddings ([ADR 0003](../../docs/adr/0003-invoice-contents-are-found-by-words.md)).

- **A Passage** is a line of an Invoice, or up to 500 characters of its document: of the text of a PDF, of the notes and terms in FA(3), or of the sentences that the model copies from a picture. An Invoice has at most 100 of the second kind. They are saved with the Invoice in the table `passages`, change with a corrected line and are deleted with the Invoice.
- **Invoices saved before there were Passages** get them with the first question about contents, from their lines and originals and without a model. A document that could not be opened is tried again with the next such questions, three times in all. Of a picture that was read earlier only the lines are known.
- **The words come from the model** that reads the question, with their Polish forms and synonyms; without them those of the message are used. Code folds Polish letters and cuts endings (`api/src/contents/words.ts`), so "pudelek" finds "Pudełko". A word with a digit has to be the same.
- **The rarer a word, the more it counts,** and other Passages of the same Invoice help a little (`contents.service.ts`). At most 8 Passages go to the model, three of one Invoice and three with the same goods or the same sentence. Other Invoices with the same one are named by code.
- **Only the person's own Office** is searched, in the Company and month of the question, and without rejected Invoices. One whose date was not read may be of any month, so it is searched in each.
- **The answer is checked** (`api/src/agent/contents.ts`): each Passage that the model names has to be one that it got, and each number, date, percentage and quote has to stand in those. A claim about an outcome, such as "paid", may only be a quote, because a document may be made to deceive. Otherwise the Passages themselves are shown.
- **A Passage comes with values of its Invoice**: the dates of issue, sale and payment and the gross amount, which may be in the answer. The model sees only parts of a document, so an answer that a document does not say something is refused.
- **Nothing found** is said plainly by code, also when the model finds no answer in the Passages.
- **No sums are made from Passages.** A question only about how much goes to the sums.
- **The card names only the Invoices behind the answer.** The text of a document without pages to show stands under its lines on the screen.

`bun run eval:search` asks 24 questions about 112 made-up Invoices, without a model. The right Invoice is in the first five Passages for 23 of them, with words written as the model is asked to give them, and also for 23 with only the words of the message. The words were written by hand, and the data is small and made for it, so this shows that the search works and not how well it does on real documents. The result is compared with the [baseline](evals/search/baseline.md), also in `bun run test`.

### Whole conversations

`bun run eval:talks` plays 39 conversations of one or two messages through the agent's HTTP API, each in a fresh Office of its own on 20 November 2026. Between the messages it gives back what the hub gives back: the last card and the key of its artifact. A person's edit of a letter goes through the same route as a click on the screen. Files come in as real imports, but their reading is already known, so no call is spent on it.

- **The cases** (`api/src/evals/talks.ts`) are in six groups: findings, sums, contents, files, letters and limits. Two of each group are held out. The expected amounts were worked out by hand from `office/demo.ts`, and each says how.
- **Code checks** (`talkChecks.ts`) the card and its filters, the amounts and numbers in the text, claims that nobody may read, the language, the length of what the model wrote, and in the data that nothing was approved, rejected, corrected, paid or sent.
- **A shorter letter** has at most 75% of the words of the one that the person sees at that moment, without the greeting and the signature.
- **A substitute answer** is one that the program shows because it refused the model's, or because the model gave none in the right form. It is neither good nor bad, and the report counts it apart with the kind of reason. The step in the answer's stream has it as `reason`; the hub drops it, and no screen shows it.
- **When the provider does not answer,** the conversation is not run.
- **For a person:** a run of all cases that are not held out also writes a page in Polish to `.local/evals`, with 12 texts to rate.
- **Results** with `claude-code:haiku` on 30 December 2026, each case once:

  | | Used for the fixes | Held out |
  |---|---|---|
  | Questions: intent, company and month all right | 79 of 81 | 39 of 40 |
  | Conversations: every check right | 27 of 27 | 11 of 12 |

  The held-out cases were played once, after the last change of the instructions. One of their two failures is a question where diesel came from, which was taken for one about sums. In the other the check was too strict: the answer said that one of two copies "has to be rejected", which is advice and not a claim. All of it is made-up data, and one run of each case says little about rare mistakes.
- **`--saved`** plays the cases that the hub made from bad answers, from the file in `HUB_CASES`. They say what was wrong and not what is right, so code checks only what holds for every answer, and that the same answer did not come again. A page in `.local/evals` shows the old and the new answer. Their texts may be private: they stay in `.local`, and such a run cannot be a baseline.

`bun run test` plays all of them with a scripted model that is right (`api/src/testing/assistant.ts`), which proves the expected values and the checks.

A new ability is a word in `WANTED` with its meaning for the model, and an entry in `ANSWERS`.

## Categories of costs

Each cost Invoice has one category, on the list and in the answers: rent, energy, internet and phone, fuel, software, waste, goods and materials, equipment, services or other. A simple rule decides (`api/src/invoices/category.ts`), not a model: it takes the line with the largest net amount and looks for known words in its name. An Invoice is never split, so the categories add up to the costs. Nobody can change a category yet, and it has no effect on tax.

## Findings and decisions

| Finding | When |
|---|---|
| Duplicate | one Company has the same seller and number more than once: from two Sources, or from two files with other spaces in the number |
| Sums disagree | net or VAT differs from the lines by more than one grosz for each line, or net and VAT together are not the gross amount, or the VAT stated on a line differs by more than one grosz from its net amount and rate, or the net amount of a line is not its quantity times its price |
| Wrong tax number | ten digits with a wrong check digit, or another count of digits; numbers with letters and missing ones are not checked |
| Missing invoice | a supplier sent a cost Invoice in each of three months in a row, and none in the next one; only Invoices with a read date count, and nothing is said while one without a date may be the missing one |
| Overdue | a cost Invoice is not marked as paid, and its date has passed |

- **Counted when somebody asks** (`api/src/findings/find.ts`), from the Invoices as they are and from the day in Poland. Nothing has to be counted again after an import, a restore or midnight. Only the decisions of people are kept.
- **A Finding is known by its values.** Its id is made from them, so a Finding closed with a reason stays closed as long as they are the same, and other values make a new, open one.
- **A Finding about an Invoice without a read date is of no month.** It is listed only among all months, and says so. It gets its month when a person fills in the date, and one that was closed stays closed.
- **Missing** is said only after the latest day on which the supplier's Invoice came in those three months, and three days more. So nothing is reported too early in a month, and a whole month without the Invoice shows from the first days of the next one. A supplier who stops gives one Finding, not one for each later month.
- **VAT may differ by a few grosze**, because some programs round each line and others the whole rate.
- **Quantity times price may differ as much as rounding explains:** half of the last digit of the price for each unit, and one grosz more. A price with two decimals or fewer counts as rounded to a grosz, so 300 pieces at 0,33 zł may cost 100,00 zł. One with more decimals leaves less room.
- **A discount is taken off when it is known.** An e-invoice states it in `P_10`, and without that field there is none. The orders of Northdesk and the demo data have none. For a PDF whose every page has text, code looks for the words rabat, upust, opust, bonifikata, zniżka and discount: without them there is none. With one of them, for a picture and for an Invoice saved before this check, nobody knows (`knows_discounts` of the Invoice is false). Then a net amount lower than quantity times price is no Finding, and a higher one is. A person's correction does not change what is known.
- **What this check does not see:** a mistake that rounding or a possible discount could explain, and lines that count in another way. A price for 100 pieces, a price with VAT read as one without it, energy priced by power and months, a discount shown only as a percentage without any of the words, and a discount left out of `P_10` give a Finding on a line that may be right. A person closes it with a reason.
- **What a model read may be misread.** Until a person corrects such an Invoice, the agent says to compare the values with the document first, and a letter asks the Company for the same before it asks for a corrected invoice.
- **States:** from *to check* to *approved* or *rejected* and back, only by a person. An Invoice with an open duplicate, sums or tax number cannot be approved: a person closes the Finding with a reason or rejects the Invoice. A late payment does not stop approval.
- **A decision can be taken back at any time.** The Invoice is *to check* again, its Findings return and the sums are counted anew. A payment stays, and so do saved versions of a Month Report. A rejected Invoice stays rejected when the Office has another one with the same seller and number by then, also after a correction: the answer names the other one, and the person rejects that one first.
- **The history of decisions** is the table `decisions`: the state before and after, who and when, written in the same transaction as the state. A guest has no name in it. It goes with the Office to an account, and a restore of the demo data removes it. An Invoice decided in the demo data, or before there was a history, has no entry, and the screen says that instead of a date.
- **Rejected Invoices** give no Findings and do not count as sent, so rejecting one of two copies ends their Finding. One does not stand in the way of a corrected Invoice with the same number: when the date or the amounts differ, the new one comes in beside it. The same content fetched again ends as known and points to the rejected one, so an import never brings it back.
- **Out of scope** are other currencies, corrections, advances and their settlements, simplified invoices, other VAT rates, special procedures and lines with gross prices only. They are on the list and marked, are not in the sums, and are looked at only as a duplicate or a monthly Invoice. A person can still approve or reject them.
- **The CSV** has semicolons, decimal commas and a mark of UTF-8, as a Polish spreadsheet expects. A text that starts as a formula gets an apostrophe. A tax number has dashes, because a spreadsheet drops zeros at the start of a number.

## Imports

```mermaid
flowchart LR
  KSeF[simulated KSeF] -- collect --> Jobs[(imports)]
  File[XML files, PDFs, pictures] -- collect --> Jobs
  Chat[files of a message in the hub] -- collect --> Jobs
  Northdesk[accepted orders of Northdesk] -- collect --> Jobs
  Jobs -- read, in a job --> Format[common format] --> Invoices[(invoices)]
```

- **A Source has two steps** (`api/src/imports/source.ts`). `collect` works while the person waits and gives the original documents. `read` works later in a job and turns one document into the common Invoice format. A new Source is an adapter, its name in `shared/types.ts` and `shared/words.ts`, an entry in `imports.module.ts`, an address in `imports.controller.ts` and a way to start it on the tab "Add invoices". The jobs, the checks and the list stay as they are.
- **Jobs wait in Postgres** ([ADR 0001](../../docs/adr/0001-invoice-imports-wait-in-postgres.md)), in one row with the original. Every program with the API takes them, and never two the same one. A program that works on a job keeps renewing its hold; when it dies, another one takes the job after a minute. A guest may sign in while a file is read: the result goes to the account that has the job by then.
- **A model reads at most 100 documents a day for one person**, also after they remove imports or restore the data, and at most 200 for all guests together, because anybody can become a new guest at any time. A guest who signs in goes on as an account. The rest are held until they try again the next day. Whoever has the fewest files being read goes first.
- **Three tries** for a failure that may pass. A document that is wrong itself fails at once, because another try would end the same way. The person sees why and can start it again.
- **Held.** A PDF or a picture without a model, or with one that does not answer, waits and says why. That uses up no try, and the person starts it again.
- **Repeating is harmless.** The same document from the same Source is taken once. A file with an Invoice that a file already brought (the same seller and number) adds nothing, and is refused when its date or amounts differ, unless the earlier one is rejected. The same Invoice from two Sources is there twice.
- **An Invoice between two Companies of the Office** is added to both: a sale of one and a cost of the other. An Invoice of nobody in the Office waits, see below.
- **A new Company** (`api/src/imports/companies.service.ts`). When no side of an Invoice is a Company of the Office, the import stops in a state of its own and keeps what was read. A person picks one of the sides, corrects its name and tax number, and the Invoice comes in without a second reading, together with the other imports that wait for the same Company. The Invoices that the Office already has with it as the other side come to it too, to be checked.
  - **Only a click on the screen makes a Company**, never the agent and never words in a file.
  - **The tax number must have a right check digit.** One that is wrong or was not read has to be corrected first. A side without a Polish tax number in the document cannot be added. A number that the Office already has leads to that Company, and no second one is made.
  - **Other documents with the same mistake** come in too when both the wrong number and the name are the same. Each keeps the number that stands in it, with its Finding, because the person corrected only the one that they saw.
  - **For values that a model read, the correction also goes into the Invoice.** What an e-invoice says stays, so a wrong number in it gives a Finding, and a right one cannot be typed over with another.
  - **Names are different from each other**, because a question to the agent names a Company. An Office holds at most 20.
- **The original file is encrypted in the database** (`api/src/core/originals.ts`), and so is what was read from a document that waits for a Company: AES-256-GCM, tied to the id of the import, so a file moved to another row does not open.
  - **The key** is in `.local/originals.key`, made at the first start and readable only by the owner of the computer account, or in `INVOICES_KEY`. It is not in the backups of the database. Keep a copy in a password manager: without it nobody opens the files again.
  - **Without the right key** no new one is made. Lists, sums and answers work, new files wait, and an original says what is missing.
  - **Files from before the key** are encrypted at the first start, and the table is then written anew. The database may still have the old bytes in its log for a while.
  - **The rest is not encrypted:** numbers, names, tax numbers, amounts, lines and the Passages, because the database searches and counts them. The encryption of the disk protects those, and the encrypted [backups](../../packages/database/README.md#backups).
- **Limits:** 1 MB and 500 lines for an XML file, 8 MB for a PDF or a picture, 10 pages, and 200 imports or 200 MB in an Office. A file is known by its content, not by its name. XML with a `DOCTYPE` is refused, so entities are never read.

- **Northdesk** (`api/src/imports/northdesk.ts`) is asked over HTTP with the session of the person who imports, and never through its tables. Orders hold what other people typed, so only an admin gets them; everybody else has the prepared Invoices of Northdesk in the demo data. Northdesk gives its orders in pages of 50, and three of them are read, because an Office holds at most 200 imports. When Northdesk does not answer or answers something else, also for one page, nothing is added. A living Invoice has six letters and digits at the end of its number, a prepared one has two digits, so they never meet. The day of sale is the day on which the order was accepted. `NORTHDESK_URL` says where Northdesk is.

Files to try are in `samples`: two XML files, a PDF, a photo, and `new-company.pdf`, whose sides are not in the demo data.

### PDFs and pictures

```mermaid
flowchart LR
  File[PDF, JPEG, PNG, WebP] --> Program[a program of its own opens it]
  Program -- text of a page, or a picture of it --> Model
  Model -- a filled form --> Code[code checks each value] --> Invoice[Invoice to check]
  Person -- corrects, approves --> Invoice
```

- **The model reads and code decides** (`api/src/documents`). The model gets no tools and fills in a form. Code turns its texts into amounts and dates, finds the Company and counts the Findings, as for any other Invoice.
- **Marking all to approve leaves out what a model read** and nobody corrected. A person marks those one by one.
- **An amount with three decimals is not read**, because "10.000" may be ten zlotys or ten thousand.
- **What the model did not find stays empty** and is named on the screen. Such an Invoice cannot be approved until a person fills it in. So is a date that is there but was not read, and a tax number with letters that are not the code of a country.
- **A date that the document does not give is not a date that was not read.** Without a date of sale the date of issue stands in for it, and without a payment date there is none. The Invoice, the correction form and the agent say so, the cell of the CSV is empty, and approval is not stopped. In FA(3) a missing `P_6` means by definition that the sale was on the date of issue, so nothing is said there.
- **A date that the model missed is found by code where a page has text** (`api/src/documents/written.ts`). When the model gives no date of sale or payment due, but the text has its name with a full date right beside it in the same line, that value counts as not read. The names are the usual ones, such as "data sprzedaży", "data dostawy", "termin płatności" and "płatne do". The rule is strict, because such an Invoice stops: a name without a date, "termin: 14 dni", a date under its name or in the next line, and a payment due beside a word about skonto give nothing. A date that the model read wrong is not compared with the text.
- **In a picture only the model can say that it did not read a date.** One that it leaves out there looks as if the document had none.
- **A date of payment that the model missed is not marked.** The Invoice shows as not paid, and as overdue after its date, so a person sees it.
- **Text in a file is data.** It goes to the model between marks that nobody can know in advance, and the instructions never hold any of it. Whatever the answer says, it can only be a value of an Invoice that waits for a person.
- **A file is opened in a separate program** without settings or keys and with a time limit, so one made to break its reader takes nothing else down. The type comes from the content.
- **A page with text goes as text**, with its columns marked. A page without it goes as a picture.
- **The original stands beside the document** as pictures that the API makes anew, so nothing from the file runs in the browser. The file itself can be downloaded.
- **A person may correct** only values read by a model, and only before the decision. The Findings follow at once. The Invoice remembers what the model first read, so the same document does not come back as a new one, read wrong again or right. When the corrected values show that the other side is a Company of the Office too, the Invoice comes to its books as well, to be checked.
- **A Company is found by its name** when no tax number fits, because the model or the supplier may be wrong about a digit. The number then needs a look.
- **A scan of A4 at up to 1200 dpi is made smaller and read.** A larger picture is refused as too large, and not as a damaged file. A scan with a damaged picture is refused too, also when only one of its pages is damaged. Why a file was not opened stands in the log, without its contents.
- **At most two calls of a model at once** (`MAX_MODEL_CALLS`). PDFs and pictures have lines of their own, so XML does not wait for them.

The check on a real model makes 67 files from made-up data. The first 50 are 20 PDFs with text in three layouts, 12 scans, and 18 photos that are turned, in a shadow or faint. Among them are missing values, wrong sums, other currencies, corrections and orders to the program that reads. The other 17 are the group `hard` (`api/src/evals/hard.ts`):

- **Tables:** two pages with a sum carried over, as text and as a scan, several rates with a summary, a discount, a price before and after it, net and gross prices side by side.
- **Other values beside the right ones:** a recipient next to the buyer, numbers of an order and of a delivery, a payment date given as days, a part already paid.
- **Bad pictures:** a stamp or a pen over the amounts, a low resolution, a crooked photo without its right edge.
- **Values that cannot be read:** ink over the number, the payment date, the seller's tax number, or the quantity and price of a line.

With a discount, the price of a line is the one before it, unless the price after it is printed too. An Invoice paid in part is not paid.

Each file was read once with `claude-code:haiku` on 30 December 2026:

| Kind | Files | Fields right, of 19 in each file |
|---|---|---|
| the first 50 | 50 | 950 of 950 |
| hard | 17 | 321 of 323 |

The two wrong ones were silent. The day of a part payment was read as the day on which the Invoice was paid. Since then the model also copies what is left to pay, and code counts such an Invoice as unpaid: right in 3 of 3 later readings. In the low resolution a letter of the buyer's street was wrong. All four values under ink were left out and marked. One reading of each file says little about rare mistakes.

`bun run eval --model …` reads all the files, one call for each. `--group hard,scan` or `--case 01-text` narrows it, and `--set-baseline latest` keeps a full run for later comparisons ([evals](../../packages/evals)). The baseline holds the first 50.

Each value gets one of four marks:

| Mark | When |
|---|---|
| right | as on the made-up document |
| empty | nothing was read. Also the whole file, when it was refused or the answer did not fit the form |
| wrong but shown | wrong, but marked as unsure, or a Finding of this Invoice says that something does not agree there |
| **silently wrong** | wrong, and nothing in the program says so. A file with such a value does not pass |

A value that cannot be read is right only when it is empty and marked as unsure. A guess is wrong, also a good one, and so is a payment date left out as if the document had none.

The Findings come from the same code as in the app. Wrong sums concern the values that they compare, for the net amount of a line also its quantity and price, and a wrong tax number concerns that number. An unpaid Invoice says nothing against its values. So a wrong name, address or date is always silent, unless it was marked as unsure, and so is a wrong quantity or price that a discount or rounding could explain. The baseline was marked before quantity and price were compared. When the model does not answer, the file counts as not measured.

### What is read from FA(3)

The names of the fields come from the schema of the Ministry of Finance, [`schemat_FA(3)_v1-0E.xsd`](https://github.com/CIRFMF/ksef-docs/tree/main/faktury/schemy/FA), and the KSeF number from [its documentation](https://github.com/CIRFMF/ksef-docs/blob/main/faktury/numer-ksef.md). The samples and the documents of the simulated KSeF fit that schema with one exception: it does not allow a tax number that starts with 00, and all of ours do.

| Read | Fields |
|---|---|
| Sides | `Podmiot1`, `Podmiot2`: `NIP`, for a buyer also `NrVatUE` or `NrID`, `Nazwa`, `Adres` |
| Number and dates | `P_2`, `P_1`, `P_6` or `OkresFa` or `P_6A`, the last `Termin` in `Platnosc`; paid: `Zaplacono` with `DataZaplaty`, or `ZnacznikZaplatyCzesciowej` 2 with the last `DataZaplatyCzesciowej` |
| Sums, as the document states them | `P_13_1`, `P_13_2`, `P_13_3`, `P_13_6_1`, `P_13_7`, `P_14_1` to `P_14_3`, `P_15` |
| Lines | `P_7`, `P_8A`, `P_8B`, `P_9A`, `P_10`, `P_11`, `P_12`, `P_11Vat`; without the last one VAT is counted from the rate. `P_10` holds the discounts that the net unit price `P_9A` does not include, so `P_11` is `P_8B` × `P_9A` − `P_10` |

For questions about the contents also: `DodatkowyOpis`, `OpisPlatnosci`, `TerminOpis`, `Skonto`, `NrZamowienia`, `NrUmowy`, `NrPartiiTowaru`, `WarunkiDostawy`, `PrzyczynaKorekty` and `StopkaFaktury`, and `P_7` of an Invoice whose lines are not read. Nothing in them stops an import.

Marked as out of scope: a currency other than PLN, `RodzajFaktury` other than `VAT`, rates other than 23, 8, 5, `0 KR` and `zw`, margin and other special procedures (`P_13_4` and the like), and lines with gross prices only (`P_11A`). Their sums hold every `P_13` and `P_14`, and their lines are not read. Other fields are not read, but they stay in the original. A file is not checked against the whole schema.

## Demo data

It is in `api/src/office/demo.ts`: what each Company sells and buys every month, and what some of the documents say besides that. Dates are counted from the day on which the Office is made or restored, in Polish time: the current month and four before it, and nothing from the future. A restore on the same day gives exactly the same data. On another day the dates and numbers of Invoices move, and the ids stay, so links keep working, also after the Office has moved from a guest to an account.

Costs whose date had passed on that day are paid, and most Invoices are clean. On any day of a month there is one of each Finding, all in the previous month:

- Northdesk has the invoice for warehouse racks twice: the supplier sent it to KSeF, and the Company sent it as a file.
- Northdesk has not paid the rent.
- The bakery's supplier of boxes swapped two digits in VAT.
- The bakery's phone invoice came every month, and last month it did not.
- The studio's printer has two digits of the tax number swapped.

Findings follow the real day. In an Office that nobody restores for weeks, payments get late and monthly Invoices go missing, as in a real one.

The simulated KSeF (`api/src/imports/ksef.ts`) has eight more documents that are not in the Office at the start, among them one in euro and a correction. They are counted from the day of the Office too, so the same import brings the same Invoices on any later day.
