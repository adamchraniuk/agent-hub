import { type Database, json, openDatabase, type Queries } from "database";

export const EVENTS = [
  "signed-in", "signed-out", "guest-joined", "account-made", "role-set", "blocked", "unblocked", "password-set",
  "invoice-opened", "pages-seen", "original-taken", "csv-taken",
  "file-added", "file-removed", "approved", "rejected", "decision-undone", "corrected", "paid", "unpaid", "invoice-deleted", "office-restored",
  "sent-to-model",
] as const;
export type EventName = (typeof EVENTS)[number];

export interface Actor {
  id: string;
  /** Null when the program works later, without the person. */
  name: string | null;
  role: string | null;
  viaHub?: boolean;
}

export interface NewEvent {
  event: EventName;
  /** Null when nobody is known, as at a sign-in that failed. */
  who: Actor | null;
  /** Ids of accounts, Invoices or imports: one row for each. Never a name, a number or an amount. */
  things?: string[];
  /** A word of the program, such as the name of a model. Never what a person typed. */
  detail?: string;
  failed?: boolean;
}

export interface SavedEvent {
  id: number;
  at: string;
  app: string;
  event: EventName;
  person: string | null;
  name: string | null;
  role: string | null;
  viaHub: boolean;
  thing: string | null;
  /** When the thing is an account that has done something itself. */
  thingName: string | null;
  detail: string | null;
  failed: boolean;
}

export const KEPT_MONTHS = 12;
/** Looking at the same thing again within this time is one event. */
const ONCE_MINUTES = 10;
const DAY_MS = 86_400_000;
const MOST = 200;
const CONNECTIONS = 2;

const MIGRATIONS = [
  `
  CREATE TABLE events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now(), app TEXT NOT NULL, event TEXT NOT NULL,
    person TEXT, name TEXT, role TEXT, via_hub BOOLEAN NOT NULL, thing TEXT, detail TEXT, failed BOOLEAN NOT NULL);
  CREATE INDEX events_by_time ON events (at DESC);
  CREATE INDEX events_by_person ON events (person, id DESC);
  CREATE INDEX events_by_thing ON events (thing, event, at DESC) WHERE thing IS NOT NULL;

  -- Against a mistake in a program. Whoever has the password of the database can take the trigger away.
  CREATE FUNCTION keep_events() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF TG_OP = 'DELETE' AND OLD.at < now() - INTERVAL '${KEPT_MONTHS} months' THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'The events are only added';
  END $$;
  CREATE TRIGGER keep_events BEFORE UPDATE OR DELETE ON events FOR EACH ROW EXECUTE FUNCTION keep_events();
  CREATE TRIGGER keep_all_events BEFORE TRUNCATE ON events FOR EACH STATEMENT EXECUTE FUNCTION keep_events();
  `,
];

export interface EventQuery {
  event?: EventName;
  person?: string;
  /** YYYY-MM-DD in the time zone. */
  day?: string;
  zone?: string;
  /** Only those older than this one. */
  before?: number;
}

export type AuditLog = ReturnType<typeof openAuditLog>;

/** `app` stands at each event that this program writes. */
export function openAuditLog(app: string, url?: string) {
  const db: Database = openDatabase({ schema: "audit", migrations: MIGRATIONS, url, connections: CONNECTIONS });
  let cleaned = 0;

  async function ready(): Promise<void> {
    if (Date.now() - cleaned < DAY_MS) return;
    await db.run(`DELETE FROM events WHERE at < now() - INTERVAL '${KEPT_MONTHS} months'`);
    cleaned = Date.now();
  }

  const insert = (on: Queries, { event, who, things, detail, failed = false }: NewEvent, more = "") =>
    on.run(
      `INSERT INTO audit.events (app, event, person, name, role, via_hub, thing, detail, failed)
       SELECT $1, $2, $3, $4, $5, $6, thing, $7, $8 FROM jsonb_array_elements_text($9::jsonb) AS asked (thing) ${more}`,
      [app, event, who?.id ?? null, who && who.role !== "guest" ? who.name : null, who?.role ?? null, who?.viaHub ?? false, detail ?? null, failed, json(things ?? [null])],
    );

  return {
    /** With `on`, the event is saved or lost together with the change in that transaction. An event that cannot be saved is an error. */
    async write(event: NewEvent, on?: Queries): Promise<void> {
      if (event.things && !event.things.length) return;
      await ready();
      await insert(on ?? db, event);
    },

    async writeOnce(event: NewEvent): Promise<void> {
      await ready();
      await insert(db, event, `WHERE NOT EXISTS (SELECT 1 FROM audit.events AS had WHERE had.thing = asked.thing AND had.event = $2 AND had.person = $3 AND had.at > now() - INTERVAL '${ONCE_MINUTES} minutes')`);
    },

    /** The newest first. */
    async list({ event, person, day, zone = "UTC", before }: EventQuery = {}): Promise<SavedEvent[]> {
      return db.all<SavedEvent>(
        `SELECT id, at, app, event, person, name, role, via_hub AS "viaHub", thing, detail, failed,
           CASE WHEN app = 'auth' THEN (SELECT other.name FROM events AS other WHERE other.person = events.thing AND other.name IS NOT NULL ORDER BY other.id DESC LIMIT 1) END AS "thingName"
         FROM events
         WHERE ($1::text IS NULL OR event = $1) AND ($2::text IS NULL OR person = $2 OR (app = 'auth' AND thing = $2)) AND ($3::bigint IS NULL OR id < $3)
           AND ($4::date IS NULL OR (at >= $4::date::timestamp AT TIME ZONE $5 AND at < ($4::date + 1)::timestamp AT TIME ZONE $5))
         ORDER BY id DESC LIMIT ${MOST}`,
        [event ?? null, person ?? null, before ?? null, day ?? null, zone],
      );
    },

    /** Everybody with a name in the log. */
    people: (): Promise<{ id: string; name: string }[]> => db.all("SELECT id, name FROM (SELECT DISTINCT ON (person) person AS id, name FROM events WHERE name IS NOT NULL ORDER BY person, events.id DESC) AS named ORDER BY lower(name), id"),
    close: () => db.close(),
  };
}
