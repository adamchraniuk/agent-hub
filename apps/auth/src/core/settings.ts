import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DEFAULT_AUTH_URL } from "auth-client";
import { databaseUrl } from "database";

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
  /** Counted like the sign-ins: for each visitor behind a proxy, and for all together without one. */
  guestsPerMinute: number;
  /** The header in which a proxy in front of the service gives the visitor's address. Without a proxy anyone could write it, so it is off. */
  ipHeader?: string;
}

export const SETTINGS = Symbol("SETTINGS");

type Env = Record<string, string | undefined>;

export function readSettings(env: Env = process.env, folder = resolve(import.meta.dir, "../../.local")): Settings {
  return {
    url: new URL(env.AUTH_URL?.trim() || DEFAULT_AUTH_URL),
    hubUrl: env.HUB_URL?.trim() || "http://127.0.0.1:3040/",
    database: databaseUrl(env),
    secret: env.AUTH_SECRET?.trim() || ownKey(join(folder, "cookie.key")),
    serviceKey: env.AUTH_SERVICE_KEY?.trim() || ownKey(join(folder, "service.key")),
    signInsPerMinute: 10,
    guestsPerMinute: 60,
    ipHeader: env.AUTH_IP_HEADER?.trim() || undefined,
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
