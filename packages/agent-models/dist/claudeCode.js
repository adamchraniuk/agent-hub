import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { APICallError } from "ai";
import { z } from "zod";
import { MESSAGES } from "./messages.js";
const TIMEOUT_MS = 300_000;
/** The only variables the program gets. API keys stay out, so the subscription pays and no key can leak. */
const PASSED = [
    "HOME", "PATH", "USER", "LOGNAME", "SHELL", "LANG", "TMPDIR", "CLAUDE_CONFIG_DIR", "CLAUDE_CODE_OAUTH_TOKEN",
    "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "NODE_EXTRA_CA_CERTS",
    "APPDATA", "LOCALAPPDATA", "USERPROFILE", "SystemRoot",
];
export const passedEnv = (env) => Object.fromEntries(PASSED.flatMap((name) => (env[name] === undefined ? [] : [[name, env[name]]])));
const runClaude = (args, input, signal) => new Promise((resolve, reject) => {
    const child = spawn("claude", args, { cwd: tmpdir(), env: passedEnv(process.env), signal, stdio: ["pipe", "pipe", "ignore"] });
    let out = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => { out += chunk; });
    child.on("error", reject);
    child.stdin.on("error", () => { });
    child.on("close", () => resolve(out));
    child.stdin.end(input);
});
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
});
/** The program's own words can name the account, so they stay in `cause` and out of the message. */
const failure = (problem, cause, statusCode) => new APICallError({ message: MESSAGES.en.claudeCode[problem], url: "claude-code", requestBodyValues: {}, statusCode, cause, isRetryable: false, data: { problem } });
export const claudeCodeProblem = (error) => APICallError.isInstance(error) && error.url === "claude-code" ? error.data.problem : null;
function toRequest({ prompt, responseFormat, tools }) {
    if (tools?.length || prompt.some(({ role }) => role !== "system" && role !== "user"))
        throw new Error("claude-code takes one question without tools or earlier answers");
    const blocks = prompt.flatMap((message) => (message.role === "user" ? message.content : [])).map((part) => {
        if (part.type === "text")
            return { type: "text", text: part.text };
        if (part.type !== "file" || part.data.type !== "data" || !part.mediaType.startsWith("image/"))
            throw new Error("claude-code takes only text and images");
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
export function claudeCodeModel(modelId, { run = runClaude, timeoutMs = TIMEOUT_MS } = {}) {
    const doGenerate = async (options) => {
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
        let out;
        try {
            out = await run(args, input, options.abortSignal ? AbortSignal.any([options.abortSignal, timeout]) : timeout);
        }
        catch (error) {
            if (options.abortSignal?.aborted)
                throw options.abortSignal.reason ?? error;
            if (error.code === "ENOENT")
                throw failure("not-installed", error);
            throw failure(timeout.aborted ? "timeout" : "failed", error);
        }
        let reply;
        try {
            reply = replySchema.parse(JSON.parse(withImages ? (out.trimEnd().split("\n").at(-1) ?? "") : out));
        }
        catch (error) {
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
