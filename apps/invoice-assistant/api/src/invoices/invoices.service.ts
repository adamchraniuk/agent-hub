import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { Database, Queries } from "database";
import { say } from "language";
import { type Decided, type Finding, type Invoice, type InvoiceList, type InvoiceState, type InvoiceSummary, type Line, STOPS_APPROVAL } from "../../../shared/types.ts";
import { polishDay } from "../core/polishDay.ts";
import { type Clock, CLOCK, DATABASE } from "../core/tokens.ts";
import { FindingsService } from "../findings/findings.service.ts";
import { OfficeService } from "../office/office.service.ts";
import { categoryOf } from "./category.ts";
import type { Row } from "./csv.ts";
import type { CsvQuery, ListQuery } from "./schema.ts";
import { SUMMARY } from "./summary.ts";
import { sumsOf } from "./sums.ts";

type Kept<Kind extends InvoiceSummary> = Omit<Kind, "attention" | "category" | "findings" | "lines">;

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
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CLOCK) private readonly clock: Clock, private readonly offices: OfficeService, private readonly findings: FindingsService) {}

  async list(owner: string, query: ListQuery): Promise<InvoiceList> {
    await this.offices.ensure(owner);
    const invoices = await this.db.together((on) => this.listed(on, owner, query), { readOnly: true });
    return { invoices, sums: { sales: sumsOf(invoices, "sales"), cost: sumsOf(invoices, "cost") } };
  }

  /** With all that a file needs, and without the lines. */
  async approved(owner: string, query: CsvQuery): Promise<Row[]> {
    await this.offices.ensure(owner);
    return this.db.all<Row>(
      `SELECT ${SUMMARY}, sold_on::text AS "soldOn", seller, buyer, (SELECT name FROM companies WHERE companies.id = company_id) AS company FROM invoices ${FILTERED}`,
      filters(owner, { ...query, state: "approved" }),
    );
  }

  private async listed(on: Queries, owner: string, query: ListQuery): Promise<InvoiceSummary[]> {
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
        `SELECT ${SUMMARY}, sold_on::text AS "soldOn", seller, buyer, (SELECT name FROM imports WHERE imports.id = import_id) AS original FROM invoices WHERE owner = $1 AND id::text = $2`,
        [owner, id],
      );
      if (!invoice) throw unknown();
      const lines = await on.all<Line>(
        `SELECT name, quantity::float8 AS quantity, unit, unit_price::float8 AS "unitPrice", vat_rate AS "vatRate", net, vat, gross
         FROM invoice_lines WHERE invoice_id = $1 ORDER BY position`,
        [invoice.id],
      );
      const findings = await this.findings.all(on, owner);
      return { ...invoice, lines, category: categoryOf(invoice.direction, lines), attention: attentionOf(invoice.id, findings), findings: findings.filter(({ invoices }) => invoices.includes(invoice.id)) };
    }, { readOnly: true });
  }

  /** Under the lock of the Office, so no import adds a copy of an Invoice in the middle. */
  decide(owner: string, asked: string[], state: Exclude<InvoiceState, "to_check">): Promise<Decided> {
    const ids = [...new Set(asked)];
    return this.db.together(async (on) => {
      const found = await on.all<Pick<Invoice, "id" | "number" | "state">>("SELECT id, number, state FROM invoices WHERE owner = $1 AND id = ANY ($2::uuid[]) ORDER BY array_position($2::uuid[], id)", [owner, ids]);
      if (found.length < ids.length) throw unknown();
      const findings = await this.findings.all(on, owner);
      const stopped = (id: string) => state === "approved" && attentionOf(id, findings).some((kind) => STOPS_APPROVAL.includes(kind));
      const skipped = found.flatMap(({ id, number, state: now }): Decided["skipped"] => (now !== "to_check" ? [{ id, number, why: "decided" }] : stopped(id) ? [{ id, number, why: "findings" }] : []));
      const changed = found.map(({ id }) => id).filter((id) => !skipped.some((one) => one.id === id));
      await on.run("UPDATE invoices SET state = $3 WHERE owner = $1 AND id = ANY ($2::uuid[])", [owner, changed, state]);
      return { changed, skipped };
    }, { lock: owner });
  }

  async pay(owner: string, id: string, paid: boolean): Promise<Invoice> {
    const { direction, state } = await this.one(owner, id);
    const changed = await this.db.run(
      "UPDATE invoices SET paid_on = CASE WHEN $3 THEN COALESCE(paid_on, $4::date) END WHERE owner = $1 AND id::text = $2 AND direction = 'cost' AND state <> 'rejected'",
      [owner, id, paid, polishDay(this.clock())],
    );
    if (!changed) {
      throw new ConflictException(direction === "cost" && state === "rejected" ? say("Ta faktura jest odrzucona.", "This invoice is rejected.") : say("Zapłatę zaznacza się tylko przy kosztach.", "Only costs are marked as paid."));
    }
    return this.one(owner, id);
  }

  async original(owner: string, id: string): Promise<{ name: string; type: string; content: Buffer }> {
    const file = await this.db.one<{ name: string; type: string; content: Buffer }>(
      "SELECT imports.name, type, content FROM invoices JOIN imports ON imports.id = import_id WHERE invoices.owner = $1 AND invoices.id::text = $2",
      [owner, id],
    );
    if (!file) throw new NotFoundException(say("Ta faktura nie ma pliku.", "This invoice has no file."));
    return file;
  }
}
