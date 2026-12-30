import { DEFAULT_MODEL } from "agent-models";

export interface Settings {
  /** Where the screen passes the requests on to. */
  api: URL;
  /** Where people open the screen. Only its pages may use the API from a browser. */
  screen: URL;
  northdesk: URL;
  /** provider:model. Without it everything but the work of a model goes on. An empty MODEL means none. */
  model?: string;
  auth?: string;
  database?: string;
}

type Env = Record<string, string | undefined>;

export const readSettings = (env: Env = process.env): Settings => ({
  api: new URL(env.INVOICES_API_URL?.trim() || "http://127.0.0.1:3070"),
  screen: new URL(env.INVOICES_URL?.trim() || "http://127.0.0.1:3060"),
  northdesk: new URL(env.NORTHDESK_URL?.trim() || "http://127.0.0.1:3006"),
  model: (env.MODEL ?? DEFAULT_MODEL).trim() || undefined,
  auth: env.AUTH_URL?.trim() || undefined,
  database: env.DATABASE_URL?.trim() || undefined,
});
