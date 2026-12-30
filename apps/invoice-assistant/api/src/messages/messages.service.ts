import { randomUUID } from "node:crypto";
import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { type Database, json, type Queries } from "database";
import { type Language, localeOf, say, spoken } from "language";
import { formatsIn } from "../../../shared/formats.ts";
import type { CompanyMessage, MessageList, OpenMessage } from "../../../shared/types.ts";
import { type Clock, CLOCK, DATABASE } from "../core/tokens.ts";
import { saidFinding } from "../findings/findingRow.ts";
import { OfficeService } from "../office/office.service.ts";
import type { Letter, Matters } from "./letter.ts";
import type { Editing, MessagesQuery, Sending } from "./schema.ts";

interface Row extends Pick<CompanyMessage, "company" | "to" | "language" | "subject" | "body" | "about" | "edited" | "sentAt" | "asked"> {
  id: string;
  companyId: string;
  month: string | null;
  revision: number;
}
const ROW = `id, company_id AS "companyId", (SELECT name FROM companies WHERE companies.id = company_id) AS company, month, recipient AS to, language, subject, body, about, asked, edited, revision, sent_at AS "sentAt"`;

export interface Drafted {
  message: OpenMessage;
  /** The person has changed an earlier draft of the same matters, which stays as it is. */
  kept: boolean;
  /** When a message about the same Company and month was sent last. */
  sentAt: string | null;
}

const unknown = () => new NotFoundException(say("Nie ma takiej wiadomości.", "There is no such message."));
const changed = () => new ConflictException(say("Ta wiadomość zmieniła się w międzyczasie. Wczytaj ją jeszcze raz.", "This message has changed in the meantime. Load it again."));

/** Nobody has such an address: example.com is reserved for examples. */
const addressOf = (company: string) => `${company.toLowerCase().replaceAll("ł", "l").normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}@example.com`;

function opened({ id, companyId, month, revision, ...content }: Row): OpenMessage {
  const { company } = content;
  return {
    kind: "companyMessage", key: id, name: say(`${company}: wiadomość`, `${company}: message`) + (month ? `, ${formatsIn(localeOf(spoken())).month(month)}` : ""), revision,
    content: { ...content, view: { company: companyId, ...(month && { month }), message: id } },
  };
}

