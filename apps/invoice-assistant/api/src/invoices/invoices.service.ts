import { randomUUID } from "node:crypto";
import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { AuditLog } from "audit-log";
import type { Identity } from "auth-client";
import { type Database, json, type Queries } from "database";
import { say } from "language";
import { type Company, type Correction, type Decided, type Decision, type Direction, type Finding, type Invoice, type InvoiceList, type InvoiceState, type InvoiceSummary, type Line, type OutOfScope, type Removed, STOPS_APPROVAL, type Undone } from "../../../shared/types.ts";
import { Originals } from "../core/originals.ts";
import { polishDay } from "../core/polishDay.ts";
import { AUDIT, type Clock, CLOCK, DATABASE } from "../core/tokens.ts";
import { saveLinePassages } from "../contents/passages.ts";
import { pictureOf } from "../documents/pages.ts";
import { FindingsService } from "../findings/findings.service.ts";
import { OfficeService } from "../office/office.service.ts";
import { categoryOf } from "./category.ts";
import type { Row } from "./csv.ts";
import { copyToOtherSide, invoiceKey, KEY_NOW, saveLines } from "./save.ts";
import type { CsvQuery, ListQuery } from "./schema.ts";
import { type Side, sidesOf } from "./sides.ts";
import { SUMMARY } from "./summary.ts";
import { sumsOf, waitingOf } from "./sums.ts";
import { isUnread, monthOf } from "./unread.ts";

type Kept<Kind extends InvoiceSummary> = Omit<Kind, "attention" | "category" | "findings" | "ifPaid" | "decisions" | "lines">;

const FILTERED = `
  WHERE owner = $1
    AND ($2::uuid IS NULL OR company_id = $2)
    AND ($3::date IS NULL OR issued_on >= $3 AND issued_on < $3::date + INTERVAL '1 month')
    AND ($4::text IS NULL OR state = $4)
    AND ($5::text IS NULL OR source = $5)
  ORDER BY issued_on DESC, id`;
const filters = (owner: string, { company, month, state, source }: ListQuery) => [owner, company, month && `${month}-01`, state, source];

const unknown = () => new NotFoundException(say("Nie ma takiej faktury.", "There is no such invoice."));

const attentionOf = (id: string, findings: Finding[]) => findings.filter(({ invoices, closed }) => !closed && invoices.includes(id)).map(({ kind }) => kind);

