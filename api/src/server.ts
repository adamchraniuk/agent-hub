import { z } from "zod";
import type { AppConfig } from "../../shared/types.ts";
import { acceptsSkills, chatAvailable, handleChat } from "./agent/agent.ts";
import { createTools, type ToolCallTrace } from "./agent/tools.ts";
import { createMemoryInventory, createMemoryOrders, createMemorySupply } from "./backoffice/memory.ts";
import { createMemoryPurchasePatterns } from "./backoffice/patterns.ts";
import { handleBackoffice } from "./backoffice/routes.ts";
import { createSqliteBackoffice, DEFAULT_BACKOFFICE_DB_PATH } from "./backoffice/sqliteStore.ts";
import { CUSTOMERS, ORDER_ARCHIVE, ORDERS, PRODUCTS, QUALITY, STOCK, SUBSTITUTES, SUPPLY } from "./data.ts";
import { handleFlow } from "./flow/routes.ts";
import { resolveModel } from "./llm.ts";
import { conversationFromChat } from "./quality/convert.ts";
import { handleQuality, type QualityDeps } from "./quality/routes.ts";
import { createRuleJudges } from "./quality/ruleJudge.ts";
import { createSqliteQualityStore, DEFAULT_QUALITY_DB_PATH } from "./quality/sqliteStore.ts";
import { serveScenarios } from "./scenarios/serve.ts";

const PORT = Number(process.env.PORT ?? 3006);
// Accounts created in the chat, order requests and stock recounts outlive a restart; the rest is reseeded from data/.
const stored = createSqliteBackoffice(process.env.BACKOFFICE_DB_PATH || DEFAULT_BACKOFFICE_DB_PATH, CUSTOMERS);
const backoffice = {
  inventory: createMemoryInventory(PRODUCTS, STOCK, undefined, {
    saved: stored.stockRequests.load(),
    onChange: stored.stockRequests.save,
  }),
  customers: stored.customers,
  orders: createMemoryOrders(ORDERS),
  patterns: createMemoryPurchasePatterns([...ORDERS, ...ORDER_ARCHIVE]),
  supply: createMemorySupply(SUPPLY, SUBSTITUTES),
  orderRequests: stored.orderRequests,
};

const chatModel = resolveModel(process.env.CHAT_MODEL, "CHAT_MODEL", process.env);
const quality: QualityDeps = {
  store: createSqliteQualityStore(process.env.QUALITY_DB_PATH || DEFAULT_QUALITY_DB_PATH, QUALITY),
  judges: createRuleJudges(process.env, (failure) =>
    console.warn(`rule judge gave no answer: ${failure.questionId} (${failure.reason})`),
  ),
  preferredProvider: process.env.JUDGE_PROVIDER,
  suggestionModel: chatModel.ok ? chatModel.model : undefined,
  onError: (error) =>
    console.warn(`rule suggestion failed: ${error instanceof Error ? error.name : "unknown error"}`),
};

const PERSONAL_FIELDS = new Set(["contactName", "taxId", "email", "phone", "proof"]);

// Tool names and inputs only: what the customer and the assistant wrote stays out of the server log,
// and so do the identifiers a customer proves their account with.
function logToolCall(trace: ToolCallTrace): void {
  const input = JSON.stringify(trace.input, (field, value) => (PERSONAL_FIELDS.has(field) ? "[redacted]" : value));
  console.log(`chat tool ${trace.tool} ${trace.ok ? "ok" : "failed"} ${trace.durationMs}ms ${input}`);
}

function logChatError(error: unknown): void {
  console.warn(`chat failed: ${error instanceof Error ? `${error.name}: ${error.message}` : "unknown error"}`);
}

function notFound(what: string): Response {
  return Response.json({ error: `Not found: ${what}` }, { status: 404 });
}

async function route(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.split("/").filter(Boolean).slice(1);
  const [resource] = path;
  const method = request.method;

  if (resource === "config" && method === "GET") {
    const config: AppConfig = { chatAvailable: chatAvailable(process.env), acceptsSkills: acceptsSkills(process.env) };
    return Response.json(config);
  }
  if (resource === "chat" && method === "POST") {
    return handleChat(request, {
      deps: backoffice,
      env: process.env,
      onToolCall: logToolCall,
      onError: logChatError,
      onConversation: ({ chatId, messages }) => {
        const conversation = conversationFromChat(chatId, messages, new Date());
        if (conversation) quality.store.saveConversation(conversation);
      },
    });
  }
  if (resource === "quality") {
    const response = await handleQuality(request, path.slice(1), quality);
    if (response) return response;
  }
  if (resource === "flow") {
    const response = handleFlow(request, path.slice(1), {
      tools: createTools(backoffice),
      getConversation: (id) => quality.store.getConversation(id),
    });
    if (response) return response;
  }
  if (resource === "scenarios") return (await serveScenarios(request, path.slice(1))) ?? notFound(url.pathname);
  const backofficeResponse = await handleBackoffice(request, path, backoffice);
  if (backofficeResponse) return backofficeResponse;
  return notFound(url.pathname);
}

Bun.serve({
  port: PORT,
  // A chat stream waiting on the model and a Quality evaluation of a whole conversation can stay silent
  // longer than Bun's default idle timeout.
  idleTimeout: 0,
  async fetch(request) {
    try {
      return await route(request);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return Response.json({ error: "Invalid request", issues: error.issues }, { status: 400 });
      }
      console.error(error);
      return Response.json({ error: "Server error" }, { status: 500 });
    }
  },
});

console.log(`API: http://localhost:${PORT}`);
