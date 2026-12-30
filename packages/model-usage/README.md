# model-usage

One row for each model call of the whole system, in the table `usage.calls`: when, which app and what for, the model, tokens (input, read from the cache, written to it, output), time, outcome, cost, the hub's task, the account and where the work came from. Never what anybody wrote.

The program that asks the model writes the row, so also a failed or stopped call has one, and a repeated try is a call of its own. The hub reads the table for its monitoring. Rows stay when a conversation is deleted.

```ts
const call = trackedCall("anthropic:claude-opus-5-6", { app: "parcel", purpose: "layout", env: process.env });
const model = tracked(resolveModel(spec, options), { app: "pc-builder", model: spec });   // any model of the AI SDK
await asUsage(fromRequest(who, request.headers), () => work());                           // for whom, and for which task
```

- **An answer never waits for this table and never fails because of it.** When the database does not answer, nothing is saved for a minute.
- An app with one model for everything names the purpose where it asks: `asUsage({ purpose: "letter" }, () => …)`.
- Calls of the Chrome extension have the source `extension`, and scenarios played on a model in Northdesk's panel count as tests.
- `fromRequest` believes the header `x-hub-run` only when the hub sends the request. Otherwise anybody could add costs to somebody else's task.
- A script that tests a model calls `evalUsage()` at the start and `await endUsage()` at the end. The hub leaves its calls out of the sums until asked.
- In tests nothing is saved without `useUsageDatabase(openUsageDatabase(await testDatabase()))`.

## Cost

With an API key the cost is counted from `src/prices.ts` at the time of the call and stays in the row, so a later price does not change history. On a Claude subscription it is what Claude Code says the call would cost with a key: nobody pays it, so it is never added to the cost of the API.

When a provider changes a price, add an entry with `from` and keep the old one. A model without a price gets a row without a cost, and the monitoring says so. Add its price and run `bun run --cwd packages/model-usage reprice`: it fills in the empty costs and changes no other. The cost of pictures is not known yet. Batch, priority and regional prices are not counted.
