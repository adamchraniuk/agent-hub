import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { Database } from "database";
import { say } from "language";
import type { Company, Made, MonthReport } from "../../../shared/types.ts";
import { mayMatch, monthOf } from "../agent/unread.ts";
import { DATABASE } from "../core/tokens.ts";
import { FindingsService } from "../findings/findings.service.ts";
import { InvoicesService } from "../invoices/invoices.service.ts";
import { isCounted } from "../invoices/sums.ts";
import { OfficeService } from "../office/office.service.ts";
import { hasMonth, openOf } from "../findings/findingRow.ts";
import { type Facts, reportName, reportOf } from "./report.ts";
import { reportQuery } from "./schema.ts";

const noCompany = () => new NotFoundException(say("Nie ma takiej firmy w Twoim biurze.", "There is no such company in your office."));

@Injectable()
export class ReportsService {
  constructor(@Inject(DATABASE) private readonly db: Database, private readonly offices: OfficeService, private readonly invoices: InvoicesService, private readonly findings: FindingsService) {}

  async one(owner: string, companyId: string, month: string): Promise<Made<MonthReport>> {
    const report = await this.find(owner, companyId, month);
    if (!report) throw new NotFoundException(say("Ta firma nie ma faktur z tego miesiąca, więc nie ma też raportu.", "This company has no invoices of this month, so there is no report either."));
    return report;
  }

  byKey(owner: string, key: string): Promise<Made<MonthReport>> {
    const [company, month] = key.split("/");
    const asked = reportQuery.safeParse({ company, month });
    if (!asked.success) throw noCompany();
    return this.one(owner, asked.data.company, asked.data.month);
  }

  /** Null when the month has nothing to report. */
  async find(owner: string, companyId: string, month: string): Promise<Made<MonthReport> | null> {
    await this.offices.ensure(owner);
    return this.db.together(async (on) => {
      const company = await on.one<Pick<Company, "id" | "name">>("SELECT id, name FROM companies WHERE owner = $1 AND id = $2", [owner, companyId]);
      if (!company) throw noCompany();
      const all = await this.invoices.listed(on, owner, { company: companyId });
      const known = all.filter((one) => monthOf(one) === month);
      const invoices = all.filter((one) => mayMatch(one, "issuedOn", monthOf(one) === month) && (monthOf(one) || one.state !== "rejected"));
      const findings = openOf(all, await this.findings.all(on, owner)).filter((one) => one.month === month && hasMonth(all, one));
      if (!known.length && !findings.length) return null;
      const rates = await on.all<Facts["rates"][number]>(
        `SELECT direction, vat_rate AS rate, sum(line.net)::bigint AS net, sum(line.vat)::bigint AS vat, sum(line.gross)::bigint AS gross
         FROM invoice_lines AS line JOIN invoices ON invoices.id = invoice_id WHERE invoice_id = ANY ($1::uuid[]) GROUP BY direction, vat_rate`,
        [invoices.filter(isCounted).map(({ id }) => id)],
      );
      const content = reportOf({ company, month, invoices, all, rates, findings });
      return { kind: "monthReport", key: `${companyId}/${month}`, name: reportName(content), content };
    }, { readOnly: true });
  }
}
