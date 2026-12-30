import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { Database } from "database";
import { say } from "language";
import type { Direction, Invoice, InvoiceList, InvoiceSummary, Line, Sums } from "../../../shared/types.ts";
import { DATABASE } from "../core/tokens.ts";
import { OfficeService } from "../office/office.service.ts";
import type { ListQuery } from "./schema.ts";

const SUMMARY = `
  id, company_id AS "companyId", direction, number, state, source, net, vat, gross,
  issued_on::text AS "issuedOn", due_on::text AS "dueOn",
  CASE direction WHEN 'sales' THEN buyer->>'name' ELSE seller->>'name' END AS partner`;

function sumsOf(invoices: InvoiceSummary[], direction: Direction): Sums {
  const sums = { net: 0, vat: 0, gross: 0 };
  for (const one of invoices) {
    if (one.direction !== direction || one.state === "rejected") continue;
    sums.net += one.net;
    sums.vat += one.vat;
    sums.gross += one.gross;
  }
  return sums;
}

@Injectable()
export class InvoicesService {
  constructor(@Inject(DATABASE) private readonly db: Database, private readonly offices: OfficeService) {}

  async list(owner: string, { company, month, state, source }: ListQuery): Promise<InvoiceList> {
    await this.offices.ensure(owner);
    const invoices = await this.db.all<InvoiceSummary>(
      `SELECT ${SUMMARY} FROM invoices
       WHERE owner = $1
         AND ($2::uuid IS NULL OR company_id = $2)
         AND ($3::date IS NULL OR issued_on >= $3 AND issued_on < $3::date + INTERVAL '1 month')
         AND ($4::text IS NULL OR state = $4)
         AND ($5::text IS NULL OR source = $5)
       ORDER BY issued_on DESC, id`,
      [owner, company, month && `${month}-01`, state, source],
    );
    return { invoices, sums: { sales: sumsOf(invoices, "sales"), cost: sumsOf(invoices, "cost") } };
  }

  async one(owner: string, id: string): Promise<Invoice> {
    await this.offices.ensure(owner);
    const invoice = await this.db.one<Omit<Invoice, "lines">>(
      `SELECT ${SUMMARY}, sold_on::text AS "soldOn", seller, buyer, (SELECT name FROM imports WHERE imports.id = import_id) AS original FROM invoices WHERE owner = $1 AND id::text = $2`,
      [owner, id],
    );
    if (!invoice) throw new NotFoundException(say("Nie ma takiej faktury.", "There is no such invoice."));
    const lines = await this.db.all<Line>(
      `SELECT name, quantity::float8 AS quantity, unit, unit_price::float8 AS "unitPrice", vat_rate AS "vatRate", net, vat, gross
       FROM invoice_lines WHERE invoice_id = $1 ORDER BY position`,
      [invoice.id],
    );
    return { ...invoice, lines };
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
