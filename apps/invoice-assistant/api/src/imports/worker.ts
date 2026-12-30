import { randomUUID } from "node:crypto";
import { Inject, Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from "@nestjs/common";
import { type Database, json, type Queries } from "database";
import type { Both } from "language";
import type { Company, Source as SourceName } from "../../../shared/types.ts";
import { DATABASE } from "../core/tokens.ts";
import { hadOf } from "../invoices/same.ts";
import { saveInvoices } from "../invoices/save.ts";
import { sidesOf } from "../invoices/sides.ts";
import { Held, type Original, type ReadInvoice, Refused, refuse, SOURCES, type Sources } from "./source.ts";

/** In milliseconds. */
export interface Times {
  /** How often to look for jobs that another program left. */
  look: number;
  /** For how long a job belongs to a program that gives no sign of life. */
  hold: number;
  /** Before the second try; twice as long before the third one. */
  pause: number;
}
export const TIMES = Symbol("TIMES");

const TRIES = 3;
/** Reading at the same time in one program. What a model reads takes long, so it does not stand in the way of the rest. */
const AT_ONCE = { quick: 4, model: 3 };
const FOR_MODEL = "(type = 'application/pdf' OR type LIKE 'image/%')";
const MS = "* INTERVAL '1 millisecond'";
const GAVE_UP: Both = { pl: "Nie udało się odczytać tego dokumentu, mimo trzech prób.", en: "This document could not be read, in spite of three tries." };

type Job = Original & { id: string; source: SourceName; tries: number; turn: string };

/** Does the import jobs, which wait in Postgres. Every program with the API has one, and they share the work. */
@Injectable()
export class ImportWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly stopping = new AbortController();
  private readonly stopped = new Promise<never>((_, fail) => this.stopping.signal.addEventListener("abort", () => fail(this.stopping.signal.reason)));
  private lines: Promise<void>[] = [];
  private resting = new Set<() => void>();
  private calls = 0;
  private troubled = false;

  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(SOURCES) private readonly sources: Sources, @Inject(TIMES) private readonly times: Times) {
    this.stopped.catch(() => {});
  }

  onApplicationBootstrap() {
    this.lines = [...Array.from({ length: AT_ONCE.quick }, () => this.line(false)), ...Array.from({ length: AT_ONCE.model }, () => this.line(true))];
  }

  /** The jobs at work go back to the queue, so stopping does not wait for them. */
  async onModuleDestroy() {
    this.stopping.abort();
    this.wake();
    await Promise.all(this.lines);
  }

  wake() {
    this.calls++;
    for (const go of this.resting) go();
  }

  private async line(forModel: boolean) {
    while (!this.stopping.signal.aborted) {
      const calls = this.calls;
      let job: Job | undefined;
      try {
        job = await this.take(forModel);
        if (job) await this.work(job);
        this.troubled = false;
      } catch (error) {
        if (!this.troubled) console.error("Imports:", error);
        this.troubled = true;
        job = undefined;
      }
      if (!job && calls === this.calls) await this.rest();
    }
  }

  private async rest() {
    await new Promise<void>((done) => {
      const go = () => { clearTimeout(timer); this.resting.delete(go); done(); };
      const timer = setTimeout(go, this.times.look);
      this.resting.add(go);
    });
  }

  private take(forModel: boolean) {
    return this.db.one<Job>(
      `UPDATE imports SET state = 'reading', tries = tries + 1, turn = $1, free_at = now() + $2 ${MS}
       WHERE id = (SELECT id FROM imports WHERE state IN ('waiting', 'reading') AND free_at <= now() AND ${FOR_MODEL} = $3 ORDER BY position LIMIT 1 FOR UPDATE SKIP LOCKED)
       RETURNING id, source, key, name, type, content, tries, turn`,
      [randomUUID(), this.times.hold, forModel],
    );
  }

  private async work(job: Job) {
    const holding = setInterval(() => void this.db.run(`UPDATE imports SET free_at = now() + $3 ${MS} WHERE id = $1 AND turn = $2 AND state = 'reading'`, [job.id, job.turn, this.times.hold]).catch(() => {}), this.times.hold / 3);
    try {
      if (job.tries > TRIES) throw new Refused(GAVE_UP);
      const source = this.sources[job.source];
      if (!source) throw new Error(`No Source ${job.source}`);
      await this.finish(job, await Promise.race([source.read(job, this.stopping.signal), this.stopped]));
    } catch (error) {
      if (this.stopping.signal.aborted) await this.leave(job, "state = 'waiting', tries = tries - 1, free_at = now()");
      else if (error instanceof Refused) await this.leave(job, "state = 'failed', error = $3", json(error.both));
      else if (error instanceof Held) await this.leave(job, "state = 'held', tries = tries - 1, error = $3", json(error.both));
      else {
        console.error(`Import ${job.id}, try ${job.tries}:`, error);
        if (job.tries < TRIES) await this.leave(job, `state = 'waiting', free_at = now() + $3 ${MS}`, this.times.pause * job.tries);
        else await this.leave(job, "state = 'failed', error = $3", json(GAVE_UP));
      }
    } finally {
      clearInterval(holding);
    }
  }

  private leave({ id, turn }: Job, changes: string, value?: unknown) {
    return this.db.run(`UPDATE imports SET ${changes} WHERE id = $1 AND turn = $2 AND state = 'reading'`, value === undefined ? [id, turn] : [id, turn, value]);
  }

  /**
   * Under the lock of the Office. A job of an Office that was restored in the meantime is gone, and then nothing is added.
   * The Office may move to an account while its file is read, so the owner is the one of now.
   */
  private async finish({ id, source, turn }: Job, { key, pages = 0, ...invoice }: ReadInvoice) {
    const ownerOf = async (on: Queries, more = "") => (await on.one<{ owner: string }>(`SELECT owner FROM imports WHERE id = $1 AND turn = $2 AND state = 'reading' ${more}`, [id, turn]))?.owner;
    for (let owner = await ownerOf(this.db); owner; ) {
      const locked = owner;
      owner = await this.db.together(async (on) => {
        const now = await ownerOf(on, "FOR UPDATE");
        if (now !== locked) return now;
        const companies = await on.all<Pick<Company, "id" | "name" | "taxId">>(`SELECT id, name, tax_id AS "taxId" FROM companies WHERE owner = $1`, [now]);
        const sides = sidesOf(companies, invoice);
        if (!sides.length) refuse("Żadna firma z tego biura nie jest stroną tej faktury.", "No company of this office is a side of this invoice.");

        const ids: string[] = [];
        let known = true;
        for (const { byName, ...side } of sides) {
          const had = await hadOf(on, { owner: now, companyId: side.companyId, source, key }, { currency: "PLN", ...invoice });
          if (had?.differs) {
            refuse(`Faktura ${invoice.number} tego sprzedawcy już jest w biurze, z inną datą albo kwotami.`, `The invoice ${invoice.number} of this seller is already in the office, with another date or amounts.`);
          }
          const invoiceId = had?.id ?? randomUUID();
          const unsure = [...new Set([...(invoice.unsure ?? []), ...(byName ? [side.direction === "sales" ? "sellerTaxId" as const : "buyerTaxId" as const] : [])])];
          if (!had) await saveInvoices(on, [{ currency: "PLN", outOfScope: [], paidOn: null, byModel: false, corrected: false, ...invoice, unsure, ...side, id: invoiceId, owner: now, source, state: "to_check", sourceKey: key, importId: id }]);
          known &&= !!had;
          ids.push(invoiceId);
        }
        await on.run("UPDATE imports SET state = 'done', known = $2, invoice_ids = $3, pages = $4 WHERE id = $1", [id, known, ids, pages]);
        return undefined;
      }, { lock: locked });
    }
  }
}
