import { endUsage, priceOf, type Source, writeCall } from "model-usage";

/** Model calls for the page of the monitoring. The agents of these tests are not real, so nobody else writes any. */
const add = (rest: { app: string; purpose: string; model: string; source: Source; subscriptionUsd?: number }) => {
  const { subscriptionUsd, ...call } = rest;
  const modelId = call.model.split(":")[1]!;
  const tokens = { input: 12_000, cacheRead: 250_000, cacheWrite: 4000, output: 3000 };
  const at = new Date();
  const costUsd = subscriptionUsd ?? priceOf(modelId, tokens, at);
  writeCall({ ...call, ...tokens, at, modelId, costUsd, billing: subscriptionUsd ? "subscription" : "api", costFrom: subscriptionUsd ? "claude-code" : costUsd === null ? null : "prices", ms: 900, outcome: "ok", run: null, person: null });
};
add({ app: "hub", purpose: "router", model: "anthropic:claude-haiku-5-5", source: "web" });
add({ app: "parcel", purpose: "layout", model: "claude-code:opus", source: "page", subscriptionUsd: 0.75 });
add({ app: "parcel", purpose: "picture", model: "google:made-up", source: "page" });
add({ app: "hub", purpose: "answer", model: "openai:gpt-6.1-terra", source: "eval" });
await endUsage();
