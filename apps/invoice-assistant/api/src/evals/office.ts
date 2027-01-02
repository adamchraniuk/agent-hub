import { openAuditLog } from "audit-log";
import type { Identity } from "auth-client";
import { testDatabase } from "database/testing";
import { openInvoicesDatabase } from "../core/database.ts";
import { Originals } from "../core/originals.ts";
import { readSettings } from "../core/settings.ts";
import { invoiceOf } from "../imports/bringIn.ts";
import { ksef } from "../imports/ksef.ts";
import { saveInvoices } from "../invoices/save.ts";
import { sidesOf } from "../invoices/sides.ts";
import { OfficeService } from "../office/office.service.ts";

export const TODAY = "2026-11-20";
export const OWNER = "eval";
export const clock = () => new Date(`${TODAY}T12:00:00Z`);

/** Always the same ones, because Passages that fit equally well come in the order of the ids. */
const uuid = (at: number) => `00000000-0000-4000-8000-${String(at).padStart(12, "0")}`;

/** An Office with its demo data and all of the simulated KSeF, on the fixed day, in a database of its own. */
export async function openOffice() {
  const url = await testDatabase();
  const db = openInvoicesDatabase(url);
  const audit = openAuditLog("invoices", url);
  const offices = new OfficeService(db, clock, audit);
  const { companies } = await offices.show(OWNER);
  let saved = 0;
  for (const original of await ksef.collect({ openedOn: TODAY, files: [], headers: new Headers(), person: { id: OWNER } as Identity })) {
    const read = await ksef.read(original, new AbortController().signal);
    await saveInvoices(db, sidesOf(companies, read).map(({ direction, companyId }) => invoiceOf(read, { direction, companyId, id: uuid(++saved), owner: OWNER, source: "ksef", importId: null })));
  }
  return { db, audit, offices, companies, originals: new Originals(db, { ...readSettings({}), originalsKey: "0".repeat(64) }) };
}
