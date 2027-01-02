# audit-log

Who signed in, and who opened, took, changed or removed an Invoice. One row for each event, in the schema `audit` of the shared [database](../database). The login and the [invoices](../../apps/invoice-assistant) write, and the hub shows the log to an admin at `/log`.

```ts
const log = openAuditLog("invoices", url);
await log.write({ event: "approved", who, things: ids }, on);        // saved or lost together with the change
await log.writeOnce({ event: "invoice-opened", who, things: [id] }); // at most once in 10 minutes for a person
```

- **Never what was in it:** no number of an Invoice, company, amount, name of a file, password or typed e-mail. `things` are ids, and `detail` is a word of the program, such as the name of a model. The name of a person with an account is there, a guest has none.
- **A change and its event are one transaction.** A download and a document for a model wait for their event, and do not happen without it. Only the login goes on when an event cannot be saved, so that the log never locks out the admin; the error is in the log of the program.
- **Events are only added.** The database refuses to change them, and to remove one younger than 12 months. Older ones are removed once a day. This protects against a mistake in a program, and not against somebody who has the password of the database.
- **Not in it:** a try that was stopped by the limit of sign-ins, reading the list of Invoices, answers of the agent in the chat, and closing a Finding.

A new event is a name in `EVENTS` and its words on the page of the hub (`apps/hub/src/app/log/page.tsx`).
