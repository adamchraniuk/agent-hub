import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { Database, Queries } from "database";
import { say } from "language";
import { casesOf } from "../../../shared/cases.ts";
import type { Finding, FindingList } from "../../../shared/types.ts";
import { polishDay } from "../core/polishDay.ts";
import { type Clock, CLOCK, DATABASE } from "../core/tokens.ts";
import { SUMMARY } from "../invoices/summary.ts";
import { OfficeService } from "../office/office.service.ts";
import { type Checked, findAll } from "./find.ts";
import type { FindingsQuery } from "./schema.ts";

interface Read {
  invoices: Checked[];
  decisions: Map<string, NonNullable<Finding["closed"]>>;
}

/** Counts the Findings from the Invoices each time somebody asks, so they are never older than the Invoices or the day. Only the decisions about them are kept. */
@Injectable()
export class FindingsService {
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CLOCK) private readonly clock: Clock, private readonly offices: OfficeService) {}

  async list(owner: string, { company, month }: FindingsQuery): Promise<FindingList> {
    await this.offices.ensure(owner);
    const now = await this.db.together((on) => this.read(on, owner), { readOnly: true });
    const all = this.found(now);
    return { matters: casesOf(now.invoices, all).length, findings: all.filter((one) => (!company || one.companyId === company) && (!month || one.month === month)) };
  }

  close(owner: string, id: string, reason: string): Promise<Finding> {
    return this.change(owner, id, (on) =>
      on.run(
        "INSERT INTO closed_findings (owner, finding, reason, closed_at) VALUES ($1, $2, $3, $4) ON CONFLICT (owner, finding) DO UPDATE SET reason = excluded.reason, closed_at = excluded.closed_at",
        [owner, id, reason, this.clock().toISOString()],
      ));
  }

  reopen(owner: string, id: string): Promise<Finding> {
    return this.change(owner, id, (on) => on.run("DELETE FROM closed_findings WHERE owner = $1 AND finding = $2", [owner, id]));
  }

  /** Under the lock of the Office, so the values of the Finding are still those that the person saw. */
  private change(owner: string, id: string, work: (on: Queries) => Promise<unknown>): Promise<Finding> {
    return this.db.together(async (on) => {
      const find = async () => (await this.all(on, owner)).find((one) => one.id === id);
      if (!(await find())) throw new NotFoundException(say("Tej uwagi już nie ma. Dane mogły się zmienić.", "This finding is not there any more. The data may have changed."));
      await work(on);
      return (await find())!;
    }, { lock: owner });
  }

  /** All of an Office, open and closed, as the caller's transaction sees it. */
  async all(on: Queries, owner: string): Promise<Finding[]> {
    return this.found(await this.read(on, owner));
  }

  /** The same, and for each of these Invoices the open Findings that would go if it were paid today. Saves nothing. */
  async allAndIfPaid(on: Queries, owner: string, ids: string[]): Promise<{ all: Finding[]; ifPaid: Map<string, Finding[]> }> {
    const now = await this.read(on, owner);
    const all = this.found(now);
    const ifPaid = new Map(ids.map((id) => {
      const left = new Set(this.found({ ...now, invoices: now.invoices.map((one) => (one.id === id ? { ...one, paidOn: polishDay(this.clock()) } : one)) }).map((one) => one.id));
      return [id, all.filter((one) => !one.closed && !left.has(one.id))];
    }));
    return { all, ifPaid };
  }

  private found({ invoices, decisions }: Read): Finding[] {
    return findAll(invoices, polishDay(this.clock())).map((one) => ({ ...one, closed: decisions.get(one.id) ?? null }));
  }

  private async read(on: Queries, owner: string): Promise<Read> {
    const invoices = await on.all<Checked>(
      `SELECT ${SUMMARY}, seller, buyer, (
         SELECT COALESCE(json_agg(json_build_object('name', name, 'quantity', quantity::float8, 'unitPrice', unit_price::float8, 'discount', CASE WHEN knows_discounts THEN COALESCE(discount, 0) ELSE discount END::float8, 'rate', vat_rate, 'net', net, 'vat', vat) ORDER BY position), '[]') FROM invoice_lines WHERE invoice_id = invoices.id
       ) AS lines
       FROM invoices WHERE owner = $1`,
      [owner],
    );
    const closed = await on.all<{ finding: string; reason: string; at: string }>("SELECT finding, reason, closed_at AS at FROM closed_findings WHERE owner = $1", [owner]);
    return { invoices, decisions: new Map(closed.map(({ finding, reason, at }) => [finding, { reason, at }])) };
  }
}
