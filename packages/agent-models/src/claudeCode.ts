import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { APICallError, type LanguageModel } from "ai";
import { z } from "zod";
import { type ClaudeCodeProblem, MESSAGES } from "./messages";

type Model = Extract<LanguageModel, { specificationVersion: "v4" }>;
type CallOptions = Parameters<Model["doGenerate"]>[0];
type Generated = Awaited<ReturnType<Model["doGenerate"]>>;

/** A whole garden takes up to five minutes on a busy computer. The hub gives a task twenty. */
const TIMEOUT_MS = 480_000;

/** The only variables the program gets. API keys stay out, so the subscription pays and no key can leak. */
const PASSED = [
  "HOME", "PATH", "USER", "LOGNAME", "SHELL", "LANG", "TMPDIR", "CLAUDE_CONFIG_DIR", "CLAUDE_CODE_OAUTH_TOKEN",
  "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "NODE_EXTRA_CA_CERTS",
  "APPDATA", "LOCALAPPDATA", "USERPROFILE", "SystemRoot",
];

export const passedEnv = (env: Record<string, string | undefined>): Record<string, string> =>
  Object.fromEntries(PASSED.flatMap((name) => (env[name] === undefined ? [] : [[name, env[name]]])));

/** Runs the program and gives back its standard output. Tests put their own in its place. */
export type RunClaude = (args: string[], input: string, signal: AbortSignal) => Promise<string>;

const runClaude: RunClaude = (args, input, signal) =>
  new Promise((resolve, reject) => {
    const child = spawn("claude", args, { cwd: tmpdir(), env: passedEnv(process.env) as NodeJS.ProcessEnv, signal, stdio: ["pipe", "pipe", "ignore"] });
    let out = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => { out += chunk; });
    child.on("error", reject);
    child.stdin.on("error", () => {});
    child.on("close", () => resolve(out));
    child.stdin.end(input);
  });

/** What Claude Code tells about the model and the cost of a call. */
export const claudeCodeMeter = {
  total_cost_usd: z.number().nonnegative().optional().catch(undefined),
  modelUsage: z.record(z.string(), z.object({ canonicalModel: z.string().optional(), outputTokens: z.number() })).optional().catch(undefined),
};

/** The parts of an answer of a model that `claudeCodeCost` and the monitoring read. */
export function claudeCodeMeasured({ total_cost_usd: costUsd, modelUsage = {} }: z.infer<z.ZodObject<typeof claudeCodeMeter>>): Pick<Generated, "response" | "providerMetadata"> {
  // Claude Code may ask a small model for help, so the one that wrote the answer is the one that wrote the most.
  const [main] = Object.entries(modelUsage).toSorted(([, a], [, b]) => b.outputTokens - a.outputTokens);
  return {
    ...(main && { response: { modelId: main[1].canonicalModel ?? main[0] } }),
    ...(costUsd !== undefined && { providerMetadata: { "claude-code": { costUsd } } }),
  };
}

const replySchema = z.object({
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
  ...claudeCodeMeter,
});

/** What the call would cost with an API key, as Claude Code itself counts it. */
export const claudeCodeCost = (metadata: Generated["providerMetadata"]): number | null => {
  const cost = metadata?.["claude-code"]?.costUsd;
  return typeof cost === "number" ? cost : null;
};

/** The program's own words can name the account, so they stay in `cause` and out of the message. */
const failure = (problem: ClaudeCodeProblem, cause?: unknown, statusCode?: number) =>
  new APICallError({ message: MESSAGES.en.claudeCode[problem], url: "claude-code", requestBodyValues: {}, statusCode, cause, isRetryable: false, data: { problem } });

export const claudeCodeProblem = (error: unknown): ClaudeCodeProblem | null =>
  APICallError.isInstance(error) && error.url === "claude-code" ? (error.data as { problem: ClaudeCodeProblem }).problem : null;

type Block = { type: "text"; text: string } | { type: "image"; source: { type: "base64"; media_type: string; data: string } };

function toRequest({ prompt, responseFormat, tools }: CallOptions) {
  if (tools?.length || prompt.some(({ role }) => role !== "system" && role !== "user")) throw new Error("claude-code takes one question without tools or earlier answers");
  const blocks = prompt.flatMap((message) => (message.role === "user" ? message.content : [])).map((part): Block => {
    if (part.type === "text") return { type: "text", text: part.text };
    if (part.type !== "file" || part.data.type !== "data" || !part.mediaType.startsWith("image/")) throw new Error("claude-code takes only text and images");
    const { data } = part.data;
    return { type: "image", source: { type: "base64", media_type: part.mediaType, data: typeof data === "string" ? data : Buffer.from(data).toString("base64") } };
  });
  const { $schema: _, ...schema } = (responseFormat?.type === "json" ? responseFormat.schema : undefined) ?? {};
  return {
    system: prompt.flatMap((message) => (message.role === "system" ? [message.content] : [])).join("\n\n"),
    blocks,
    withImages: blocks.some(({ type }) => type === "image"),
    schema: Object.keys(schema).length ? schema : undefined,
  };
}

/**
 * A model that answers through the Claude Code login on this computer, for your own local work only.
 * It gets no tools, settings or project files. The answer comes in one piece.
 */
export function claudeCodeModel(modelId: string, { run = runClaude, timeoutMs = TIMEOUT_MS }: { run?: RunClaude; timeoutMs?: number } = {}): Model {
  const doGenerate = async (options: CallOptions): Promise<Generated> => {
    const { system, blocks, withImages, schema } = toRequest(options);
    const args = [
      "-p", "--model", modelId, "--safe-mode", "--tools", "", "--strict-mcp-config", "--no-session-persistence", "--system-prompt", system,
      ...(withImages ? ["--input-format", "stream-json", "--output-format", "stream-json", "--verbose"] : ["--output-format", "json"]),
      ...(schema ? ["--json-schema", JSON.stringify(schema)] : []),
    ];
    const input = withImages
      ? `${JSON.stringify({ type: "user", message: { role: "user", content: blocks } })}\n`
      : blocks.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("\n");

    const timeout = AbortSignal.timeout(timeoutMs);
    let out: string;
    try {
      out = await run(args, input, options.abortSignal ? AbortSignal.any([options.abortSignal, timeout]) : timeout);
    } catch (error) {
      if (options.abortSignal?.aborted) throw options.abortSignal.reason ?? error;
      if ((error as NodeJS.ErrnoException).code === "ENOENT") throw failure("not-installed", error);
      throw failure(timeout.aborted ? "timeout" : "failed", error);
    }

    let reply: z.infer<typeof replySchema>;
    try {
      reply = replySchema.parse(JSON.parse(withImages ? (out.trimEnd().split("\n").at(-1) ?? "") : out));
    } catch (error) {
      throw failure("unreadable", error);
    }
    // Claude Code marks its own failures (login, limit) with subtype "success". Other subtypes mean the model gave no valid answer.
    if (reply.is_error && reply.subtype === "success") {
      const limit = reply.api_error_status === 429 || /\blimit\b/i.test(reply.result ?? "");
      throw failure(limit ? "limit" : "failed", new Error(reply.result), reply.api_error_status ?? (limit ? 429 : undefined));
    }

    const { usage } = reply;
    return {
      content: [{ type: "text", text: schema ? JSON.stringify(reply.structured_output) ?? "" : (reply.result ?? "") }],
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
      ...claudeCodeMeasured(reply),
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
