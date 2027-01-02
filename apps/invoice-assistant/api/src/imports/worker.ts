import { randomUUID } from "node:crypto";
import { Inject, Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from "@nestjs/common";
import type { AuditLog } from "audit-log";
import type { ModelCall } from "agent-models";
import { type Database, json, type Queries } from "database";
import type { Both } from "language";
import type { Source as SourceName } from "../../../shared/types.ts";
import { LOCKED, Originals, type OriginalsSafe } from "../core/originals.ts";
import type { Settings } from "../core/settings.ts";
import { AUDIT, DATABASE, MODEL, SETTINGS } from "../core/tokens.ts";
import { bringIn } from "./bringIn.ts";
import { Held, type Original, type ReadInvoice, Refused, SOURCES, type Sources } from "./source.ts";

/** In milliseconds. */
export interface Times {
  /** How often to look for jobs that another program left. */
  look: number;
  /** For how long a job belongs to a program that gives no sign of life. */
  hold: number;
  /** Before the second try; twice as long before the third one. */
  pause: number;
  /** For how long an answer in the chat waits for the files of its message. */
  answer: number;
}
export const TIMES = Symbol("TIMES");

const TRIES = 3;
/** Of one person in one day. Removing an import or restoring the data does not give them back. */
export const MODEL_READS = 100;
/** Of all guests together in one day, because anybody may become a new guest at any time. Each of them also has the limit of one person. */
export const GUEST_READS = 200;
/** Stands for all of them in `model_reads`. */
export const GUESTS = "*guests";
/** Reading at the same time in one program. What a model reads takes long, so it does not stand in the way of the rest. */
export const AT_ONCE = { quick: 4, model: 3 };
const FOR_MODEL = "(type = 'application/pdf' OR type LIKE 'image/%')";
const MS = "* INTERVAL '1 millisecond'";
const GAVE_UP: Both = { pl: "Nie udało się odczytać tego dokumentu, mimo trzech prób.", en: "This document could not be read, in spite of three tries." };

const READ_ENOUGH: Both = {
  pl: `Dzisiaj model przeczytał już ${MODEL_READS} Twoich dokumentów, więcej się nie da. Plik czeka: spróbuj ponownie jutro.`,
  en: `The model has already read ${MODEL_READS} of your documents today, and that is the most. The file waits: try again tomorrow.`,
};

const GUESTS_READ_ENOUGH: Both = {
  pl: "Dzisiaj model przeczytał już tyle dokumentów gości, ile może. Plik czeka: zaloguj się albo spróbuj ponownie jutro.",
  en: "The model has already read as many documents of guests today as it may. The file waits: sign in, or try again tomorrow.",
};

type Job = Original & { id: string; owner: string; source: SourceName; tries: number; turn: string; byGuest: boolean };

/** Does the import jobs, which wait in Postgres. Every program with the API has one, and they share the work. */
@Injectable()
export class ImportWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly stopping = new AbortController();
  private readonly stopped = new Promise<never>((_, fail) => this.stopping.signal.addEventListener("abort", () => fail(this.stopping.signal.reason)));
  private lines: Promise<void>[] = [];
  private resting = new Set<() => void>();
  private calls = 0;
  private troubled = false;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(SOURCES) private readonly sources: Sources,
    @Inject(TIMES) private readonly times: Times,
    private readonly originals: Originals,
    @Inject(AUDIT) private readonly audit: AuditLog,
    @Inject(MODEL) private readonly model: ModelCall | null,
    @Inject(SETTINGS) private readonly settings: Settings,
  ) {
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
        const safe = await this.originals.safeOrNull();
        job = await this.take(forModel);
        if (job) await this.work(job, safe, forModel);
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

  /** Counts the reading too. */
  private async readsOf({ id }: Job, together?: string) {
    const counted = await this.db.one<{ reads: number }>(
      `INSERT INTO model_reads (owner, day, reads) SELECT COALESCE($2, owner), (now() AT TIME ZONE 'Europe/Warsaw')::date, 1 FROM imports WHERE id = $1
       ON CONFLICT (owner) DO UPDATE SET day = excluded.day, reads = CASE WHEN model_reads.day = excluded.day THEN model_reads.reads + 1 ELSE 1 END RETURNING reads`,
      [id, together ?? null],
    );
    return counted?.reads ?? 0;
  }

  /** Whoever has the fewest files being read goes first, so nobody waits for all the files of another person. */
  private take(forModel: boolean) {
    return this.db.one<Job>(
      `UPDATE imports SET state = 'reading', tries = tries + 1, turn = $1, free_at = now() + $2 ${MS}
       WHERE id = (SELECT id FROM imports WHERE state IN ('waiting', 'reading') AND free_at <= now() AND ${FOR_MODEL} = $3
         ORDER BY (SELECT count(*) FROM imports AS busy WHERE busy.owner = imports.owner AND busy.state = 'reading' AND busy.free_at > now()), position LIMIT 1 FOR UPDATE SKIP LOCKED)
       RETURNING id, owner, source, key, name, type, content, tries, turn, by_guest AS "byGuest"`,
      [randomUUID(), this.times.hold, forModel],
    );
  }

  private async work(job: Job, safe: OriginalsSafe | null, forModel: boolean) {
    const holding = setInterval(() => void this.db.run(`UPDATE imports SET free_at = now() + $3 ${MS} WHERE id = $1 AND turn = $2 AND state = 'reading'`, [job.id, job.turn, this.times.hold]).catch(() => {}), this.times.hold / 3);
    try {
      if (job.tries > TRIES) throw new Refused(GAVE_UP);
      if (!safe) throw new Held(LOCKED);
      const content = safe.openContent(job.id, job.content);
      if (forModel && (await this.readsOf(job)) > MODEL_READS) throw new Held(READ_ENOUGH);
      if (forModel && job.byGuest && (await this.readsOf(job, GUESTS)) > GUEST_READS) throw new Held(GUESTS_READ_ENOUGH);
      const source = this.sources[job.source];
      if (!source) throw new Error(`No Source ${job.source}`);
      if (forModel && this.model) await this.audit.write({ event: "sent-to-model", who: { id: job.owner, name: null, role: job.byGuest ? "guest" : null }, things: [job.id], detail: this.settings.model });
      await this.finish(job, safe, await Promise.race([source.read({ ...job, content }, this.stopping.signal), this.stopped]));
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
  private async finish({ id, source, turn }: Job, safe: OriginalsSafe, read: ReadInvoice) {
    const ownerOf = async (on: Queries, more = "") => (await on.one<{ owner: string }>(`SELECT owner FROM imports WHERE id = $1 AND turn = $2 AND state = 'reading' ${more}`, [id, turn]))?.owner;
    for (let owner = await ownerOf(this.db); owner; ) {
      const locked = owner;
      owner = await this.db.together(async (on) => {
        const now = await ownerOf(on, "FOR UPDATE");
        if (now !== locked) return now;
        await bringIn(on, safe, { id, source, owner: now }, read);
        return undefined;
      }, { lock: locked });
    }
  }
}
