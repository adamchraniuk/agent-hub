import { type Database, openDatabase } from "database";

const MIGRATIONS = [
  `
  CREATE TABLE offices (
    owner TEXT PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL
  );

  CREATE TABLE companies (
    id UUID PRIMARY KEY,
    owner TEXT NOT NULL REFERENCES offices ON UPDATE CASCADE ON DELETE CASCADE,
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    tax_id TEXT NOT NULL,
    address TEXT NOT NULL,
    UNIQUE (owner, id)
  );

  CREATE TABLE invoices (
    id UUID PRIMARY KEY,
    owner TEXT NOT NULL,
    company_id UUID NOT NULL,
    direction TEXT NOT NULL CHECK (direction IN ('sales', 'cost')),
    number TEXT NOT NULL,
    state TEXT NOT NULL,
    source TEXT NOT NULL,
    issued_on DATE NOT NULL,
    sold_on DATE NOT NULL,
    due_on DATE NOT NULL,
    seller JSONB NOT NULL,
    buyer JSONB NOT NULL,
    net BIGINT NOT NULL,
    vat BIGINT NOT NULL,
    gross BIGINT NOT NULL,
    FOREIGN KEY (owner, company_id) REFERENCES companies (owner, id) ON UPDATE CASCADE ON DELETE CASCADE
  );
  CREATE INDEX invoices_newest ON invoices (owner, issued_on DESC);
  CREATE INDEX invoices_of_company ON invoices (owner, company_id, issued_on DESC);

  CREATE TABLE invoice_lines (
    invoice_id UUID NOT NULL REFERENCES invoices ON DELETE CASCADE,
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    quantity NUMERIC NOT NULL,
    unit TEXT NOT NULL,
    unit_price BIGINT NOT NULL,
    vat_rate TEXT NOT NULL,
    net BIGINT NOT NULL,
    vat BIGINT NOT NULL,
    gross BIGINT NOT NULL,
    PRIMARY KEY (invoice_id, position)
  );
  `,
  `
  CREATE TABLE imports (
    id UUID PRIMARY KEY,
    position BIGINT GENERATED ALWAYS AS IDENTITY,
    owner TEXT NOT NULL REFERENCES offices ON UPDATE CASCADE ON DELETE CASCADE,
    source TEXT NOT NULL,
    key TEXT NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    content BYTEA NOT NULL,
    state TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'reading', 'done', 'failed')),
    tries INTEGER NOT NULL DEFAULT 0,
    turn UUID,
    free_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    error JSONB,
    known BOOLEAN NOT NULL DEFAULT false,
    invoice_ids UUID[] NOT NULL DEFAULT '{}',
    UNIQUE (owner, source, key)
  );
  CREATE INDEX imports_to_do ON imports (position) WHERE state IN ('waiting', 'reading');

  ALTER TABLE invoices ADD COLUMN source_key TEXT, ADD COLUMN import_id UUID REFERENCES imports ON DELETE SET NULL;
  UPDATE invoices SET source_key = (seller->>'taxId') || '/' || number;
  ALTER TABLE invoices ALTER COLUMN source_key SET NOT NULL, ALTER COLUMN due_on DROP NOT NULL, ADD UNIQUE (owner, company_id, source, source_key);
  CREATE INDEX invoices_of_import ON invoices (import_id);

  ALTER TABLE invoice_lines ALTER COLUMN unit_price TYPE NUMERIC;
  `,
  `
  ALTER TABLE invoices ADD COLUMN paid_on DATE, ADD COLUMN currency TEXT NOT NULL DEFAULT 'PLN', ADD COLUMN out_of_scope TEXT[] NOT NULL DEFAULT '{}';
  -- An Office made before this version has only what the demo data had, all of it paid in time.
  UPDATE invoices SET paid_on = due_on WHERE direction = 'cost' AND due_on < now() AND import_id IS NULL;

  CREATE TABLE closed_findings (
    owner TEXT NOT NULL REFERENCES offices ON UPDATE CASCADE ON DELETE CASCADE,
    finding TEXT NOT NULL,
    reason TEXT NOT NULL,
    closed_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (owner, finding)
  );
  `,
  `
  ALTER TABLE invoices ADD COLUMN by_model BOOLEAN NOT NULL DEFAULT false, ADD COLUMN corrected BOOLEAN NOT NULL DEFAULT false, ADD COLUMN unsure TEXT[] NOT NULL DEFAULT '{}';
  ALTER TABLE imports ADD COLUMN pages INTEGER NOT NULL DEFAULT 0, DROP CONSTRAINT imports_state_check, ADD CHECK (state IN ('waiting', 'reading', 'done', 'failed', 'held'));
  `,
  `
  -- From it come the ids of the demo data. They stay when the Office moves to an account, and the guest who had it can open another one.
  ALTER TABLE offices ADD COLUMN seed TEXT;
  UPDATE offices SET seed = owner;
  ALTER TABLE offices ALTER COLUMN seed SET NOT NULL;
  `,
  `
  CREATE TABLE messages (
    id UUID PRIMARY KEY,
    position BIGINT GENERATED ALWAYS AS IDENTITY,
    owner TEXT NOT NULL,
    company_id UUID NOT NULL,
    month TEXT,
    recipient TEXT NOT NULL,
    language TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    about JSONB NOT NULL,
    asked JSONB NOT NULL,
    edited BOOLEAN NOT NULL DEFAULT false,
    revision INTEGER NOT NULL DEFAULT 1,
    changed_at TIMESTAMPTZ NOT NULL,
    sent_at TIMESTAMPTZ,
    FOREIGN KEY (owner, company_id) REFERENCES companies (owner, id) ON UPDATE CASCADE ON DELETE CASCADE
  );
  CREATE INDEX messages_of_company ON messages (owner, company_id);
  `,
  `
  -- A rejected Invoice does not stand in the way of a corrected one with the same number.
  ALTER TABLE invoices DROP CONSTRAINT invoices_owner_company_id_source_source_key_key;
  CREATE INDEX invoices_of_source ON invoices (owner, company_id, source, source_key);
  CREATE UNIQUE INDEX invoices_once ON invoices (owner, company_id, source, source_key) WHERE state <> 'rejected';
  `,
  `
  ALTER TABLE invoices ALTER COLUMN sold_on DROP NOT NULL;
  `,
  `
  CREATE TABLE passages (
    invoice_id UUID NOT NULL REFERENCES invoices ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('line', 'text')),
    position INTEGER NOT NULL,
    text TEXT NOT NULL,
    words TSVECTOR NOT NULL,
    PRIMARY KEY (invoice_id, kind, position)
  );
  -- Those saved before get their passages when somebody first asks, because code reads them from the originals.
  ALTER TABLE invoices ADD COLUMN has_passages BOOLEAN NOT NULL DEFAULT false;
  `,
  `
  -- What was read waits here until a person adds a Company, so that the file is not read again.
  ALTER TABLE imports ADD COLUMN read JSONB, DROP CONSTRAINT imports_state_check, ADD CHECK (state IN ('waiting', 'reading', 'done', 'failed', 'held', 'no_company'));
  `,
  `
  -- The guests from whom the Office came. The hub may still work for one of them for a moment after the sign-in.
  ALTER TABLE offices ADD COLUMN guests TEXT[] NOT NULL DEFAULT '{}';
  -- How many times the document of an earlier Invoice could not be read for its passages.
  ALTER TABLE invoices ADD COLUMN passage_tries INTEGER NOT NULL DEFAULT 0;
  `,
  `
  -- The text as the agent wrote it, without the words of a person, which are found by comparing. Unknown for the messages from before.
  ALTER TABLE messages ADD COLUMN drafted TEXT;
  `,
  `
  -- Apart from the Office, which a person may restore whenever they like.
  CREATE TABLE model_reads (owner TEXT PRIMARY KEY, day DATE NOT NULL, reads INTEGER NOT NULL);
  `,
  `
  -- What the document takes off a line, when it says so.
  ALTER TABLE invoice_lines ADD COLUMN discount NUMERIC;
  -- Whether a line without one surely has none. Of the Invoices from before nobody knows.
  ALTER TABLE invoices ADD COLUMN knows_discounts BOOLEAN NOT NULL DEFAULT false;
  `,
  `
  -- Decisions from before this table, and those of the demo data, have no row, because nobody knows who made them and when.
  CREATE TABLE decisions (
    invoice_id UUID NOT NULL REFERENCES invoices ON DELETE CASCADE,
    position BIGINT GENERATED ALWAYS AS IDENTITY,
    state_before TEXT NOT NULL,
    state_after TEXT NOT NULL CHECK (state_after IN ('to_check', 'approved', 'rejected') AND state_after <> state_before),
    person JSONB NOT NULL,
    decided_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (invoice_id, position)
  );
  `,
  `
  -- The day of payment that the document states. It stays when a person takes the payment back.
  ALTER TABLE invoices ADD COLUMN stated_paid_on DATE;
  -- Before the Office was there nobody could click, so such a day came with the data. Of a later one nobody knows.
  UPDATE invoices SET stated_paid_on = paid_on FROM offices WHERE offices.owner = invoices.owner AND paid_on < (created_at AT TIME ZONE 'Europe/Warsaw')::date;
  ALTER TABLE imports ADD COLUMN by_guest BOOLEAN NOT NULL DEFAULT false;
  `,
  `
  -- The program seals the rows from before this itself, because only it has the key.
  ALTER TABLE imports ADD COLUMN sealed BOOLEAN NOT NULL DEFAULT false, ALTER COLUMN read TYPE BYTEA USING convert_to(read::text, 'UTF8');
  `,
];

export const openInvoicesDatabase = (url?: string): Database => openDatabase({ schema: "invoices", migrations: MIGRATIONS, url });
