import { randomUUID } from "node:crypto";
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { type Database, json } from "database";
import { say } from "language";
import { bareTaxId, isPolishTaxId } from "../../../shared/taxId.ts";
import { type Company, type Direction, type Joined, MAX_COMPANIES, type Source as SourceName } from "../../../shared/types.ts";
import { Originals } from "../core/originals.ts";
import { DATABASE } from "../core/tokens.ts";
import { shareWith } from "../invoices/save.ts";
import { plain, sidesOf } from "../invoices/sides.ts";
import { bringIn, newSide } from "./bringIn.ts";
import { ImportsService } from "./imports.service.ts";
import type { Joining } from "./schema.ts";
import { type ReadInvoice, Refused } from "./source.ts";

const DIRECTIONS = { seller: "sales", buyer: "cost" } as const satisfies Record<Joining["side"], Direction>;

/** Makes a Company from a side of an Invoice. Only a click of a person gets here: the agent has no way to it. */
@Injectable()
export class CompaniesService {
  constructor(@Inject(DATABASE) private readonly db: Database, private readonly imports: ImportsService, private readonly originals: Originals) {}

  async join(owner: string, id: string, { side, name, taxId: typed }: Joining): Promise<Joined> {
    const taxId = bareTaxId(typed);
    if (!isPolishTaxId(taxId)) throw new BadRequestException(say("Ten NIP jest nieprawidłowy. Sprawdź go na dokumencie i popraw.", "This tax number is wrong. Check it on the document and correct it."));
    const safe = await this.originals.safe();
    const { company, isNew, came } = await this.db.together(async (on) => {
      const asked = await on.one<{ id: string; state: string; read: Buffer | null }>("SELECT id, state, read FROM imports WHERE owner = $1 AND id::text = $2", [owner, id]);
      if (!asked) throw new NotFoundException(say("Nie ma takiego importu.", "There is no such import."));
      const companies = await on.all<Company>(`SELECT id, name, tax_id AS "taxId", address FROM companies WHERE owner = $1`, [owner]);
      const known = companies.find((one) => one.taxId === taxId);
      if (asked.state !== "no_company" || !asked.read) {
        if (asked.state === "done" && known) return { company: known, isNew: false, came: [id] };
        throw new ConflictException(say("Ten import nie czeka już na firmę.", "This import no longer waits for a company."));
      }
      const read = safe.openRead(asked.id, asked.read);
      const { canBeAdded, address } = newSide(read, side);
      if (!canBeAdded) throw new ConflictException(say("Ta strona nie ma na fakturze polskiego NIP-u, więc nie może być firmą w biurze.", "This side has no Polish tax number on the invoice, so it cannot be a company of the office."));
      const stated = read[side].taxId;
      if (!read.byModel && isPolishTaxId(stated) && stated !== taxId) {
        throw new ConflictException(say(`Na e-fakturze jest inny, poprawny NIP tej firmy: ${stated}. Firma musi mieć ten sam.`, `The e-invoice has another, right tax number of this company: ${stated}. The company must have the same one.`));
      }
      if (!known && companies.some((one) => plain(one.name) === plain(name))) {
        throw new ConflictException(say("W biurze jest już firma o tej nazwie, z innym NIP. Dopisz do nazwy coś, co je odróżni.", "The office already has a company with this name and another tax number. Add something to the name to tell them apart."));
      }
      if (!known && companies.length >= MAX_COMPANIES) {
        throw new ConflictException(say(`Biuro może mieć najwyżej ${MAX_COMPANIES} firm. Przywrócenie danych usuwa dodane.`, `An office can have at most ${MAX_COMPANIES} companies. Restoring the data removes the added ones.`));
      }
      const company = known ?? { id: randomUUID(), name, taxId, address };
      if (!known) {
        await on.run("INSERT INTO companies (id, owner, position, name, tax_id, address) SELECT $2, $1, max(position) + 1, $3, $4, $5 FROM companies WHERE owner = $1", [owner, company.id, company.name, company.taxId, company.address]);
        await shareWith(on, owner, company);
      }

      const waiting = (await on.all<{ id: string; source: SourceName; read: Buffer }>("SELECT id, source, read FROM imports WHERE owner = $1 AND state = 'no_company' ORDER BY position", [owner])).map((one) => ({ ...one, read: safe.openRead(one.id, one.read) }));
      const came = [];
      for (const one of waiting) {
        const mine = one.id === id;
        const isKnown = !mine && sidesOf([company], one.read).length > 0;
        const chosenSide = mine ? side : isKnown ? undefined : sameWrong(read[side], one.read);
        if (!isKnown && !chosenSide) continue;
        came.push(one.id);
        const chosen = chosenSide && { direction: DIRECTIONS[chosenSide], companyId: company.id, byName: false };
        try {
          await bringIn(on, safe, { id: one.id, source: one.source, owner }, mine ? corrected(one.read, side, known?.name ?? name, taxId) : one.read, chosen);
        } catch (error) {
          if (!(error instanceof Refused)) throw error;
          await on.run("UPDATE imports SET state = 'failed', error = $2, read = NULL WHERE id = $1", [one.id, json(error.both)]);
        }
      }
      return { company, isNew: !known, came };
    }, { lock: owner });
    return { company, isNew, imports: (await this.imports.list(owner, came)).imports };
  }
}

/** The side of another document with the same mistake in the number of the same Company. The number alone may be a coincidence, such as a row of zeros. */
const sameWrong = ({ name, taxId }: ReadInvoice["seller"], other: ReadInvoice): Joining["side"] | undefined =>
  taxId && !isPolishTaxId(taxId) ? (["seller", "buyer"] as const).find((side) => other[side].taxId === taxId && plain(other[side].name) === plain(name)) : undefined;

/** Only what a model read may be corrected, as everywhere. A wrong number in an e-invoice stays, and gives a Finding. */
function corrected(read: ReadInvoice, side: Joining["side"], name: string, taxId: string): ReadInvoice {
  if (!read.byModel) return read;
  return { ...read, [side]: { ...read[side], name, taxId }, unsure: read.unsure?.filter((one) => one !== side && one !== `${side}TaxId`) };
}