@Injectable()
export class InvoicesService {
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CLOCK) private readonly clock: Clock, private readonly offices: OfficeService, private readonly findings: FindingsService, private readonly originals: Originals, @Inject(AUDIT) private readonly audit: AuditLog) {}

  async list(owner: string, query: ListQuery): Promise<InvoiceList> {
    await this.offices.ensure(owner);
    const { month, ...rest } = query;
    // Of all months, because an Invoice without a read date may be of this one.
    const all = await this.db.together((on) => this.listed(on, owner, rest), { readOnly: true });
    const invoices = month ? all.filter((one) => monthOf(one) === month) : all;
    return { invoices, ...waitingOf(all, month), sums: { sales: sumsOf(invoices, "sales"), cost: sumsOf(invoices, "cost") } };
  }

  /** With all that a file needs, and without the lines. */
  async approved(owner: string, query: CsvQuery): Promise<Row[]> {
    await this.offices.ensure(owner);
    return this.db.all<Row>(
      `SELECT ${SUMMARY}, sold_on::text AS "soldOn", seller, buyer, (SELECT name FROM companies WHERE companies.id = company_id) AS company FROM invoices ${FILTERED}`,
      filters(owner, { ...query, state: "approved" }),
    );
  }

  /** As the caller's transaction sees it. */
  async listed(on: Queries, owner: string, query: ListQuery): Promise<InvoiceSummary[]> {
    const invoices = await on.all<Kept<InvoiceSummary> & { lines: Pick<Line, "name" | "net">[] }>(
      `SELECT ${SUMMARY}, (SELECT COALESCE(json_agg(json_build_object('name', name, 'net', net) ORDER BY position), '[]') FROM invoice_lines WHERE invoice_id = invoices.id) AS lines FROM invoices ${FILTERED}`,
      filters(owner, query),
    );
    const findings = await this.findings.all(on, owner);
    return invoices.map(({ lines, ...one }) => ({ ...one, category: categoryOf(one.direction, lines), attention: attentionOf(one.id, findings) }));
  }

  async one(owner: string, id: string): Promise<Invoice> {
    await this.offices.ensure(owner);
    return this.db.together(async (on) => {
      const invoice = await on.one<Kept<Invoice>>(
        `SELECT ${SUMMARY}, sold_on::text AS "soldOn", seller, buyer, (SELECT name FROM imports WHERE imports.id = import_id) AS original, COALESCE((SELECT pages FROM imports WHERE imports.id = import_id), 0) AS pages,
           ARRAY(SELECT text FROM passages WHERE invoice_id = invoices.id AND kind = 'text' ORDER BY position) AS texts FROM invoices WHERE owner = $1 AND id::text = $2`,
        [owner, id],
      );
      if (!invoice) throw unknown();
      const lines = (await on.all<Omit<Line, "discount"> & { discount: number | null }>(
        `SELECT name, quantity::float8 AS quantity, unit, unit_price::float8 AS "unitPrice", discount::float8 AS discount, vat_rate AS "vatRate", net, vat, gross
         FROM invoice_lines WHERE invoice_id = $1 ORDER BY position`,
        [invoice.id],
      )).map(({ discount, ...line }): Line => ({ ...line, ...(discount && { discount }) }));
      const decisions = await on.all<Decision>(`SELECT state_before AS before, state_after AS after, person->>'name' AS by, decided_at AS at FROM decisions WHERE invoice_id = $1 ORDER BY position`, [invoice.id]);
      const { all: findings, ifPaid } = await this.findings.allAndIfPaid(on, owner, [invoice.id]);
      return { ...invoice, lines, decisions, ifPaid: (ifPaid.get(invoice.id) ?? []).map((one) => one.id), category: categoryOf(invoice.direction, lines), attention: attentionOf(invoice.id, findings), findings: findings.filter(({ invoices }) => invoices.includes(invoice.id)) };
    }, { readOnly: true });
  }

  /** Under the lock of the Office, so no import adds a copy of an Invoice in the middle. */
  decide(who: Identity, asked: string[], state: Exclude<InvoiceState, "to_check">): Promise<Decided> {
    const ids = [...new Set(asked)];
    const owner = who.id;
    return this.db.together(async (on) => {
      const found = await on.all<Pick<Invoice, "id" | "number" | "state" | "unsure">>("SELECT id, number, state, unsure FROM invoices WHERE owner = $1 AND id = ANY ($2::uuid[]) ORDER BY array_position($2::uuid[], id)", [owner, ids]);
      if (found.length < ids.length) throw unknown();
      const findings = await this.findings.all(on, owner);
      const stopped = (id: string) => state === "approved" && attentionOf(id, findings).some((kind) => STOPS_APPROVAL.includes(kind));
      const skipped = found.flatMap(({ id, number, state: now, unsure }): Decided["skipped"] => (now !== "to_check" ? [{ id, number, why: "decided" }] : state === "approved" && unsure.length ? [{ id, number, why: "unsure" }] : stopped(id) ? [{ id, number, why: "findings" }] : []));
      const changed = found.map(({ id }) => id).filter((id) => !skipped.some((one) => one.id === id));
      await this.move(on, who, changed, state);
      return { changed, skipped };
    }, { lock: owner });
  }

  /** Under the lock of the Office, so no import adds an Invoice with the same key in the middle. */
  undo(who: Identity, asked: string[]): Promise<Undone> {
    const ids = [...new Set(asked)];
    const owner = who.id;
    return this.db.together(async (on) => {
      type Keyed = Pick<Invoice, "id" | "number" | "state" | "unsure"> & { place: string; key: string; keyNow: string };
      const all = await on.all<Keyed>(`SELECT id, number, state, unsure, company_id || ' ' || source AS place, source_key AS key, ${KEY_NOW} AS "keyNow" FROM invoices WHERE owner = $1`, [owner]);
      const byId = new Map(all.map((one) => [one.id, one]));
      if (ids.some((id) => !byId.has(id))) throw unknown();
      const live = all.filter(({ state }) => state !== "rejected");
      const [changed, skipped]: [string[], Undone["skipped"]] = [[], []];
      for (const id of ids) {
        const one = byId.get(id)!;
        const { number, state, unsure, place, key, keyNow } = one;
        const isKnown = !isUnread({ unsure }, "number") && !(isUnread({ unsure }, "seller") && isUnread({ unsure }, "sellerTaxId"));
        const other = state === "rejected" && live.find((now) => now.place === place && (now.key === key || (isKnown && [now.key, now.keyNow].includes(keyNow))));
        if (state === "to_check") skipped.push({ id, number, why: "undecided" });
        else if (other) skipped.push({ id, number, why: "taken", other: other.id });
        else {
          changed.push(id);
          live.push(one);
        }
      }
      await this.move(on, who, changed, "to_check");
      return { changed, skipped };
    }, { lock: owner });
  }

  /** The only place where the state of an Invoice changes, so that none changes without its entry in the history. */
  private async move(on: Queries, who: Identity, ids: string[], state: InvoiceState): Promise<void> {
    await on.run(
      "INSERT INTO decisions (invoice_id, state_before, state_after, person, decided_at) SELECT id, state, $2, $3, $4 FROM invoices WHERE id = ANY ($1::uuid[])",
      [ids, state, json({ name: who.role === "guest" ? null : who.name }), this.clock().toISOString()],
    );
    await on.run("UPDATE invoices SET state = $2 WHERE id = ANY ($1::uuid[])", [ids, state]);
    await this.audit.write({ event: state === "to_check" ? "decision-undone" : state, who, things: ids }, on);
  }

  /**
   * Under the lock of the Office, so nobody approves the Invoice in the middle. A copy of the other Company from the same file
   * has the same values, so it gets them too, unless it is decided. When the values show the other side to be a Company too, it gets a copy.
   */
  async correct(who: Identity, id: string, { lines, ...said }: Correction): Promise<Invoice> {
    const owner = who.id;
    const outOfScope: OutOfScope[] = [...(said.currency === "PLN" ? [] : ["currency" as const]), ...new Set(said.outOfScope)];
    const values = { ...said, outOfScope, lines: outOfScope.length ? [] : lines.map((line) => ({ ...line, gross: line.net + line.vat })) };
    const newKey = invoiceKey(values);
    await this.db.together(async (on) => {
      const one = await on.one<{ state: InvoiceState; byModel: boolean; importId: string }>(`SELECT state, by_model AS "byModel", import_id AS "importId" FROM invoices WHERE owner = $1 AND id::text = $2`, [owner, id]);
      if (!one) throw unknown();
      if (!one.byModel) throw new ConflictException(say("Poprawia się tylko wartości odczytane przez model.", "Only values read by a model can be corrected."));
      if (one.state !== "to_check") throw new ConflictException(say("Decyzja o tej fakturze już zapadła.", "This invoice is already decided."));
      const all = await on.all<{ id: string; direction: Direction; state: InvoiceState; companyId: string; key: string }>(
        `SELECT id, direction, state, company_id AS "companyId", source_key AS key FROM invoices WHERE owner = $1 AND import_id = $2 ORDER BY id = $3 DESC`, [owner, one.importId, id],
      );
      const copies = all.filter(({ state }) => state === "to_check");
      const sides = sidesOf(await on.all<Company>(`SELECT id, name, tax_id AS "taxId" FROM companies WHERE owner = $1`, [owner]), { ...values, byModel: true });
      const placed: { id: string; side: Side; key: string }[] = [];
      for (const copy of copies) {
        const side = sides.find(({ direction, companyId }) => direction === copy.direction && !placed.some((other) => other.side.companyId === companyId)) ?? (copies.length === 1 ? sides[0] : undefined);
        if (side) placed.push({ id: copy.id, side, key: copy.key });
        else if (copy.id === id) throw new ConflictException(say("Żadna firma z tego biura nie jest stroną faktury z takimi danymi.", "No company of this office is a side of an invoice with these values."));
      }
      const ids = placed.map((copy) => copy.id);
      const hasOther = ({ companyId }: Side, key: string) =>
        on.one(`SELECT 1 FROM invoices WHERE owner = $1 AND company_id = $2 AND source = 'file' AND id <> ALL ($3::uuid[]) AND state <> 'rejected' AND (source_key = $4 OR ${KEY_NOW} = $4)`, [owner, companyId, ids, key]);
      // What the model first read, so that the same document is known again, unless another Invoice of the Company has it.
      const keyIn = async ({ companyId }: Side, key: string) =>
        (await on.one("SELECT 1 FROM invoices WHERE owner = $1 AND company_id = $2 AND source = 'file' AND id <> ALL ($3::uuid[]) AND state <> 'rejected' AND source_key = $4", [owner, companyId, ids, key])) ? newKey : key;
      // Two copies may change places, and until both have moved their keys must not meet.
      await on.run("UPDATE invoices SET source_key = id::text WHERE id = ANY ($1::uuid[])", [ids]);
      for (const { id: copy, side, key } of placed) {
        if (await hasOther(side, newKey)) throw new ConflictException(say(`Faktura ${values.number} tego sprzedawcy już jest w biurze z innego pliku. Odrzuć jedną z nich.`, `The invoice ${values.number} of this seller is already in the office from another file. Reject one of them.`));
        await on.run(
          `UPDATE invoices SET corrected = true, unsure = '{}', company_id = $3, direction = $4, number = $5, issued_on = $6, sold_on = $7, due_on = $8, seller = $9, buyer = $10,
             currency = $11, out_of_scope = $12, net = $13, vat = $14, gross = $15, source_key = $16 WHERE owner = $1 AND id = $2`,
          [owner, copy, side.companyId, side.direction, values.number, values.issuedOn, values.soldOn, values.dueOn, json(values.seller), json(values.buyer), values.currency, outOfScope, values.net, values.vat, values.gross, await keyIn(side, key)],
        );
        await on.run("DELETE FROM invoice_lines WHERE invoice_id = $1", [copy]);
        await saveLines(on, [{ id: copy, lines: values.lines }]);
        await saveLinePassages(on, { id: copy, lines: values.lines, unsure: [] });
      }
      const { side: own, key } = placed[0]!;
      const other = sides.find(({ direction, companyId }) => direction !== own.direction && companyId !== own.companyId && !all.some((copy) => copy.id !== id && (copy.direction === direction || copy.companyId === companyId)));
      if (other && !(await hasOther(other, newKey))) await copyToOtherSide(on, owner, [{ from: id, to: randomUUID() }], other.companyId, await keyIn(other, key));
      await this.audit.write({ event: "corrected", who, things: ids }, on);
    }, { lock: owner });
    return this.one(owner, id);
  }

  /**
   * Under the lock of the Office. With the Invoice go its files and whatever else came from them: the copy of the other Company,
   * and a second file of the same Invoice. What was read from them stays nowhere in this schema but in messages.
   */
  remove(who: Identity, id: string): Promise<Removed> {
    const owner = who.id;
    return this.db.together(async (on) => {
      const one = await on.one<{ id: string; isFile: boolean }>("SELECT id, source = 'file' AND import_id IS NOT NULL AS \"isFile\" FROM invoices WHERE owner = $1 AND id::text = $2", [owner, id]);
      if (!one) throw unknown();
      if (!one.isFile) throw new ConflictException(say("Usunąć można tylko fakturę z wgranego pliku.", "Only an invoice from an uploaded file can be deleted."));
      let [invoices, files]: [string[], string[]] = [[one.id], []];
      for (let before = 0; before < invoices.length; ) {
        before = invoices.length;
        files = (await on.all<{ id: string }>("SELECT id FROM imports WHERE owner = $1 AND (invoice_ids && $2::uuid[] OR id IN (SELECT import_id FROM invoices WHERE owner = $1 AND id = ANY ($2::uuid[])))", [owner, invoices])).map((file) => file.id);
        invoices = (await on.all<{ id: string }>("SELECT id FROM invoices WHERE owner = $1 AND (id = ANY ($2::uuid[]) OR import_id = ANY ($3::uuid[]))", [owner, invoices, files])).map((invoice) => invoice.id);
      }
      // A rejected Invoice has no Findings, but reasons of those closed before the rejection are still saved.
      await on.run("UPDATE invoices SET state = 'to_check', source_key = id::text WHERE id = ANY ($1::uuid[])", [invoices]);
      const findings = await this.findings.all(on, owner);
      await on.run("DELETE FROM invoices WHERE id = ANY ($1::uuid[])", [invoices]);
      await on.run("DELETE FROM imports WHERE id = ANY ($1::uuid[])", [files]);
      const left = new Set((await this.findings.all(on, owner)).map((finding) => finding.id));
      await on.run("DELETE FROM closed_findings WHERE owner = $1 AND finding = ANY ($2)", [owner, findings.map((finding) => finding.id).filter((finding) => !left.has(finding))]);
      await this.audit.write({ event: "invoice-deleted", who, things: invoices }, on);
      return { invoices };
    }, { lock: owner });
  }

  async pay(who: Identity, id: string, paid: boolean): Promise<Invoice> {
    const owner = who.id;
    const { direction, state } = await this.one(owner, id);
    const changed = await this.db.together(async (on) => {
      const rows = await on.run(
        "UPDATE invoices SET paid_on = CASE WHEN $3 THEN COALESCE(paid_on, stated_paid_on, $4::date) END WHERE owner = $1 AND id::text = $2 AND direction = 'cost' AND state <> 'rejected'",
        [owner, id, paid, polishDay(this.clock())],
      );
      if (rows) await this.audit.write({ event: paid ? "paid" : "unpaid", who, things: [id.toLowerCase()] }, on);
      return rows;
    });
    if (!changed) {
      throw new ConflictException(direction === "cost" && state === "rejected" ? say("Ta faktura jest odrzucona.", "This invoice is rejected.") : say("Zapłatę zaznacza się tylko przy kosztach.", "Only costs are marked as paid."));
    }
    return this.one(owner, id);
  }

  async original(owner: string, id: string): Promise<{ name: string; type: string; content: Buffer }> {
    const safe = await this.originals.safe();
    const file = await this.db.one<{ id: string; name: string; type: string; content: Buffer }>(
      "SELECT imports.id, imports.name, type, content FROM invoices JOIN imports ON imports.id = import_id WHERE invoices.owner = $1 AND invoices.id::text = $2",
      [owner, id],
    );
    if (!file) throw new NotFoundException(say("Ta faktura nie ma pliku.", "This invoice has no file."));
    return { name: file.name, type: file.type, content: safe.openContent(file.id, file.content) };
  }

  async picture(owner: string, id: string, page: string): Promise<Buffer> {
    const none = () => new NotFoundException(say("Nie ma takiej strony.", "There is no such page."));
    const safe = await this.originals.safe();
    const file = await this.db.one<{ id: string; type: string; content: Buffer }>(
      "SELECT imports.id, type, content FROM invoices JOIN imports ON imports.id = import_id WHERE invoices.owner = $1 AND invoices.id::text = $2 AND $3 IN (SELECT number::text FROM generate_series(1, pages) AS number)",
      [owner, id, page],
    );
    if (!file) throw none();
    const picture = await pictureOf(safe.openContent(file.id, file.content), file.type, Number(page));
    if (!picture) throw none();
    return picture;
  }
}
