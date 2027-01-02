import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Inject, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { type Database, json } from "database";
import { type Both, inSpoken } from "language";
import type { ReadInvoice } from "../imports/source.ts";
import { KEY_BYTES, Safe } from "./sealed.ts";
import type { Settings } from "./settings.ts";
import { DATABASE, SETTINGS } from "./tokens.ts";

const KEY_FILE = fileURLToPath(new URL("../../../.local/originals.key", import.meta.url));

export const LOCKED: Both = {
  pl: "Pliki faktur są zaszyfrowane innym kluczem niż ten, który ma program. Przywróć plik originals.key albo ustaw INVOICES_KEY.",
  en: "The files of the invoices are encrypted with another key than the one this program has. Bring back the file originals.key or set INVOICES_KEY.",
};

export class Locked extends ServiceUnavailableException {
  constructor() {
    super(inSpoken(LOCKED));
  }
}

/** What an import keeps of a document: the file itself, and what was read while it waits for a Company. */
export class OriginalsSafe {
  constructor(private readonly safe: Safe) {}

  sealContent = (id: string, content: Uint8Array): Buffer => this.safe.seal(`${id}/content`, content);
  openContent = (id: string, sealed: Uint8Array): Buffer => this.safe.open(`${id}/content`, sealed);
  sealRead = (id: string, read: ReadInvoice): Buffer => this.safe.seal(`${id}/read`, Buffer.from(json(read)));
  openRead = (id: string, sealed: Uint8Array): ReadInvoice => JSON.parse(this.safe.open(`${id}/read`, sealed).toString()) as ReadInvoice;
}

@Injectable()
export class Originals {
  private opening: Promise<OriginalsSafe> | undefined;

  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(SETTINGS) private readonly settings: Settings) {}

  /** Ask for it before you read a row: the first time it also seals what was saved before there was a key. */
  safe(): Promise<OriginalsSafe> {
    return (this.opening ??= this.open().catch((error: unknown) => {
      this.opening = undefined;
      throw error;
    }));
  }

  /** For a list that is useful also without the files. */
  safeOrNull(): Promise<OriginalsSafe | null> {
    return this.safe().catch((error: unknown) => {
      if (error instanceof Locked) return null;
      throw error;
    });
  }

  private async open(): Promise<OriginalsSafe> {
    const sealed = await this.db.one<{ head: Buffer }>("SELECT substring(content FOR 32) AS head FROM imports WHERE sealed LIMIT 1");
    const key = keyOf(this.settings.originalsKey, !sealed);
    if (!key) throw new Locked();
    const safe = new Safe(key);
    if (sealed && !safe.fits(sealed.head)) throw new Locked();
    await this.sealOld(safe);
    return new OriginalsSafe(safe);
  }

  private async sealOld(safe: Safe): Promise<void> {
    let some = false;
    for (let more = true; more; some ||= more) {
      more = await this.db.together(async (on) => {
        const old = await on.one<{ id: string; content: Buffer; read: Buffer | null }>("SELECT id, content, read FROM imports WHERE NOT sealed LIMIT 1 FOR UPDATE");
        if (!old) return false;
        await on.run("UPDATE imports SET content = $2, read = $3, sealed = true WHERE id = $1", [old.id, safe.seal(`${old.id}/content`, old.content), old.read && safe.seal(`${old.id}/read`, old.read)]);
        return true;
      }, { lock: "seal originals" });
    }
    // Postgres keeps the old versions of changed rows in the file of the table until it is written anew.
    if (some) await this.db.run("VACUUM FULL imports");
  }
}

function keyOf(given: string | undefined, mayMake: boolean): Buffer | null {
  if (given) {
    if (!/^[0-9a-f]{64}$/i.test(given)) throw new Error("INVOICES_KEY has to be 64 hexadecimal digits");
    return Buffer.from(given, "hex");
  }
  if (!existsSync(KEY_FILE)) {
    if (!mayMake) return null;
    mkdirSync(dirname(KEY_FILE), { recursive: true, mode: 0o700 });
    try {
      writeFileSync(KEY_FILE, randomBytes(KEY_BYTES).toString("hex"), { mode: 0o600, flag: "wx" });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
  return Buffer.from(readFileSync(KEY_FILE, "utf8").trim(), "hex");
}
