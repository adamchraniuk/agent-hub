import { Inject, Injectable } from "@nestjs/common";
import type { Database } from "database";
import type { Invoice } from "../../../shared/types.ts";
import { Originals } from "../core/originals.ts";
import { DATABASE } from "../core/tokens.ts";
import { pagesOf, TooSlow } from "../documents/pages.ts";
import { readFa3 } from "../imports/fa3.ts";
import { Refused, XML } from "../imports/source.ts";
import { demoTexts } from "../office/demo.ts";
import { savePassages } from "./passages.ts";
import { queryOf } from "./words.ts";

export interface Passage {
  invoiceId: string;
  text: string;
  /** Equal for the same goods or the same sentence on other Invoices. */
  same: string;
  score: number;
}

const MOST = 200;
/** As many as programs that open files at once. */
const AT_ONCE = 3;
/** One file that can never be read must not slow down every question. */
const TRIES = 3;

type Old = Pick<Invoice, "id" | "number" | "direction" | "source" | "seller" | "buyer"> & { importId: string | null; type: string | null; content: Uint8Array | null };

/** What a document says, without a model: nothing of a picture. Null when it could not be read this time. */
async function textsOf({ importId: _, type, content, ...invoice }: Old, signal: AbortSignal): Promise<string[] | null> {
  if (!type || !content) return demoTexts(invoice);
  try {
    if (type === XML) return readFa3(content).texts ?? [];
    return type === "application/pdf" ? (await pagesOf(content, type, signal)).flatMap((page) => ("text" in page ? [page.text] : [])) : [];
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof Refused && !(error instanceof TooSlow)) return [];
    console.error("Contents of an earlier document:", error);
    return null;
  }
}

/** Finds places in the contents of Invoices. */
@Injectable()
export class ContentsService {
  constructor(@Inject(DATABASE) private readonly db: Database, private readonly originals: Originals) {}

  /** Each Invoice is saved by itself, so a stopped work goes on with the next question. */
  async catchUp(owner: string, signal: AbortSignal): Promise<void> {
    const ids = (await this.db.all<{ id: string }>("SELECT id FROM invoices WHERE owner = $1 AND NOT has_passages ORDER BY issued_on DESC", [owner])).map(({ id }) => id);
    if (!ids.length) return;
    const safe = await this.originals.safeOrNull();
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let id = ids.shift(); id; id = ids.shift()) {
        signal.throwIfAborted();
        const old = await this.db.one<Old>(`SELECT invoices.id, number, direction, invoices.source, seller, buyer, import_id AS "importId", type, content FROM invoices LEFT JOIN imports ON imports.id = import_id WHERE invoices.id = $1`, [id]);
        if (!old || (old.content && !safe)) continue;
        await this.fill(old, await textsOf({ ...old, content: old.content && safe!.openContent(old.importId!, old.content) }, signal));
      }
    }));
  }

  private fill({ id }: Old, texts: string[] | null): Promise<void> {
    return this.db.together(async (on) => {
      const now = await on.one<Pick<Invoice, "id" | "unsure" | "lines">>(
        `SELECT id, unsure, (SELECT COALESCE(json_agg(json_build_object('name', name, 'quantity', quantity::float8, 'unit', unit, 'vatRate', vat_rate, 'net', net, 'gross', gross) ORDER BY position), '[]') FROM invoice_lines WHERE invoice_id = invoices.id) AS lines
         FROM invoices WHERE id = $1 AND NOT has_passages FOR UPDATE`,
        [id],
      );
      if (!now) return;
      await on.run("DELETE FROM passages WHERE invoice_id = $1", [id]);
      await savePassages(on, [{ ...now, texts: texts ?? [] }]);
      await on.run("UPDATE invoices SET passage_tries = passage_tries + 1, has_passages = $2 OR passage_tries + 1 >= $3 WHERE id = $1", [id, texts !== null, TRIES]);
    });
  }

  everything(owner: string, invoiceIds: string[]): Promise<Passage[]> {
    return this.db.all<Passage>(
      `SELECT invoice_id AS "invoiceId", text, 1 AS score, text AS same FROM passages JOIN invoices ON invoices.id = invoice_id
       WHERE owner = $1 AND state <> 'rejected' AND invoice_id = ANY ($2::uuid[]) ORDER BY invoice_id, kind DESC, position LIMIT ${MOST}`,
      [owner, invoiceIds],
    );
  }

  /**
   * The best first. Each thing that is looked for counts the more, the fewer passages have it, and the other passages of the
   * same Invoice count by half: the goods may be in a line and what is asked about them in a note.
   */
  async search(owner: string, invoiceIds: string[], things: string[][]): Promise<Passage[]> {
    const queries = things.flatMap((forms) => queryOf(forms) ?? []);
    if (!queries.length || !invoiceIds.length) return [];
    return this.db.all<Passage>(
      `WITH mine AS (
         SELECT passages.*, issued_on FROM passages JOIN invoices ON invoices.id = invoice_id
         WHERE owner = $1 AND state <> 'rejected' AND invoice_id = ANY ($2::uuid[])
       ), hits AS (
         SELECT invoice_id, kind, position, thing FROM mine JOIN unnest($3::text[]) WITH ORDINALITY AS asked (query, thing) ON words @@ query::tsquery
       ), weights AS (
         SELECT thing, ln(1 + (SELECT count(*) FROM mine)::float8 / count(*)) AS weight FROM hits GROUP BY thing
       ), whole AS (
         SELECT invoice_id, sum(weight) AS weight FROM (SELECT DISTINCT invoice_id, thing FROM hits) AS once JOIN weights USING (thing) GROUP BY invoice_id
       ), scores AS (
         SELECT invoice_id, kind, position, (sum(weights.weight) + min(whole.weight)) / 2 AS score FROM hits JOIN weights USING (thing) JOIN whole USING (invoice_id) GROUP BY invoice_id, kind, position
       )
       SELECT invoice_id AS "invoiceId", text, score, COALESCE((SELECT name FROM invoice_lines AS line WHERE kind = 'line' AND line.invoice_id = mine.invoice_id AND line.position = mine.position), text) AS same
       FROM scores JOIN mine USING (invoice_id, kind, position) ORDER BY score DESC, issued_on DESC, invoice_id, kind, position LIMIT ${MOST}`,
      [owner, invoiceIds, queries],
    );
  }
}
