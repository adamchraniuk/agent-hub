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
];

export const openInvoicesDatabase = (url?: string): Database => openDatabase({ schema: "invoices", migrations: MIGRATIONS, url });
