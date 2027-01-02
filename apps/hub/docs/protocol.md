# Agent protocol

An agent that works in the hub gives two addresses, and a third one when a result can be made on its own screen. The stream is an AI SDK UI message stream.

Every request carries `Authorization: Bearer <token>` with the person for whom the hub works. The token comes from the login service and says `via: "hub"`. The agent checks it with [auth-client](../../../packages/auth-client) and keeps what it saves for that person.

## `GET /api/agent`

`{ protocol: 1, model: { ready, name, message }, skills, acts, files, graph, example }`

- `skills: true` says that the agent accepts skills. Without it the hub does not send them.
- `acts: true` says that the agent knows `act`, see [below](#a-button-on-a-card). Without it the hub does not send one.
- `files: { kinds: [{ extensions, maxBytes }], atOnce }` says that the agent takes files with a message, which kinds, how large each may be and how many at once. Without it the hub sends none. The invoices and the plots take them.
- The hub sends `accept-language: pl` or `en` with each request. Statuses, steps, labels of cards and errors come back in this language. The answer itself is in the language of the message.
- The hub draws the graph, but the agent describes it, so a change in the agent needs no change in the hub. The format is `AgentGraph` from [agent-graph](../../../packages/agent-graph), and its texts are in English.

## `POST /api/agent/chat`

The body is `{ text, last, selected, open, artifact, skills, files, act }`, the response is one answer.

- `last`: the data of the agent's last card in this conversation. The agent itself remembers no conversation.
- `selected`: the build or layout chosen on the screen.
- `open`: only to the plots, the id of the main plot of the project that the page shows. It is a hint from the page and not a right: the agent looks for it among the projects of this person, and when there is none it says so and makes or changes nothing. A plot named in the words comes before `open`, and `open` before `last`. The field is missing when no project is open, when the person asked without it, and for a button of an answer, which is about what the answer was about.
- `artifact`: the key of the Artifact that `last` is. The field is missing when `last` is none, so an agent that never sends `data-artifact` never gets it.
- `skills`: a list of `{ id, version, name, description, content }`. The field is missing when the agent has no skill.
- `files`: a list of `{ id, name }`, the files of this message, see [below](#files-with-a-message). The field is missing when the message has none. With files `text` may be empty.
- `act`: what a button on a card adds to the words of the message, see [below](#a-button-on-a-card). The field is missing when the person wrote the message.

Parts of the stream:

| Part | Meaning |
|---|---|
| `data-status` | what is going on now |
| `data-step` | a finished step and its way through the graph. The hub drops fields that it does not know, such as the `reason` of the invoice assistant, which only its measurements read |
| `data-pcBuilds`, `data-parcel`, `data-text`, `data-invoices`, `data-monthReport`, `data-companyMessage` | a card |
| `plots` in `data-parcel` | the ids of all plots, when several make one site. `parcelId` stays the main one, and it is the key of the Artifact |
| `data-map` | asks the hub to show the map of plots |
| `data-artifact` | `{ kind, key?, name }`: a card of this answer is an Artifact, see below |
| `data-choices` | buttons |
| text | the answer |

With each message the hub sends the header `x-hub-run`, the number of its task. An agent that asks a model saves each call with [model-usage](../../../packages/model-usage), together with that number. It believes the header only when the hub sends the request (`viaHub`), and `fromRequest` checks that. The part `data-usage`, which agents sent earlier, is accepted and left out.

A hub from before 30 December 2026 refuses `data-artifact` and marks the answer as failed, so update the hub first or together with the agents.

## A button on a card

A button on a card can ask for exactly what the person sees, without a model: for example the build that the screen shows for another budget. The page sends `POST /api/chat` of the hub with the words of the message and `act: { agentId, data }`, and the agent gets `data` as `act`.

- **The message says in plain words what the button does**, such as "Biorę zestaw za 9500 zł". So the history, the versions and the next message work as after any other answer.
- **`data` is an object that only the agent reads.** The hub looks only at its size, at most 4000 characters as JSON, saves it with the message and passes it on. The agent checks it strictly.
- **The agent counts the result again from `last` with its own code.** It never takes a build, a price or a text from `act`. When the act does not fit `last`, because the conversation has gone on, the agent says so in a sentence and sends no card.
- **The message goes to the agent of the card**, without a question to the router, also when the person has chosen another agent. Another agent cannot take it over, and no test case is made from it. It waits in the queue like any other message, and it cannot have files.
- **Trying again sends the same `act`.**
- **Only the last card of its kind in the conversation has such buttons**, because only that one comes back as `last`. On the page of an Artifact the person presses "Continue" first.
- **An agent from before this part** has no `acts` in its description. The hub then sends it nothing and tells the person, because the words alone would give another result.

## A corrected text

The card `data-text` is `{ title, result, notes, changes, warnings, source? }`. The hub shows `changes` in their places, and the person takes or leaves each one.

- **`changes` are `{ before, after, reason, blocked, left? }`** in the order of the text, exact to a letter. A `blocked` one is not in `result` and cannot be taken. `left: true` marks a fix that the person left, and it is not in `result` either.
- **`source` is `{ id, text, at }`:** the text before, and where each of the `changes` starts in it. The same words can be fixed in two places, so the words alone do not say where. The hub builds the text on the page only from `source` and `changes`, and shows nothing to take when they do not give `result`.
- **Without `source`**, as in older cards, the hub looks for the text before in the conversation: the last result, or the part of the message that `changes` turn into `result` (`src/lib/textChanges.ts`). The choice can then be copied but not saved.
- **"Save this version"** is a [button on a card](#a-button-on-a-card) with the data `{ of, left }`: the `id` of the `source` and the numbers of the fixes that the person left, from 0. The agent counts the text from `last` and sends a new card with the same `source`.

## Files with a message

`POST /api/agent/files?name=` takes one file. The body is its bytes, as `application/octet-stream`. The answer is `{ id }`, any text up to 200 characters by which the agent finds the file again. A file that the agent refuses gives a status of 4xx with `{ error }`, which the person reads beside the name.

1. The page of the hub shows the limits from `GET /api/files` and refuses what does not fit before anything is sent.
2. When the person sends the message, the page sends each file to `POST /api/files?name=` of the hub, one after another. `&agent=` names the agent, and the hub passes the bytes on to it as they come, with the token of the person. Without it the hub takes the only agent with this extension, and refuses when there are more. **It writes no file anywhere.** A file that the agent refuses stays beside the field, and the others go.
3. The message has the names and the ids. Only they are saved with it, and the run has only the names.

- **The page decides which agent gets the files**, before it sends any of them, because the hub would otherwise show a document to an agent that has nothing to do with it. All files of a message go to one agent that takes all of their kinds. When several do, this decides, in this order: the agent chosen by hand or in whose window the files are, the words of the message, the names of the files, the plot open on the screen or the agent that answered last (`takersFor` in `src/lib/files.ts`). When nothing decides, the page asks the person. When the one that this points to does not take files at the moment, they are not sent to another one.
- **A message with files goes to the agent that has them**, without a question to the router, also when the person has chosen another agent. Another agent cannot take it over, and no test case is made from it.
- **The agent keeps the files**, for the person in the token. An id of somebody else's file is for the agent like one that does not exist.
- **Trying again sends the same ids**, so an agent must accept an id more than once. A file whose message was never sent stays with the agent.
- **Stop ends the answer**, not the work on a file.
- **The hub checks the host, the origin and the session before it reads the file.** `src/proxy.ts` leaves this one address to its route, because the proxy of Next.js would hold the whole body in memory first and cut it off at 10 MB. An agent behind such a proxy of its own has that limit, so it must not offer more.
- **An agent has a minute to take a file.** After that the person reads that this agent does not answer.
- **An agent from before this part** has no `files` in its description, so the hub says that nobody takes files now. **A hub from before it** ignores the field in the description, but leaves out `import` below, so the answer also says in words where to look.

The plots read from a file only which plot it is about, keep it in memory until then, an hour at most, and write it nowhere. After that they keep the place, so the same message can be sent again.

The invoices make of a file the same import as of one from their own screen. The answer waits up to three minutes and says which files are still being read.

## `GET /api/agent/artifact?kind=&key=`

Only for an agent on whose screen a person can make a lasting result, now the month report and the message to a company, both of the invoices. The answer is `{ name, content }`: the result as the agent has it now for the person in the token, with the same `content` as its card in the chat, so the same result from both places is one version. A result that is not there, or is somebody else's, gives 404 with `{ error }`.

## The parts of a trail

A trail follows one matter from the order to the message about its invoice. The hub asks two agents for their parts, each with the token of the person, and stores nothing. The page gets the answer from `GET /api/trails/order/<number>` or `GET /api/trails/invoice/<id>` of the hub.

- **`GET /api/agent/order?id=OR-…` of Northdesk** gives the state of an order: its status and times, the company, the lines and the sums, in złoty. Only the person who sent it and an admin get it. Who sent it is not in the answer.
- **`GET /api/agent/trail?order=OR-…` or `?invoice=<id>` of the invoices** gives `{ order, invoices }`: the invoices that came from this order into the office of the person, or the one that was asked for. One order may give a sale and a cost, each with the name of the company in whose books it is. Amounts are in grosze. `findings` are the open ones, and `ifPaid` those of them that would go if the invoice were paid today.
- **404 with `{ error }`** means that there is nothing for this person. It is the same for what does not exist and for what is somebody else's.

The hub adds what it has itself, only from the person's own conversations and artifacts: the words of the request (`ref` of the run), and the newest version of each month report and message that has one of these invoices. When an agent does not answer within 8 seconds, its name is in `silent` and the rest is shown. `?ask=northdesk` or `?ask=invoices` then asks only that one. When Northdesk does not give the order, the hub shows it as the conversation has it, with `from: "chat"`.

The links come only from stored numbers and ids, never from an equal amount or similar words.

## What waits for a person

The desk shows what only the person can move on. The hub knows its own cards without a decision (`GET /api/waiting` of the hub), and asks each agent of `WAITING_FROM` by itself (`GET /api/waiting/<agent>`), with the token of the person and at most 3 seconds. So the page draws each part when it comes, and a silent agent holds back nothing. It gives an error and not an empty list, and the page says that it does not know.

- **`GET /api/agent/waiting` of the invoices** gives `{ things }`. Each has an `id`, a `kind`, ready texts in the language of the request (`title`, `company`, `detail`, `amount`, `action` for the button), `many`, how many invoices or imports this one row stands for (1 for a finding), `since`, the day or time from which it waits, or null, and `view`, what the screen should show. `invoice` is there when a trail can begin at it.
  Three fields are optional, and a thing without them works as before. `fine: { reasons }` says that the person may close it on the desk, with one of at most 5 reasons or an own one. An empty list means that the person has to write the reason, as for a finding that stops an approval. `answer: { asked, until }` says that the company was asked, when, and from which day the thing waits for the person again. The invoices count it from the sent messages and store it nowhere. `alike: { key, name, title, detail, view }` lets the desk put things with the same key in one row, from two up: `title` and `detail` are for the row, `name` tells this one from the others, and `view` is where the row leads: the invoices one by one, beginning with this finding.
  `matters` beside `things`, also optional, is how many matters the person meets on the screen of the agent when they go through them one by one. The hub shows it at the app and at its place "To check", and never counts it from `things`. A thing may also have `matters`, the keys of the matters that it stands for; a draft and an import have none. When the agent is an app of the hub, the desk shows only the first of its things with `matters`, in the order of the answer, so an agent lists them as the person meets them on its screen. Under it stands the way to the app with the number of all. The number of the desk has each key once, and a row for every other thing. So it is smaller than the number of the app when a matter was put off, waits for an answer or is in a draft. Without the keys every thing has its own row, as for an agent that is not an app.
- **`POST /api/agent/waiting/<id>` of the invoices** with `{ fine: "reason" }` closes the finding, and with `{ fine: null }` opens it again. The reason has 1 to 500 characters. It is the same closing as on the screen of the invoices. The agent checks whose it is, and gives 404 with `{ error }` when the finding is not there any more. The hub sends it only for a thing that the agent has just named with `fine`.
- **`GET /api/agent/waiting` of the plots** gives the projects in which every variant breaks a rule, one row for a site under its main plot. In place of `view` a row has `plot`, the id of the main plot, and `variant`, the one with the fewest broken rules, counted from 0. `since` is the time of the last save, `many` is always 1, and `company` and `amount` are empty. A rule to verify is not a broken one. A project with a decision does not wait, unless the plots of the site have changed since: then somebody has to decide again. The agent checks only what is saved, and asks no public service. A thing has the id of its project in `matters`, and the project saved last comes first, as on the screen. `matters` beside `things` is how many such projects there are, by the same function that counts them in the heading of the projects. An agent that could not check all of them in time gives `{ things: [], counting: true }`. The hub then shows no number and asks again by itself until it gets the whole answer, and each question goes on from the last one.
- **The kinds, in the order of the desk,** are in `WAITING_KINDS`: `order` (a card of the hub), `blocking` (a finding that stops an approval), `message` (a draft that was not sent), `import` (one that waits for the choice of a company), `finding`, `plot` (a project in which every variant breaks a rule) and `invoices` (to check, one row for a company and a month). In one kind the oldest comes first (`src/lib/waiting/order.ts`). More than four plots without `matters` take one row after the third, which opens the rest in its place, so that the invoices stay near. Besides the matters of an app, the number at the top, and the one beside the desk in the menu, count rows: a pile is one, however many it holds, also after the person unfolds it.
- **Only real work.** The question changes nothing and never opens an office with its demo data, so a person who has not used the invoices has nothing there. A computer build and a text have no state that waits, so the desk shows them as recent work, from the artifacts of the hub.
- **Another agent** needs this endpoint and one entry in `WAITING_FROM` (`src/lib/contract.ts`) with the kinds that it may name.

## A screen beside the chat

An agent may have a screen of its own, which the hub shows in a frame in its window: the plot editor for `data-parcel` and `data-map`, and the list of invoices for `data-invoices`, `data-monthReport` and `data-companyMessage`. For `data-pcBuilds` the hub draws the computer, its parts and a comparison in the same window from `cards`, without a frame. The facts for the drawing are in each line: `part` (the kind), `size` and `shape`, as [pc-drawing](../../../packages/pc-drawing) describes them. A card without `part`, saved earlier, shows only the comparison. For the slider of budgets the hub sends the data of the card and the name of a build to `POST /api/agent/budgets` of the PC builder and gets every step at once, in ready words. When a better build fits the budget of now, `better` names it, and it is taken in the same way with the same budget. The button sends `act: { take: "budget", name, budget, from, seen }`. `from` is the mark of the build and the needs that the trial began from, and `seen` the mark of the build on the screen with its price. The agent counts both again. When one is different, because of another message or new prices, it answers with a sentence and sends no card. For `data-text` it draws the text with its fixes, also without a frame, see [below](#a-corrected-text). Nothing opens by itself: a click on a card opens the window on the full screen, and from there a person makes it float or docks it left or right of the chat. An open window keeps its artifact when another answer comes. It follows the answer only when the question was asked in the window itself. The window of office supplies is drawn from the tool parts of Northdesk in the conversation (`src/lib/northdeskShop.ts`): the hub asks the agent for nothing else, and a confirmation there is the same `POST /api/decisions` as on the card. One component (`src/components/OrderForm.tsx`) draws an order as a form in the chat, in the window and when it is past. A quantity that the person types is counted only from the price and the stock that the agent gave. The form then shows no date until the agent has checked the quantity, and a new order has VAT only when the agent gave one rate for all its products.

The frame stays in one place of the document, and only CSS changes the window, because a moved frame loads again and loses unsaved work. A closed window keeps its frame until the person opens another plot or conversation, or leaves the page.

Both sides use `postMessage`, and each takes messages only from the other's origin (`src/components/AgentFrame.tsx`):

| Message | Meaning |
|---|---|
| `{ type: "ready" }` to the hub | the screen has loaded |
| `{ type: "host", mode, busy, version }` from the hub | the agent works; another `version` means that it has answered, so the screen loads its data again. `mode` is `light` or `dark`, as the hub is drawn now. It comes again after each change, and the screen puts it on without loading. An agent that does not know it may leave it out of account |
| `{ type: "escape" }` to the hub | Escape was pressed and the screen had nothing of its own to end, so the hub closes the window. Without it Escape works only when the focus is outside the frame |
| `{ type: "unsaved", unsaved }` to the hub | whether something typed on the screen is not saved. While it is so, the hub asks before anything that would take the frame out of the page: another plot or agent in the window, another conversation, another page, or closing the tab. Closing the window asks nothing, because the frame stays. The screen itself asks before its own moves. Both sides use `holdUnsaved` of `packages/ui` |
| `showing: { key, view }` in the same message | what the screen should show, only for invoices: `view` has `company`, `month`, `state`, `invoice`, `finding`, `message`, `tab` (`queue` for the matters one by one, or `add` for the imports) and `import`, an import that waits for a person to choose a company. A row of the card `data-invoices` may have such an `import` in place of `invoice`, and a click on it opens the choice. Another `key` shows it again |
| `{ type: "changed" }` to the hub | from the invoices and the plots: something on the screen may have changed what waits for the person, so the desk asks again. It also asks when the window closes. The plot editor says it after each save that its server has accepted, and never what was changed. Dragging makes many saves, so the hub waits until a second has passed without another one |
| `{ type: "open", parcel, variant }`, `{ type: "pick", parcel }` to the hub | only for plots: the chosen layout, or a plot picked on the map |
| `{ type: "artifact", kind, key }` to the hub | the person saves a result made on the screen, or has edited or sent a message there; now only for invoices. The hub saves one after another. There is no content in it: the page sends the kind and the key to `POST /api/artifacts`, and the hub's server takes the rest from `GET /api/agent/artifact` as this person |
| `{ type: "compare", kind, key }` to the hub | the screen asks whether the result of now is the same as its last saved version. It saves nothing. The page asks `POST /api/artifacts/compare`, which takes the result from the agent and compares the content, as the saving does. Now only for the month report |
| `kept: { kind, key, version, same }` in the message `host` | the answer to `compare`, and also what is true after each save. `version` is null when the result was never saved. The field is missing until the first answer, and it may be about another result than the one now on the screen |
| `{ type: "ask", text }` to the hub | a person pressed a button that is a question to the agent, now "Write to the company". The hub sends the words, at most 500 characters, to the invoices agent as a message of this person in the conversation. The answer can only be a draft. The window does not go to it, because the person goes on with other matters: the screen itself says when `version` changes and `busy` ends |
| `refused` in the message `host` | a number that grows when the hub could not send such a question, so that the screen does not wait for an answer |

The variant with which the plot editor begins is in the address of its frame, `&variant=`, counted from 0. It counts once, for the first plot that the frame loads, and one that does not exist gives the first variant. It is not in `host`, which comes again and would take the person back. The hub does not change the address of an open editor.

The page of the hub may frame only the addresses in `src/proxy.ts`.

### A screen as an app

The same screen may also be an app of the hub, on the whole page with the conversation beside it. The invoices are one, at `/apps/invoices`, and the plots, at `/apps/plots`. The list of apps, their places and the least role that may use each is in `src/lib/apps.ts`.

- The frame gets `?embed=app` instead of `?embed=1`. The screen then hides its own list of views, because the column of the hub has the places.
- Only the hub writes the history of the browser. Its address is `/apps/<app>/<place>?…`, with `c` for the conversation beside the app. Another address sends `showing` with a new `key` to the frame, and the frame never loads again. `view` then has all the names of that address (for the invoices `company`, `month`, `state`, `source`, `invoice`, `finding`, `message`, `import`; for the plots `parcel`, `variant`, `step`, and `at` for the map of a new plot) and `tab` with the place, which is missing on the first one. The first place of the invoices is the start, and their list is `list`. An address of the start with an `invoice` or a `finding` opens that, and the screen answers with the place `list`.
- `{ type: "place", tab, …, how }` to the hub says that the person went to another place on the screen, with the same names as in `view`. `how` is `pushState` for a new entry in the history, and `replaceState` for the same one. The screen also says it after it has shown what the hub asked for, so both end at one place when they moved at the same moment.
- The hub asks about unsaved text before it sends another place, so the screen does not ask again.
- The screen also says `changed` once its data has loaded, because the first visit opens the office of the person after the hub has asked what waits there.
- `version` and `busy` come from the person's conversations with the agent of the app, also when none is open.
- A message from the page of an app goes to `POST /api/chat` with `app` and without the router. The server finds the agent in the list of apps and checks there that the role of the person may use it. The agent checks the person's token as with any other message. Files and buttons of another agent are refused.
- "Try again" keeps the agent of the answer, in the app and in the whole hub. The app fixes the agent of one message and not of the conversation: in the whole hub the next message of the same conversation goes through the router again.
- The hub takes `place` and `changed` only from the frame itself and only from the origin of the agent. It builds its address from its own list of places and names, so an unknown place changes nothing and an unknown name is left out.
- The plots say `{ type: "open", parcel, variant, title }` when a project is open. The hub shows `title` beside the field as what the next question is about, with a button to ask without it. The project itself comes from the address.
- While the agent of the plots works, its editor can be looked at and not changed. Changes that wait to be saved are sent before the editor closes. When that fails the screen stays and puts its address back with `replaceState`, and from then on the hub asks.
- An invoice that was deleted leaves the address with `replaceState`. An address that still names it says that it is not there any more, and leads back to the list.

## Artifacts

An Artifact is a lasting result that a person comes back to, on the hub's page "Artifacts". An agent says so with `data-artifact`, sent after the card:

- `kind`: the name of the card without `data-`, now `pcBuilds`, `text`, `parcel`, `monthReport` or `companyMessage`. The content of the version is the data of the last card of this kind in the same answer. A new kind needs an entry in `ARTIFACT_KINDS` and in `cardsOf` (`src/lib/contract.ts`) and a drawing in `src/components/ArtifactCard.tsx`.
- `key`: which Artifact it is, up to 200 characters. An agent that changed the earlier result gives back the `artifact` that came with the message. Without a key it is a new Artifact, and the hub makes the key. An agent whose results have a lasting name of their own can give that as the key, also the first time.
- `name`: up to 200 characters, in the language of the screen. It is the name on the page until the person gives another.

A plot stays with its agent, which has only the current project. The key is the number of the plot, and a version is only the time of a change, without content, so every `data-artifact` adds one. The agent therefore sends it only after an answer that changed the project, also one that ended with an error. A kind like this needs an entry in `linkTo` (`src/lib/contract.ts`), which makes the card from the key.

A month report has the key of its company and month, so a report of the same month is always the same Artifact, from the chat or from the window. Its content holds names in both languages and no date of its making, because either would make a new version without a change. A report shows its own numbers for ever, also when the invoices have changed since.

A message to a company has a key of its own, which its agent makes with the first draft. The draft, each saved edit and the sent state are versions under this key. The agent keeps the message, and its screen reports the key after each saved edit and after the sending.

A key counts only within one person, agent and kind. The hub saves the version together with the answer, also when the answer ends with an error after the card. A content equal to the last version adds nothing. A card without `data-artifact`, such as a question about the budget, is not kept, and neither are cards from before this part of the protocol.

"Continue" puts the chosen version at the end of its conversation, so the agent gets it as `last` with its key, like any other last card. When the conversation was deleted, or there was none, it opens a new one. For a plot `last` is then only `{ parcelId }`. After a month report the agent keeps the company and the month, and counts from the invoices of now. After a message the panel shows it as it is now, and an older version stays only in the Artifact.

After signing in, the Artifacts of a guest go to the account. When both have one under the same key, all their versions become one history in the order of time, with new numbers, and the links in the answers follow.

The description of an agent for the router stays in the hub (`src/lib/agents/registry.ts`), because the router must also know an agent that is down.

## Decisions behind the hub

- Artifacts and their versions are apart from the conversations, and only their owner sees them, not even an admin ([ADR 0002](../../../docs/adr/0002-artifacts-outlive-conversations.md)).
- Everything belongs to a person: a conversation, its tasks and its skills. Somebody else's looks like something that does not exist. An admin sees everything of the work: all runs with their requests and results, skills, and the replay of a run with its messages. The list of conversations shows only one's own.
- A skill works only in its writer's conversations. An admin can share it with everyone, and from then on only admins change it, because it speaks to everyone's agents.
- At most two tasks run at once, and never two for the same agent in one conversation. Choosing an agent and the hub's own answers have a queue of their own.
- A task is broken off after 20 minutes (`TASK_MINUTES`), so an agent that never ends does not hold a place in the queue. The time in the queue does not count.
- Tokens and costs are in the table `usage.calls`, one row for each model call, written by the program that asks the model. So they are there also after Stop, for work outside the chat, and after the conversation is deleted. The provider does not tell the tokens of a call that was cut off. Northdesk's judge Jev is not a model of this system and leaves no row.
- Nothing repeats by itself, so an order cannot go out twice. After a crash a task is "interrupted", and after an error there is a button to try again.
- Agents decide on their own and say what they assumed. They ask only before sending an order, before deleting changes made by hand, and when they cannot start without an answer.
- Orders and plot projects stay with the agents, and their version is the true one.
- An agent gets the full text of all its skills (at most 10, 6000 characters each), after its own rules. Skills do not affect the reading of data, such as the requirements of a computer or the parameters of a plan.
- Northdesk accepts skills only with `ACCEPT_SKILLS=1`, which the hub sets when it starts the agent, and only from the hub: a person who opens its own panel cannot add instructions.
- Northdesk has a stream of its own from before this protocol, so its cards and types are copied in `src/lib/agents/vendor/northdesk`.
