import { randomUUID } from "node:crypto";
import { stopTestDatabases, testDatabase } from "database/testing";
import type { Identity } from "auth-client";
import { ContentsService } from "../contents/contents.service.ts";
import { wordsToFind } from "../contents/words.ts";
import { openInvoicesDatabase } from "../core/database.ts";
import { ksef } from "../imports/ksef.ts";
import { saveInvoices } from "../invoices/save.ts";
import { sidesOf } from "../invoices/sides.ts";
import { OfficeService } from "../office/office.service.ts";
import { QUESTIONS } from "./questions.ts";

const FIRST = 5;
const TODAY = "2026-11-20";
const owner = "eval";

const db = openInvoicesDatabase(await testDatabase());
const { companies } = await new OfficeService(db, () => new Date(`${TODAY}T12:00:00Z`)).show(owner);
for (const original of await ksef.collect({ openedOn: TODAY, files: [], headers: new Headers(), person: { id: owner } as Identity })) {
  const { key, pages: _, ...invoice } = await ksef.read(original, new AbortController().signal);
  await saveInvoices(db, sidesOf(companies, invoice).map(({ direction, companyId }) => ({
    currency: "PLN", outOfScope: [], paidOn: null, byModel: false, corrected: false, unsure: [], ...invoice, direction, companyId, id: randomUUID(), owner, source: "ksef", state: "to_check", sourceKey: key, importId: null,
  })));
}
const invoices = await db.all<{ id: string; number: string; companyId: string }>(`SELECT id, number, company_id AS "companyId" FROM invoices WHERE owner = $1`, [owner]);
const contents = new ContentsService(db);

/** The place of the right Invoice, from 1, or 0 when it was not found at all. */
async function placeOf({ right, company }: (typeof QUESTIONS)[number], things: string[][]): Promise<number> {
  const where = invoices.filter(({ companyId }) => !company || companyId === companies.find(({ name }) => name === company)!.id);
  const found = await contents.search(owner, where.map(({ id }) => id), things);
  return found.findIndex(({ invoiceId }) => right.test(invoices.find(({ id }) => id === invoiceId)!.number)) + 1;
}

const results = await Promise.all(QUESTIONS.map(async (one) => ({ text: one.text, model: await placeOf(one, one.search), message: await placeOf(one, wordsToFind(one.text)) })));
const place = (at: number) => (at ? String(at) : "-");
for (const { text, model, message } of results) console.log(`${place(model).padStart(3)} ${place(message).padStart(3)}  ${text}`);
const within = (name: "model" | "message", most: number) => results.filter((one) => one[name] > 0 && one[name] <= most).length;
console.log(`\nThe right invoice in the first ${FIRST} passages, of ${QUESTIONS.length} questions and ${invoices.length} invoices:`);
console.log(`  words with their forms, as a model gives them: ${within("model", FIRST)} (first: ${within("model", 1)})`);
console.log(`  only the words of the message: ${within("message", FIRST)} (first: ${within("message", 1)})`);
await db.close();
await stopTestDatabases();
