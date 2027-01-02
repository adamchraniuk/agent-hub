import { DEFAULT_MODEL } from "agent-models";

export interface Settings {
  /** Where the screen passes the requests on to. */
  api: URL;
  /** Where people open the screen. Only its pages may use the API from a browser. */
  screen: URL;
  northdesk: URL;
  /** provider:model. Without it everything but the work of a model goes on. */
  model?: string;
  auth?: string;
  database?: string;
  /** 64 hexadecimal digits. Without it the key is in a file that the program makes. */
  originalsKey?: string;
}

/** Docker without a model starts every agent with `fake:demo`, for which this one has no prepared answers. */
const NO_MODEL = ["none", "fake:demo"];

type Env = Record<string, string | undefined>;

export function readSettings(env: Env = process.env): Settings {
  const model = env.MODEL?.trim() || DEFAULT_MODEL;
  return {
    api: new URL(env.INVOICES_API_URL?.trim() || "http://127.0.0.1:3070"),
    screen: new URL(env.INVOICES_URL?.trim() || "http://127.0.0.1:3060"),
    northdesk: new URL(env.NORTHDESK_URL?.trim() || "http://127.0.0.1:3006"),
    model: NO_MODEL.includes(model) ? undefined : model,
    auth: env.AUTH_URL?.trim() || undefined,
    database: env.DATABASE_URL?.trim() || undefined,
    originalsKey: env.INVOICES_KEY?.trim() || undefined,
  };
}
