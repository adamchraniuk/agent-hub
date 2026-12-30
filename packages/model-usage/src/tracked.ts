import { type CallOptions, claudeCodeCost, claudeCodeProblem, type ModelCall, modelCall, type ResolveOptions, resolveModel } from "agent-models";
import { APICallError, type ImageModel, type LanguageModel, wrapImageModel, wrapLanguageModel } from "ai";
import { currentWork } from "./context";
import { priceOf, type Tokens } from "./prices";
import { shared } from "./shared";
import { type Outcome, writeCall } from "./store";

export interface CallInfo {
  /** The name that the hub has for the agent, or "hub". */
  app: string;
  /** The setting, such as "claude-code:opus". */
  model: string;
  purpose?: string;
}

type Wrapped = Parameters<typeof wrapLanguageModel>[0]["model"];
type Middleware = Exclude<Parameters<typeof wrapLanguageModel>[0]["middleware"], unknown[]>;
type Generated = Awaited<ReturnType<NonNullable<Middleware["wrapGenerate"]>>>;

const NONE: Tokens = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };

function tokensOf({ inputTokens: { total = 0, noCache, cacheRead = 0, cacheWrite = 0 }, outputTokens }: Generated["usage"]): Tokens {
  return { input: noCache ?? Math.max(0, total - cacheRead - cacheWrite), cacheRead, cacheWrite, output: outputTokens.total ?? 0 };
}

function outcomeOf(error: unknown, signal: AbortSignal | undefined): Outcome {
  if (signal?.aborted) return (signal.reason as Error | undefined)?.name === "TimeoutError" ? "timeout" : "aborted";
  const problem = claudeCodeProblem(error);
  if (problem === "timeout") return "timeout";
  return problem === "limit" || (APICallError.isInstance(error) && error.statusCode === 429) ? "limit" : "failed";
}

interface Answer {
  tokens?: Tokens;
  modelId?: string;
  metadata?: Generated["providerMetadata"];
}

/** Gives back what ends the call. Only its first use counts. */
function begin({ app, model, purpose }: CallInfo, usualId: string, price = priceOf) {
  const started = performance.now();
  const { person = null, run = null, source = shared().usual, purpose: ofWork } = currentWork();
  let open = true;
  return (outcome: Outcome, { tokens, modelId = usualId, metadata }: Answer = {}) => {
    if (!open) return;
    open = false;
    const at = new Date();
    const subscription = model.startsWith("claude-code:");
    const known = subscription ? claudeCodeCost(metadata) : tokens ? (price(modelId, tokens, at) ?? price(usualId, tokens, at)) : null;
    writeCall({
      at, app, purpose: purpose ?? ofWork ?? null, model, modelId, billing: subscription ? "subscription" : "api", ...(tokens ?? NONE), ms: Math.round(performance.now() - started), outcome,
      costUsd: known, costFrom: known === null ? null : subscription ? "claude-code" : "prices", run, person, source,
    });
  };
}

/** The same model, but each of its calls leaves a row, also one that failed or was stopped. A repeated try is a call of its own. */
export function tracked(original: LanguageModel, call: CallInfo): LanguageModel {
  if (typeof original === "string") throw new Error("A model given by name cannot be tracked");
  return wrapLanguageModel({
    model: original as Wrapped,
    middleware: {
      specificationVersion: "v4",
      wrapGenerate: async ({ doGenerate, params, model }) => {
        const end = begin(call, model.modelId);
        try {
          const result = await doGenerate();
          end("ok", { tokens: tokensOf(result.usage), modelId: result.response?.modelId, metadata: result.providerMetadata });
          return result;
        } catch (error) {
          end(outcomeOf(error, params.abortSignal));
          throw error;
        }
      },
      wrapStream: async ({ doStream, params: { abortSignal: signal }, model }) => {
        const end = begin(call, model.modelId);
        const stopped = () => end(outcomeOf(undefined, signal));
        signal?.addEventListener("abort", stopped, { once: true });
        const over: typeof end = (...how) => {
          signal?.removeEventListener("abort", stopped);
          end(...how);
        };
        try {
          const { stream, ...rest } = await doStream();
          const reader = stream.getReader();
          let modelId: string | undefined;
          let broken = false;
          type Part = typeof stream extends ReadableStream<infer P> ? P : never;
          return {
            ...rest,
            stream: new ReadableStream<Part>({
              async pull(out) {
                try {
                  const { done, value } = await reader.read();
                  if (done) {
                    over("failed");
                    return out.close();
                  }
                  if (value.type === "response-metadata") modelId = value.modelId;
                  if (value.type === "error") broken = true;
                  if (value.type === "finish") over(broken ? "failed" : "ok", { tokens: tokensOf(value.usage), modelId, metadata: value.providerMetadata });
                  out.enqueue(value);
                } catch (error) {
                  over(outcomeOf(error, signal));
                  out.error(error);
                }
              },
              cancel(reason) {
                over("aborted");
                return reader.cancel(reason);
              },
            }),
          };
        } catch (error) {
          over(outcomeOf(error, signal));
          throw error;
        }
      },
    },
  });
}

/** Providers charge for pictures in ways of their own, so their cost stays unknown. */
export function trackedImage(original: ImageModel, call: CallInfo): ImageModel {
  if (typeof original === "string") throw new Error("A model given by name cannot be tracked");
  return wrapImageModel({
    model: original as Parameters<typeof wrapImageModel>[0]["model"],
    middleware: {
      specificationVersion: "v4",
      wrapGenerate: async ({ doGenerate, params, model }) => {
        const end = begin(call, model.modelId, () => null);
        try {
          const result = await doGenerate();
          end("ok", { tokens: { ...NONE, input: result.usage?.inputTokens ?? 0, output: result.usage?.outputTokens ?? 0 } });
          return result;
        } catch (error) {
          end(outcomeOf(error, params.abortSignal));
          throw error;
        }
      },
    },
  });
}

/** `resolveCall` of agent-models with a row for each call. */
export const trackedCall = (spec: string, { app, purpose, ...options }: ResolveOptions & CallOptions & Omit<CallInfo, "model">): ModelCall =>
  modelCall(tracked(resolveModel(spec, options), { app, purpose, model: spec }), options);
