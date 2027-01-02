import { randomUUID } from "node:crypto";
import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { AuditLog } from "audit-log";
import type { Identity } from "auth-client";
import type { Database } from "database";
import { type Both, inSpoken, say } from "language";
import type { Import, Imported, ImportList, Source as SourceName } from "../../../shared/types.ts";
import { Originals } from "../core/originals.ts";
import { AUDIT, DATABASE } from "../core/tokens.ts";
import { OfficeService } from "../office/office.service.ts";
import { newSide } from "./bringIn.ts";
import { type Asking, SOURCES, type Sources } from "./source.ts";
import { ImportWorker } from "./worker.ts";

/** Together with their originals, which stay in the database. */
const MAX_IMPORTS = 200;
const MAX_BYTES = 200_000_000;

@Injectable()
export class ImportsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(SOURCES) private readonly sources: Sources,
    private readonly offices: OfficeService,
    private readonly worker: ImportWorker,
    private readonly originals: Originals,
    @Inject(AUDIT) private readonly audit: AuditLog,
  ) {}

  async list(owner: string, only?: string[]): Promise<ImportList> {
    const safe = await this.originals.safeOrNull();
    const imports = await this.db.all<Omit<Import, "error" | "sides"> & { error: Both | null; read: Buffer | null }>(
      `SELECT id, source, name, state, error, known, (
         SELECT COALESCE(json_agg(json_build_object('id', invoices.id, 'companyId', company_id, 'number', number) ORDER BY direction DESC), '[]')
         FROM invoices WHERE invoices.id = ANY (invoice_ids)
       ) AS invoices, read
       FROM imports WHERE owner = $1 AND ($2::uuid[] IS NULL OR id = ANY ($2)) ORDER BY position DESC`,
      [owner, only],
    );
    return { imports: imports.map(({ error, read: sealed, ...one }) => {
      const read = sealed && safe && safe.openRead(one.id, sealed);
      return { ...one, error: error && inSpoken(error), sides: read && { number: read.number, seller: newSide(read, "seller"), buyer: newSide(read, "buyer") } };
    }) };
  }

  async add(name: SourceName, asking: Omit<Asking, "openedOn">): Promise<Imported> {
    const owner = asking.person.id;
    const originals = await this.sources[name].collect({ ...asking, openedOn: await this.offices.openedOn(owner) });
    const safe = await this.originals.safe();
    const rows = await this.db.together(async (on) => {
      const kept = [];
      for (const { key, name: file, type, content } of originals) {
        const id = randomUUID();
        const added = await on.one<{ id: string }>(
          `INSERT INTO imports (id, owner, source, key, name, type, content, by_guest, sealed) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true) ON CONFLICT DO NOTHING RETURNING id`,
          [id, owner, name, key, file, type, safe.sealContent(id, content), isGuest(asking.person)],
        );
        if (added) kept.push({ ...added, fresh: true });
        else {
          const known = await on.one<{ id: string }>("SELECT id FROM imports WHERE owner = $1 AND source = $2 AND key = $3", [owner, name, key]);
          await on.run(`${AGAIN} AND id = $3`, [owner, isGuest(asking.person), known!.id]);
          kept.push({ ...known!, fresh: false });
        }
      }
      const { count, bytes } = (await on.one<{ count: number; bytes: number }>("SELECT count(*) AS count, COALESCE(sum(octet_length(content)), 0)::bigint AS bytes FROM imports WHERE owner = $1", [owner]))!;
      if (count > MAX_IMPORTS && kept.some(({ fresh }) => fresh)) {
        throw new ConflictException(say(`Biuro może mieć najwyżej ${MAX_IMPORTS} importów. Usuń nieudane albo przywróć dane.`, `An office can have at most ${MAX_IMPORTS} imports. Remove the failed ones or restore the data.`));
      }
      if (bytes > MAX_BYTES && kept.some(({ fresh }) => fresh)) {
        throw new ConflictException(say("Pliki biura zajmują już 200 MB. Usuń nieudane importy albo przywróć dane.", "The files of the office already take 200 MB. Remove the failed imports or restore the data."));
      }
      await this.audit.write({ event: "file-added", who: asking.person, things: kept.filter(({ fresh }) => fresh).map(({ id }) => id), detail: name }, on);
      return kept;
    }, { lock: owner });
    this.worker.wake();
    return { ...(await this.list(owner, rows.map(({ id }) => id))), fresh: rows.filter(({ fresh }) => fresh).length };
  }

  async retry(person: Identity, id: string): Promise<Import> {
    const owner = person.id;
    await this.db.run(`${AGAIN} AND id::text = $3`, [owner, isGuest(person), id]);
    this.worker.wake();
    return this.one(owner, id);
  }

  async remove(who: Identity, id: string): Promise<Import> {
    const owner = who.id;
    const one = await this.one(owner, id);
    await this.db.together(async (on) => {
      if (!(await on.run("DELETE FROM imports WHERE owner = $1 AND id = $2 AND state IN ('failed', 'held', 'no_company')", [owner, one.id]))) {
        throw new ConflictException(say("Usunąć można tylko import, który niczego nie dodał.", "Only an import that added nothing can be removed."));
      }
      await this.audit.write({ event: "file-removed", who, things: [one.id] }, on);
    });
    return one;
  }

  private async one(owner: string, id: string): Promise<Import> {
    const found = (await this.list(owner)).imports.find((one) => one.id === id);
    if (!found) throw new NotFoundException(say("Nie ma takiego importu.", "There is no such import."));
    return found;
  }
}

const isGuest = ({ role }: Identity) => role === "guest";
const AGAIN = "UPDATE imports SET state = 'waiting', tries = 0, free_at = now(), error = NULL, by_guest = $2 WHERE state IN ('failed', 'held') AND owner = $1";
