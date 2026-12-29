import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { z } from "zod";
import { type ModelCall, ModelFailure, ProviderFailure } from "./model";

const TIMEOUT_MS = 180_000;
/** The only variables the program gets. API keys stay out, so the subscription pays and no key can leak. */
const PASSED = ["HOME", "PATH", "USER", "LOGNAME", "SHELL", "LANG", "TMPDIR", "CLAUDE_CONFIG_DIR", "APPDATA", "LOCALAPPDATA", "USERPROFILE", "SystemRoot"];

export type RunClaude = (args: string[], input: string, signal: AbortSignal) => Promise<string>;

export const passedEnv = (env: Record<string, string | undefined>) => Object.fromEntries(PASSED.flatMap((name) => (env[name] === undefined ? [] : [[name, env[name]]])));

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

const answer = z.object({ is_error: z.boolean(), subtype: z.string(), result: z.string().optional(), structured_output: z.unknown().optional() });

/** Calls the model through the Claude Code login on this computer. It gets no tools, settings or project files. */
export function claudeCodeCall(model: string, run: RunClaude = runClaude): ModelCall {
  return async ({ system, prompt, schema, signal }) => {
    const { $schema: _, ...shape } = z.toJSONSchema(schema);
    const args = ["-p", "--model", model, "--safe-mode", "--tools", "", "--strict-mcp-config", "--no-session-persistence",
      "--system-prompt", system, "--json-schema", JSON.stringify(shape), "--output-format", "json"];
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    let out: string;
    try {
      out = await run(args, prompt, signal ? AbortSignal.any([signal, timeout]) : timeout);
    } catch (cause) {
      const missing = (cause as NodeJS.ErrnoException).code === "ENOENT";
      throw new ProviderFailure(missing ? "Nie znaleziono programu claude. Zainstaluj Claude Code i zaloguj się." : timeout.aborted ? "Claude Code nie odpowiedział na czas." : "Nie udało się uruchomić Claude Code.", { cause });
    }
    let reply: z.infer<typeof answer>;
    try {
      reply = answer.parse(JSON.parse(out));
    } catch {
      throw new ProviderFailure("Claude Code nie zwrócił odpowiedzi. Sprawdź, czy jesteś zalogowany.");
    }
    const value = schema.safeParse(reply.structured_output);
    if (value.success && !reply.is_error) return value.data;
    if (reply.is_error && reply.subtype === "success")
      throw new ProviderFailure(/limit/i.test(reply.result ?? "") ? "Limit subskrypcji Claude jest wyczerpany. Spróbuj później." : "Claude Code zgłosił błąd. Sprawdź logowanie i spróbuj ponownie.");
    throw new ModelFailure("Model odpowiedział w złym formacie.");
  };
}
