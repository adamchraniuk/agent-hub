# Agent Hub

One system of agents with a hub that talks to people and hands their requests to the right agent.

## Language

### Hub

**Artifact**:
A lasting result of an agent's work that a person comes back to, such as a computer build or a **Month Report**. It belongs to one person and outlives the conversation in which it was made.
_Avoid_: Card, output, file, document

**Artifact Version**:
One saved state of an **Artifact**. It never changes; a new state is a new version.
_Avoid_: Revision, snapshot, copy

**Desk**:
The first place in the hub, where a person sees every **Waiting Thing** and a new conversation starts. Here a person may put a thing off, or close a **Finding** as fine with a reason, and take both back. It approves, orders, sends and pays nothing. In Polish "Biurko".
_Avoid_: Home, dashboard, start page

**Waiting Thing**:
Something that only the person can move on: an order without a decision, an open **Finding**, **Invoices** to check, a **Company Message** that was not sent, an import without a **Company**, or a plot whose every design breaks a rule. The **Desk** leads to it. Of an **App** it shows the first **Matter** and the way to the rest. In Polish "rzecz".

**Matter**:
What a person settles in one step when they go through an **App** one by one. In the **Invoices** it is an **Invoice** to check or with an open **Finding**, or an open **Finding** that has no **Invoice**. In the plots it is a project whose every design breaks a rule and that has no decision. The agent counts them, and its number is the same everywhere. In Polish "sprawa".
_Avoid_: Case, task, item

**Put Off**:
A **Waiting Thing** that the person took off the **Desk** until a day. It comes back on that day, or at once when its row stands for more or its values have changed. The agent does not know of it. In Polish "odłożone".

**Asked Company**:
A **Finding** named in a **Company Message** that was sent less than seven days ago. It is listed apart, because it waits for the **Company** and not for the person. In Polish "czeka na odpowiedź firmy".
_Avoid_: Task, to-do, notification

**Recent Work**:
The computer builds and texts changed last, on the **Desk**. They have no state that waits for anybody. In Polish "Ostatnio".
_Avoid_: Waiting, history

**Tab**:
An open conversation, **Artifact** or **Trail** at the top of the hub. Closing it deletes nothing.
_Avoid_: Card, window, page

**App**:
An agent with places of its own in the hub, such as **Invoices** or the plots: its screen on the whole page, its places and its conversations in the column, and a field that writes only to it. In Polish "aplikacja".
_Avoid_: Module, section, tool, window

**Start**:
The first place of the **Invoices** as an **App**: the **Matter** to begin with, the costs with no payment noted, by day, the costs of a month and the **Invoices** added last. In Polish "Start".
_Avoid_: Dashboard, home, summary

**Conversation List**:
The person's own conversations in the column on the left of the hub, the newest first. Deleting a conversation there deletes it for good, unlike closing a **Tab**. In Polish "Twoje rozmowy".
_Avoid_: Sidebar, history, inbox

**Trail**:
The way of one matter through its documents, from the request and the order to the **Invoice**, the **Month Report** and the **Company Message**. It follows only stored links, and nothing of it is saved. In Polish "Nić".
_Avoid_: Case, history, timeline, thread

### Writing

**Fix**:
One change that the writing agent proposes in a corrected text, with its reason. The person takes it or leaves it, and every **Fix** starts as taken. In Polish "poprawka".
_Avoid_: Correction, suggestion, edit, difference

**Blocked Fix**:
A **Fix** that would lose a number, an address or a name. Code leaves it out, and nobody can take it.
_Avoid_: Rejected, skipped, left

### Accounting

**Office**:
The accounting firm for which a person works. Each person has an **Office** of their own, filled with made-up data.
_Avoid_: Tenant, workspace, bureau

**Company**:
A business whose books the **Office** keeps, such as Northdesk. A buyer in Northdesk is a customer, not a **Company**.
_Avoid_: Client, customer, account

**Invoice**:
A sales or cost invoice of one **Company**. It is data of the accounting agent, not an **Artifact**.
_Avoid_: Bill, document, receipt

**Source**:
A place from which **Invoices** come: Northdesk, the simulated KSeF, or files added by hand.
_Avoid_: Provider, integration, channel

**Finding**:
Something about an **Invoice**, or about one that is missing, that a person has to look at. Code finds it, not the model.
_Avoid_: Error, issue, alert, warning

**Decision**:
What a person says about an **Invoice**: approved or rejected. The same person can take it back at any time, and the **Invoice** then waits for one again. Each of these stays in its history.
_Avoid_: Status, acceptance, booking

**Passage**:
A line of an **Invoice**, or a few sentences of its document. Questions about contents are answered only from **Passages**.
_Avoid_: Chunk, fragment, snippet

**Month Report**:
The state of one **Company** in one month: its **Invoices**, sums and open **Findings**. It is an **Artifact**.
_Avoid_: Summary, statement, closing

**Company Message**:
A message to a **Company** about its **Findings**. The agent drafts it, and only a person's click sends it. It is an **Artifact**.
_Avoid_: E-mail, notification, reminder

### Garden

**Species**:
A kind of plant that the garden planner knows: its names, grown size, light needs, seasons and **Look**. Every **Species** has one **Form**.
_Avoid_: Plant type, item, model

**Plant**:
One or more pieces of a **Species** standing in a bed, a hedge or alone as a tree of one garden.
_Avoid_: Species, object

**Form**:
The broad kind of a **Species**: tree, shrub, perennial or grass.
_Avoid_: Type, category

**Look**:
How a **Species** is drawn in the 3D garden, so that a person recognises it without a label.
_Avoid_: Model, texture, skin

**Shape**:
A way to build a **Look**, such as a rosette of leaves or a tuft of blades. Many **Species** share one **Shape** and differ in its settings.
_Avoid_: Form, template, builder

**Season State**:
One of four states of a **Look** in a year: leaves, bloom, autumn or winter.
_Avoid_: Season, phase

**Starter Species**:
A **Species** that comes with the system. Once an admin changes it, a new version of the system leaves it alone.
_Avoid_: Default, seed, built-in

**Hidden Species**:
A **Species** that nobody can choose any more, but that gardens planted with it still show.
_Avoid_: Deleted, archived, inactive

**Variety**:
A cultivar named after its **Species**, such as 'Limelight'. It changes only the name of a **Plant**: size and **Look** come from the **Species**.
_Avoid_: Subspecies, version

**Approximate Look**:
The general shape of a **Form**, drawn for a **Plant** whose **Species** is not known or has no **Look** of its own.
_Avoid_: Placeholder, fallback

**Piece**:
One concrete thing that can stand in a garden, such as a log swing with two seats: its names, real size, **Style**, materials and model.
_Avoid_: Product, item, furniture, model

**Set**:
All **Pieces** of one kind, such as swings or sheds. A garden thing without a **Set** has no **Piece**.
_Avoid_: Category, type, collection

**Build**:
A way to construct a **Piece** in 3D at any size. Many **Pieces** share one **Build** and differ in its settings.
_Avoid_: Mesh, template, generator

**Style**:
The character of a **Piece**: classic, modern, rustic, industrial, natural or for children. One garden keeps to one **Style** and at most one more.
_Avoid_: Theme, look

**Closest Piece**:
The plain **Piece** of the same **Set** and nearest size that is drawn for a garden thing saved without a **Piece**. The saved garden does not change.
_Avoid_: Default, fallback
