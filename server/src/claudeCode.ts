import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { APICallError, type LanguageModel } from "ai";
import { z } from "zod";

type Model = Extract<LanguageModel, { specificationVersion: "v4" }>;
type CallOptions = Parameters<Model["doGenerate"]>[0];
type Generated = Awaited<ReturnType<Model["doGenerate"]>>;

const TIMEOUT_MS = 120_000;
/** With one of these set, Claude Code would bill an API account or another provider instead of the subscription. */
const BILLED_ELSEWHERE = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX", "CLAUDE_CODE_USE_FOUNDRY"];

export type RunClaude = (args: string[], input: string, signal: AbortSignal) => Promise<string>;

const runClaude: RunClaude = (args, input, signal) =>
  new Promise((resolve, reject) => {
    const env = { ...process.env };
    for (const name of BILLED_ELSEWHERE) delete env[name];
    const child = spawn("claude", args, { cwd: tmpdir(), env, signal, stdio: ["pipe", "pipe", "ignore"] });
    let out = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => { out += chunk; });
    child.on("error", reject);
    child.stdin.on("error", () => {});
    child.on("close", () => resolve(out));
    child.stdin.end(input);
  });

const answerSchema = z.object({
  is_error: z.boolean(),
  subtype: z.string(),
  api_error_status: z.number().nullish(),
  result: z.string().optional(),
  structured_output: z.unknown().optional(),
  usage: z.object({
    input_tokens: z.number(),
    output_tokens: z.number(),
    cache_creation_input_tokens: z.number().default(0),
    cache_read_input_tokens: z.number().default(0),
  }),
});

function failure(message: string, statusCode?: number, cause?: unknown) {
  return new APICallError({ message: `Claude Code: ${message}`, url: "claude-code", requestBodyValues: {}, statusCode, cause, isRetryable: false });
}

const withoutDialect = ({ $schema: _, ...schema }: Record<string, unknown>) => schema;

function toRequest({ prompt, responseFormat }: CallOptions) {
  return {
    system: prompt.flatMap((message) => (message.role === "system" ? [message.content] : [])).join("\n\n"),
    input: prompt
      .flatMap((message) => (message.role === "user" ? message.content : []))
      .flatMap((part) => (part.type === "text" ? [part.text] : []))
      .join("\n"),
    schema: responseFormat?.type === "json" && responseFormat.schema
      ? withoutDialect(responseFormat.schema as Record<string, unknown>)
      : undefined,
  };
}

/** A model that answers through the Claude Code login on this computer, for local work only. The answer comes in one piece. */
export function claudeCodeModel(modelId: string, run: RunClaude = runClaude): Model {
  const doGenerate = async (options: CallOptions): Promise<Generated> => {
    const { system, input, schema } = toRequest(options);
    const args = ["-p", "--model", modelId, "--safe-mode", "--tools", "", "--strict-mcp-config", "--no-session-persistence",
      "--system-prompt", system, "--output-format", "json", ...(schema ? ["--json-schema", JSON.stringify(schema)] : [])];
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    let out: string;
    try {
      out = await run(args, input, options.abortSignal ? AbortSignal.any([options.abortSignal, timeout]) : timeout);
    } catch (error) {
      if (options.abortSignal?.aborted) throw options.abortSignal.reason ?? error;
      if ((error as NodeJS.ErrnoException).code === "ENOENT") throw failure("the claude program was not found. Install Claude Code and log in.", undefined, error);
      throw failure(timeout.aborted ? `no answer in ${TIMEOUT_MS / 1000} s` : String(error), undefined, error);
    }

    let reply: z.infer<typeof answerSchema>;
    try {
      reply = answerSchema.parse(JSON.parse(out));
    } catch (error) {
      throw failure("the answer could not be read", undefined, error);
    }
    if (reply.is_error) {
      const reason = reply.result ?? reply.subtype;
      throw failure(reason, reply.api_error_status ?? (/\blimit\b/i.test(reason) ? 429 : undefined));
    }

    const text = schema && reply.structured_output !== undefined ? JSON.stringify(reply.structured_output) : (reply.result ?? "");

    const { usage } = reply;
    return {
      content: [{ type: "text", text }],
      finishReason: { unified: "stop", raw: reply.subtype },
      usage: {
        inputTokens: {
          total: usage.input_tokens + usage.cache_creation_input_tokens + usage.cache_read_input_tokens,
          noCache: usage.input_tokens,
          cacheRead: usage.cache_read_input_tokens,
          cacheWrite: usage.cache_creation_input_tokens,
        },
        outputTokens: { total: usage.output_tokens, text: undefined, reasoning: undefined },
      },
      warnings: [],
    };
  };

  return {
    specificationVersion: "v4",
    provider: "claude-code",
    modelId,
    supportedUrls: {},
    doGenerate,
    doStream: () => Promise.reject(new Error("claude-code does not stream")),
  };
}