/** Keeps the messages to Companies. The agent reaches only `draft` and reading: edits and sending are clicks of a person on the screen. */
@Injectable()
export class MessagesService {
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CLOCK) private readonly clock: Clock, private readonly offices: OfficeService) {}

  async list(owner: string, { company, month }: MessagesQuery): Promise<MessageList> {
    await this.offices.ensure(owner);
    const messages = await this.db.all<MessageList["messages"][number]>(
      `SELECT id, company_id AS "companyId", month, subject, edited, sent_at AS "sentAt" FROM messages
       WHERE owner = $1 AND ($2::uuid IS NULL OR company_id = $2) AND ($3::text IS NULL OR month IS NULL OR month = $3) ORDER BY changed_at DESC, position DESC`,
      [owner, company, month],
    );
    return { messages };
  }

  async one(owner: string, id: string): Promise<OpenMessage> {
    return opened(await this.row(this.db, owner, id));
  }

  /** A message to go on from, also after a person edited it. Null when this Office has none with such a key for the Company. */
  async earlier(owner: string, id: string, companyId: string): Promise<{ message: OpenMessage; drafted: string | null } | null> {
    const row = await this.db.one<Row & { drafted: string | null }>(`SELECT ${ROW}, drafted FROM messages WHERE owner = $1 AND id::text = $2 AND company_id = $3`, [owner, id, companyId]);
    if (!row) return null;
    const { drafted, ...message } = row;
    return { message: opened(message), drafted };
  }

  /** The draft that was changed last, for a Company, or for any. */
  async unsent(owner: string, companyId?: string): Promise<OpenMessage | null> {
    const row = await this.db.one<Row>(`SELECT ${ROW} FROM messages WHERE owner = $1 AND ($2::uuid IS NULL OR company_id = $2) AND sent_at IS NULL ORDER BY changed_at DESC, position DESC LIMIT 1`, [owner, companyId]);
    return row ? opened(row) : null;
  }

  /** The agent rewrites only its own words. After an edit or the sending a new request makes a new message, so nothing that a person wrote is lost. */
  draft(owner: string, { company, month, findings, invoices }: Matters, language: Language, { subject, body }: Letter, drafted: string, asked: unknown): Promise<Drafted> {
    const about = json(findings.map((one) => saidFinding(one, invoices)));
    const values = [language, subject, body, about, json(asked), drafted];
    return this.db.together(async (on) => {
      const earlier = await on.all<Pick<Row, "id" | "edited" | "sentAt">>(`SELECT id, edited, sent_at AS "sentAt" FROM messages WHERE owner = $1 AND company_id = $2 AND month IS NOT DISTINCT FROM $3 ORDER BY sent_at DESC NULLS LAST`, [owner, company.id, month]);
      const own = earlier.find(({ edited, sentAt }) => !edited && !sentAt);
      const id = own?.id ?? randomUUID();
      if (own) {
        await on.run(
          `UPDATE messages SET language = $2, subject = $3, body = $4, about = $5, asked = $6, drafted = $7, revision = revision + 1, changed_at = $8
           WHERE id = $1 AND (language, subject, body, about, asked) IS DISTINCT FROM ($2, $3, $4, $5::jsonb, $6::jsonb)`,
          [id, ...values, this.clock().toISOString()],
        );
      } else {
        await on.run(
          "INSERT INTO messages (id, language, subject, body, about, asked, drafted, changed_at, owner, company_id, month, recipient) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)",
          [id, ...values, this.clock().toISOString(), owner, company.id, month, addressOf(company.name)],
        );
      }
      return { message: opened(await this.row(on, owner, id)), kept: earlier.some(({ edited, sentAt }) => edited && !sentAt), sentAt: earlier[0]?.sentAt ?? null };
    }, { lock: owner });
  }

  edit(owner: string, id: string, { subject, body, revision }: Editing): Promise<OpenMessage> {
    return this.change(owner, id, async (on, now) => {
      if (now.sentAt) throw new ConflictException(say("Ta wiadomość jest już wysłana, więc nie można jej zmienić.", "This message is already sent, so it cannot be changed."));
      if (now.revision !== revision) throw changed();
      if (now.subject === subject && now.body === body) return;
      await on.run("UPDATE messages SET subject = $2, body = $3, edited = true, revision = revision + 1, changed_at = $4 WHERE id = $1", [id, subject, body, this.clock().toISOString()]);
    });
  }

  /** Simulated: only the message itself says that it was sent. A message goes out once, so a repeated request gets the same answer. */
  send(owner: string, id: string, { revision }: Sending): Promise<OpenMessage> {
    return this.change(owner, id, async (on, now) => {
      if (now.sentAt) return;
      if (now.revision !== revision) throw changed();
      const at = this.clock().toISOString();
      await on.run("UPDATE messages SET sent_at = $2, revision = revision + 1, changed_at = $2 WHERE id = $1", [id, at]);
    });
  }

  /** Under the lock of the Office, so an edit, a new draft and the sending go one after another. */
  private change(owner: string, id: string, work: (on: Queries, now: Row) => Promise<void>): Promise<OpenMessage> {
    return this.db.together(async (on) => {
      await work(on, await this.row(on, owner, id));
      return opened(await this.row(on, owner, id));
    }, { lock: owner });
  }

  private async row(on: Queries, owner: string, id: string): Promise<Row> {
    const row = await on.one<Row>(`SELECT ${ROW} FROM messages WHERE owner = $1 AND id::text = $2`, [owner, id]);
    if (!row) throw unknown();
    return row;
  }
}
