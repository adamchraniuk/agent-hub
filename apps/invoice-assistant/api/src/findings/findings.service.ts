import { Inject, Injectable } from "@nestjs/common";
import type { Database, Queries } from "database";
import type { Finding, FindingList } from "../../../shared/types.ts";
import { polishDay } from "../core/polishDay.ts";
import { type Clock, CLOCK, DATABASE } from "../core/tokens.ts";
import { SUMMARY } from "../invoices/summary.ts";
import { OfficeService } from "../office/office.service.ts";
import { type Checked, findAll } from "./find.ts";
import type { FindingsQuery } from "./schema.ts";

/** Counts the Findings from the Invoices each time somebody asks, so they are never older than the Invoices or the day. Only the decisions about them are kept. */
@Injectable()
export class FindingsService {
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CLOCK) private readonly clock: Clock, private readonly offices: OfficeService) {}

  async list(owner: string, { company, month }: FindingsQuery): Promise<FindingList> {
    await this.offices.ensure(owner);
    const all = await this.db.together((on) => this.all(on, owner), { readOnly: true });
    return { findings: all.filter((one) => (!company || one.companyId === company) && (!month || one.month === month)) };
  }

  /** All of an Office, open and closed, as the caller's transaction sees it. */
  async all(on: Queries, owner: string): Promise<Finding[]> {
    const invoices = await on.all<Checked>(
      `SELECT ${SUMMARY}, seller, buyer, (
         SELECT COALESCE(json_agg(json_build_object('rate', vat_rate, 'net', net, 'lines', lines)), '[]')
         FROM (SELECT vat_rate, sum(net) AS net, count(*) AS lines FROM invoice_lines WHERE invoice_id = invoices.id GROUP BY vat_rate) AS of_rate
       ) AS rates
       FROM invoices WHERE owner = $1`,
      [owner],
    );
    const closed = await on.all<{ finding: string; reason: string; at: string }>("SELECT finding, reason, closed_at AS at FROM closed_findings WHERE owner = $1", [owner]);
    const decisions = new Map(closed.map(({ finding, reason, at }) => [finding, { reason, at }]));
    return findAll(invoices, polishDay(this.clock())).map((one) => ({ ...one, closed: decisions.get(one.id) ?? null }));
  }
}
