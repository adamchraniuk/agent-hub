import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { z } from "zod";
import type { ModelCall } from "./resolve";

/** The only variables the program gets. API keys stay out, so the subscription pays and no key can leak. */
const PASSED = ["HOME", "PATH", "USER", "LOGNAME", "SHELL", "LANG", "TMPDIR", "CLAUDE_CONFIG_DIR"];

const answer = z.object({ is_error: z.boolean(), structured_output: z.unknown().optional() });

function run(args: string[], input: string, signal: AbortSignal): Promise<string> {
  const env = Object.fromEntries(PASSED.flatMap((name) => (process.env[name] === undefined ? [] : [[name, process.env[name]]])));
  return new Promise((resolve, reject) => {
    const child = spawn("claude", args, { cwd: tmpdir(), env: env as NodeJS.ProcessEnv, signal, stdio: ["pipe", "pipe", "ignore"] });
    let out = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => { out += chunk; });
    child.on("error", reject);
    child.stdin.on("error", () => {});
    child.on("close", () => resolve(out));
    child.stdin.end(input);
  });
}

/** Calls the model through the Claude Code login on this computer. It gets no tools, settings or project files. */
export const claudeCodeCall = (model: string): ModelCall => async ({ system, prompt, schema, signal }) => {
  const { $schema: _, ...shape } = z.toJSONSchema(schema);
  const out = await run(["-p", "--model", model, "--safe-mode", "--tools", "", "--strict-mcp-config", "--no-session-persistence",
    "--system-prompt", system, "--json-schema", JSON.stringify(shape), "--output-format", "json"], prompt, signal);
  const reply = answer.parse(JSON.parse(out));
  if (reply.is_error) throw new Error("Claude Code reported an error");
  return schema.parse(reply.structured_output);
};
