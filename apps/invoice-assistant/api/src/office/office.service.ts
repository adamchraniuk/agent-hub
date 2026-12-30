import { createHash, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { type Database, json, type Queries } from "database";
import type { Company, Office } from "../../../shared/types.ts";
import { polishDay } from "../core/polishDay.ts";
import { type Clock, CLOCK, DATABASE } from "../core/tokens.ts";
import { invoiceKey, saveInvoices } from "../invoices/save.ts";
import { DEMO, demoInvoices } from "./demo.ts";

/** The same after every restore, so that a link to demo data keeps working, and different in each Office. */
function demoId(seed: string, key: string): string {
  const hex = createHash("sha256").update(JSON.stringify([seed, key])).digest("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), `8${hex.slice(13, 16)}`, `8${hex.slice(17, 20)}`, hex.slice(20, 32)].join("-");
}

@Injectable()
export class OfficeService {
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CLOCK) private readonly clock: Clock) {}

  async show(owner: string): Promise<Office> {
    await this.ensure(owner);
    const [companies, months] = await Promise.all([
      this.db.all<Company>(`SELECT id, name, tax_id AS "taxId", address FROM companies WHERE owner = $1 ORDER BY position`, [owner]),
      this.db.all<{ month: string }>("SELECT DISTINCT to_char(issued_on, 'YYYY-MM') AS month FROM invoices WHERE owner = $1 AND NOT 'issuedOn' = ANY (unsure) ORDER BY month DESC", [owner]),
    ]);
    return { companies, months: months.map(({ month }) => month) };
  }

  /** Whoever comes for the first time gets an Office, whichever address they ask first. */
  async ensure(owner: string): Promise<void> {
    if (await this.db.one("SELECT 1 FROM offices WHERE owner = $1", [owner])) return;
    await this.db.together((on) => this.open(on, owner), { lock: owner });
  }

  /** Gives the account the Office that the person had as a guest before signing in. An account that has one keeps its own. */
  async adopt(owner: string, guests: string[]): Promise<void> {
    if (await this.db.one("SELECT 1 FROM offices WHERE owner = $1", [owner])) return;
    await this.db.together(async (on) => {
      await on.run(
        `UPDATE offices SET owner = $1
         WHERE owner = (SELECT owner FROM offices WHERE owner = ANY($2) ORDER BY created_at DESC LIMIT 1) AND NOT EXISTS (SELECT 1 FROM offices WHERE owner = $1)`,
        [owner, guests],
      );
    }, { lock: [owner, ...guests] });
  }

  /** The day whose data the Office has, YYYY-MM-DD. */
  async openedOn(owner: string): Promise<string> {
    await this.ensure(owner);
    const office = await this.db.one<{ at: string }>("SELECT created_at AS at FROM offices WHERE owner = $1", [owner]);
    return polishDay(office ? new Date(office.at) : this.clock());
  }

  async restore(owner: string): Promise<Office> {
    await this.db.together(async (on) => {
      const before = await on.one<{ seed: string }>("DELETE FROM offices WHERE owner = $1 RETURNING seed", [owner]);
      await this.open(on, owner, before?.seed);
    }, { lock: owner });
    return this.show(owner);
  }

  private async open(on: Queries, owner: string, seed: string = randomUUID()): Promise<void> {
    const now = this.clock();
    if (!(await on.run("INSERT INTO offices (owner, created_at, seed) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [owner, now.toISOString(), seed]))) return;
    const today = polishDay(now);
    const companies = DEMO.map(({ key, name, taxId, address }, position) => ({ id: demoId(seed, key), owner, position, name, tax_id: taxId, address }));
    await on.run("INSERT INTO companies SELECT * FROM jsonb_populate_recordset(NULL::companies, $1)", [json(companies)]);
    await saveInvoices(on, DEMO.flatMap((company) =>
      demoInvoices(company, today).map(({ key, ...invoice }) => ({
        ...invoice, id: demoId(seed, key), owner, companyId: demoId(seed, company.key), sourceKey: invoiceKey(invoice), importId: null,
      })),
    ));
  }
}
