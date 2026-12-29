import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { z } from "zod";
import { type ModelCall, ModelFailure, ProviderFailure } from "./model";

const TIMEOUT_MS = 300_000;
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

const answer = z.object({
  is_error: z.boolean(),
  subtype: z.string(),
  result: z.string().optional(),
  structured_output: z.unknown().optional(),
  usage: z.object({ input_tokens: z.number(), output_tokens: z.number(), cache_creation_input_tokens: z.number().default(0), cache_read_input_tokens: z.number().default(0) }),
});

const withPhoto = (prompt: string, photo: Uint8Array) => `${JSON.stringify({
  type: "user",
  message: { role: "user", content: [
    { type: "image", source: { type: "base64", media_type: "image/jpeg", data: Buffer.from(photo).toString("base64") } },
    { type: "text", text: prompt },
  ] },
})}\n`;

/** Calls the model through the Claude Code login on this computer. It gets no tools, settings or project files. */
export function claudeCodeCall(model: string, run: RunClaude = runClaude): ModelCall {
  return async ({ system, prompt, schema, photo, signal }) => {
    const { $schema: _, ...shape } = z.toJSONSchema(schema);
    const args = ["-p", "--model", model, "--safe-mode", "--tools", "", "--strict-mcp-config", "--no-session-persistence",
      "--system-prompt", system, "--json-schema", JSON.stringify(shape), ...(photo ? ["--input-format", "stream-json", "--output-format", "stream-json", "--verbose"] : ["--output-format", "json"])];
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    let out: string;
    try {
      out = await run(args, photo ? withPhoto(prompt, photo) : prompt, signal ? AbortSignal.any([signal, timeout]) : timeout);
    } catch (error) {
      const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
      throw new ProviderFailure(missing ? "Nie znaleziono programu claude. Zainstaluj Claude Code i zaloguj się." : timeout.aborted ? "Claude Code nie odpowiedział na czas." : String(error), { cause: error });
    }
    let reply: z.infer<typeof answer>;
    try {
      reply = answer.parse(JSON.parse(photo ? (out.trimEnd().split("\n").at(-1) ?? "") : out));
    } catch (error) {
      throw new ProviderFailure("Claude Code nie zwrócił odpowiedzi.", { cause: error });
    }
    const { usage: u } = reply;
    const usage = { input: u.input_tokens + u.cache_creation_input_tokens + u.cache_read_input_tokens, output: u.output_tokens };
    const value = schema.safeParse(reply.structured_output);
    if (value.success && !reply.is_error) return { value: value.data, usage };
    if (reply.is_error && reply.subtype === "success") throw new ProviderFailure(`Claude Code: ${reply.result ?? "błąd"}`);
    throw new ModelFailure("Model zwrócił odpowiedź w złym formacie.", usage);
  };
}
