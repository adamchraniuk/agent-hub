import { join, resolve } from "node:path";
import { DEFAULT_AUTH_URL } from "auth-client";

const read = (name: string, fallback: string) => process.env[name]?.trim() || fallback;

export const config = {
  auth: () => read("AUTH_URL", DEFAULT_AUTH_URL),
  northdesk: () => read("NORTHDESK_URL", "http://127.0.0.1:3006"),
  pcBuilder: () => read("PC_BUILDER_URL", "http://127.0.0.1:3030"),
  parcel: () => read("PARCEL_URL", "http://127.0.0.1:3020"),
  writing: () => read("WRITING_URL", "http://127.0.0.1:3010"),
  invoices: () => read("INVOICES_URL", "http://127.0.0.1:3060"),
  router: (): string => read("ROUTER_MODEL", "claude-code:haiku"),
  hub: (): string => read("HUB_MODEL", config.router()),
  /** How many tasks the worker does at once: for the agents, and for the hub itself. */
  places: () => ({ agents: Number(process.env.TASKS_AT_ONCE) || 2, hub: Number(process.env.DESK_AT_ONCE) || 2 }),
  redis: () => read("REDIS_URL", "redis://127.0.0.1:6390"),
  serviceKeyFile: () => config.agentFile(join("auth", ".local", "service.key")),
  /** Cases that an admin makes from bad answers. They are files of the project, for `bun run eval`. */
  cases: () => read("CASES_DIR", join(".local", "cases")),
  agentFile: (path: string) => resolve(/* turbopackIgnore: true */ read("AGENTS_DIR", ".."), path),
};
