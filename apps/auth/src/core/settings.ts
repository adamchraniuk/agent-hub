import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DEFAULT_AUTH_URL } from "auth-client";

export interface Settings {
  /** Where people open the service. Its host is the only one for which the browser keeps the cookie. */
  url: URL;
  hubUrl: string;
  database: string;
  /** Signs the cookies. */
  secret: string;
  /** Whoever has it may act for any person. The hub reads it from the same file. */
  serviceKey: string;
  signInsPerMinute: number;
}

export const SETTINGS = Symbol("SETTINGS");

type Env = Record<string, string | undefined>;

export function readSettings(env: Env = process.env, folder = resolve(import.meta.dir, "../../.local")): Settings {
  return {
    url: new URL(env.AUTH_URL?.trim() || DEFAULT_AUTH_URL),
    hubUrl: env.HUB_URL?.trim() || "http://127.0.0.1:3040/",
    database: env.AUTH_DB?.trim() || join(folder, "auth.sqlite"),
    secret: ownKey(join(folder, "cookie.key")),
    serviceKey: env.AUTH_SERVICE_KEY?.trim() || ownKey(join(folder, "service.key")),
    signInsPerMinute: 10,
  };
}

/** A key made on the first start, readable only by the owner of this computer account. */
function ownKey(path: string): string {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  try {
    writeFileSync(path, randomBytes(32).toString("hex"), { mode: 0o600, flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  return readFileSync(path, "utf8").trim();
}
