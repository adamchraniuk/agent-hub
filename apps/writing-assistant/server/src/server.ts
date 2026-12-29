import { createAuth } from "auth-client";
import { SERVER_URL } from "../../shared/types.ts";
import { createApp } from "./app.ts";
import { loadRules } from "./harness/prompt.ts";
import { resolveModel } from "./llm.ts";

const { hostname, port } = new URL(SERVER_URL);
const rules = loadRules();
const model = resolveModel(process.env.TRANSLATE_MODEL, "TRANSLATE_MODEL", process.env);
const extensionId = process.env.EXTENSION_ID?.trim() || undefined;

const app = createApp({ auth: createAuth({ url: process.env.AUTH_URL?.trim() || undefined }), model, rules, extensionId });
Bun.serve({
  hostname,
  port: Number(port),
  // Above the extension's 25 s fetch limit; Bun's default of 10 s would cut a slow model answer.
  idleTimeout: 30,
  fetch: (request, server) => {
    if (new URL(request.url).pathname === "/api/agent/chat") server.timeout(request, 150);
    return app(request);
  },
});

console.log(`writing-assistant server on ${SERVER_URL}, rules ${rules.version}`);
console.log(model.ok ? `model: ${model.spec}` : `model unavailable: ${model.reason.en}`);
if (!extensionId) {
  console.warn("EXTENSION_ID is not set, so the extension is refused; the hub works. Load the extension, copy its id from chrome://extensions to EXTENSION_ID in .env and restart the server.");
}
