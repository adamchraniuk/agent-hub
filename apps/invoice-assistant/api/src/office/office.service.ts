import { createHash } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { type Database, json, type Queries } from "database";
import type { Company, Office } from "../../../shared/types.ts";
import { polishDay } from "../core/polishDay.ts";
import { type Clock, CLOCK, DATABASE } from "../core/tokens.ts";
import { DEMO, demoInvoices } from "./demo.ts";

/** The same after every restore, so that a link to demo data keeps working, and different for each person. */
function demoId(owner: string, key: string): string {
  const hex = createHash("sha256").update(JSON.stringify([owner, key])).digest("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), `8${hex.slice(13, 16)}`, `8${hex.slice(17, 20)}`, hex.slice(20, 32)].join("-");
}

@Injectable()
export class OfficeService {
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CLOCK) private readonly clock: Clock) {}

  async show(owner: string): Promise<Office> {
    await this.ensure(owner);
    const [companies, months] = await Promise.all([
      this.db.all<Company>(`SELECT id, name, tax_id AS "taxId", address FROM companies WHERE owner = $1 ORDER BY position`, [owner]),
      this.db.all<{ month: string }>("SELECT DISTINCT to_char(issued_on, 'YYYY-MM') AS month FROM invoices WHERE owner = $1 ORDER BY month DESC", [owner]),
    ]);
    return { companies, months: months.map(({ month }) => month) };
  }

  /** Whoever comes for the first time gets an Office, whichever address they ask first. */
  async ensure(owner: string): Promise<void> {
    if (await this.db.one("SELECT 1 FROM offices WHERE owner = $1", [owner])) return;
    await this.db.together((on) => this.open(on, owner), { lock: owner });
  }

  async restore(owner: string): Promise<Office> {
    await this.db.together(async (on) => {
      await on.run("DELETE FROM offices WHERE owner = $1", [owner]);
      await this.open(on, owner);
    }, { lock: owner });
    return this.show(owner);
  }

  private async open(on: Queries, owner: string): Promise<void> {
    const now = this.clock();
    if (!(await on.run("INSERT INTO offices (owner, created_at) VALUES ($1, $2) ON CONFLICT DO NOTHING", [owner, now.toISOString()]))) return;
    const today = polishDay(now);
    const companies = DEMO.map(({ key, name, taxId, address }, position) => ({ id: demoId(owner, key), owner, position, name, tax_id: taxId, address }));
    const invoices = DEMO.flatMap((company) =>
      demoInvoices(company, today).map(({ key, issuedOn, soldOn, dueOn, ...rest }) => ({
        ...rest, id: demoId(owner, key), owner, company_id: demoId(owner, company.key), issued_on: issuedOn, sold_on: soldOn, due_on: dueOn,
      })),
    );
    const lines = invoices.flatMap(({ id, lines }) => lines.map(({ unitPrice, vatRate, ...line }, position) => ({ ...line, invoice_id: id, position, unit_price: unitPrice, vat_rate: vatRate })));
    for (const [table, rows] of [["companies", companies], ["invoices", invoices], ["invoice_lines", lines]] as const) {
      await on.run(`INSERT INTO ${table} SELECT * FROM jsonb_populate_recordset(NULL::${table}, $1)`, [json(rows)]);
    }
  }
}
