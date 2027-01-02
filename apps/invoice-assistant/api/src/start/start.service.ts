import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { Database } from "database";
import { say } from "language";
import type { StartSums } from "../../../shared/types.ts";
import { polishDay } from "../core/polishDay.ts";
import { type Clock, CLOCK, DATABASE } from "../core/tokens.ts";
import { FindingsService } from "../findings/findings.service.ts";
import { InvoicesService } from "../invoices/invoices.service.ts";
import { OfficeService } from "../office/office.service.ts";
import type { StartQuery } from "./schema.ts";
import { startOf } from "./start.ts";

@Injectable()
export class StartService {
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CLOCK) private readonly clock: Clock, private readonly offices: OfficeService, private readonly invoices: InvoicesService, private readonly findings: FindingsService) {}

  async show(owner: string, { company, month }: StartQuery): Promise<StartSums> {
    await this.offices.ensure(owner);
    return this.db.together(async (on) => {
      if (company && !(await on.one("SELECT 1 FROM companies WHERE owner = $1 AND id = $2", [owner, company]))) throw new NotFoundException(say("Nie ma takiej firmy w Twoim biurze.", "There is no such company in your office."));
      const invoices = await this.invoices.listed(on, owner, { company });
      const findings = await this.findings.all(on, owner);
      const imported = await on.all<{ id: string }>("SELECT invoices.id FROM invoices JOIN imports ON imports.id = import_id WHERE invoices.owner = $1 ORDER BY imports.position DESC, direction DESC", [owner]);
      return startOf({ invoices, findings, imported: imported.map(({ id }) => id), today: polishDay(this.clock()), month });
    }, { readOnly: true });
  }
}
