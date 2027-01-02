import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { Database, Queries } from "database";
import { say } from "language";
import type { Decision, Finding, FollowedInvoice, FollowedInvoices, Party } from "../../../shared/types.ts";
import { DATABASE } from "../core/tokens.ts";
import { openOf, saidFinding } from "../findings/findingRow.ts";
import { FindingsService } from "../findings/findings.service.ts";
import { InvoicesService } from "../invoices/invoices.service.ts";
import { isAmountUnread, isUnread } from "../invoices/unread.ts";
import type { TrailQuery } from "./schema.ts";

/** Follows the Invoices of one matter. It only reads. */
@Injectable()
export class TrailsService {
  constructor(@Inject(DATABASE) private readonly db: Database, private readonly invoices: InvoicesService, private readonly findings: FindingsService) {}

  one(owner: string, asked: TrailQuery): Promise<FollowedInvoices> {
    return this.db.together(async (on) => {
      const came = await on.one<{ order: string; ids: string[] }>(
        `SELECT key AS "order", invoice_ids AS ids FROM imports WHERE owner = $1 AND source = 'northdesk' AND ${"order" in asked ? "key = $2" : "$2::uuid = ANY (invoice_ids)"}`,
        [owner, "order" in asked ? asked.order : asked.invoice],
      );
      const invoices = await this.followed(on, owner, came?.ids ?? ("invoice" in asked ? [asked.invoice] : []));
      if (!invoices.length) throw new NotFoundException(say("W Twoim biurze nie ma takiej faktury.", "There is no such invoice in your office."));
      return { order: came?.order ?? null, invoices };
    }, { readOnly: true });
  }

  private async followed(on: Queries, owner: string, ids: string[]): Promise<FollowedInvoice[]> {
    const rows = await on.all<{ id: string; company: string; seller: Party; buyer: Party; lines: FollowedInvoice["lines"]; decisions: Decision[] }>(
      `SELECT id, (SELECT name FROM companies WHERE companies.owner = invoices.owner AND companies.id = company_id) AS company, seller, buyer,
         (SELECT COALESCE(json_agg(json_build_object('name', name, 'quantity', quantity::float8, 'unit', unit, 'unitPrice', unit_price::float8, 'net', net) ORDER BY position), '[]') FROM invoice_lines WHERE invoice_id = invoices.id) AS lines,
         (SELECT COALESCE(json_agg(json_build_object('before', state_before, 'after', state_after, 'by', person->>'name', 'at', decided_at) ORDER BY position), '[]') FROM decisions WHERE invoice_id = invoices.id) AS decisions
       FROM invoices WHERE owner = $1 AND id = ANY ($2::uuid[]) ORDER BY direction DESC, id`,
      [owner, ids],
    );
    if (!rows.length) return [];
    const office = await this.invoices.listed(on, owner, {});
    const { all, ifPaid } = await this.findings.allAndIfPaid(on, owner, rows.map(({ id }) => id));
    const said = (findings: Finding[]) => openOf(office, findings).map((one) => saidFinding(one, office));
    return rows.flatMap(({ id, company, seller, buyer, lines, decisions }) => {
      const one = office.find((invoice) => invoice.id === id);
      if (!one) return [];
      const amount = (name: "net" | "vat" | "gross") => (isAmountUnread(one, name) ? null : one[name]);
      return {
        id, company, direction: one.direction, state: one.state, source: one.source, currency: one.currency, dueOn: one.dueOn, paidOn: one.paidOn,
        number: isUnread(one, "number") ? "" : one.number, seller: isUnread(one, "seller") ? "" : seller.name, buyer: isUnread(one, "buyer") ? "" : buyer.name,
        issuedOn: isUnread(one, "issuedOn") ? null : one.issuedOn, net: amount("net"), vat: amount("vat"), gross: amount("gross"),
        lines: isUnread(one, "lines") ? [] : lines, decisions: decisions.map((one) => ({ ...one, at: new Date(one.at).toISOString() })),
        findings: said(all.filter(({ invoices }) => invoices.includes(id))), ifPaid: said(ifPaid.get(id) ?? []),
        view: { company: one.companyId, ...(!isUnread(one, "issuedOn") && { month: one.issuedOn.slice(0, 7) }), invoice: id },
      };
    });
  }
}
