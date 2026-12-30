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

**Month Report**:
The state of one **Company** in one month: its **Invoices**, sums and open **Findings**. It is an **Artifact**.
_Avoid_: Summary, statement, closing

**Company Message**:
A message to a **Company** about its **Findings**. The agent drafts it, and only a person's click sends it. It is an **Artifact**.
_Avoid_: E-mail, notification, reminder
