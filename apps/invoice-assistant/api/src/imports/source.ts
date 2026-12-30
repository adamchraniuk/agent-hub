import type { Identity } from "auth-client";
import type { Both } from "language";
import type { Invoice, Line, Source as SourceName } from "../../../shared/types.ts";

export interface ReadLine extends Line {
  /** In grosze, and only when the unit price does not have it yet. */
  discount?: number;
}

/** The common format of all Sources. The checks know only this one. */
export type ReadInvoice = Pick<Invoice, "number" | "issuedOn" | "soldOn" | "dueOn" | "seller" | "buyer" | "net" | "vat" | "gross"> & Partial<Pick<Invoice, "currency" | "outOfScope" | "paidOn" | "byModel" | "unsure" | "pages">> & {
  /** The same Invoice read again from the same Source has the same one. */
  key: string;
  lines: ReadLine[];
  /** Whether a line without a discount surely has none. */
  knowsDiscounts?: boolean;
  /** What the document says besides the values. */
  texts?: string[];
};

export const XML = "application/xml";

/** What a Source gave, byte for byte. It waits in Postgres until it is read, and stays there as the original of the Invoice. */
export interface Original {
  /** The same document asked for again has the same one. */
  key: string;
  name: string;
  type: string;
  content: Uint8Array;
}

/** What a Source may need when a person asks for an import. */
export interface Asking {
  person: Identity;
  /** Of the person's request, for a Source that has to ask another app as that person. */
  headers: Headers;
  /** The day whose data the Office has, YYYY-MM-DD. */
  openedOn: string;
  files: { name: string; content: Uint8Array }[];
}

export interface Source {
  /** Works while the person waits. When it throws, nothing is imported. */
  collect(asking: Asking): Promise<Original[]>;
  /** Works later in a job, without the person, and again after a failure or in another program. */
  read(original: Original, signal: AbortSignal): Promise<ReadInvoice>;
}

export type Sources = Record<SourceName, Source>;
export const SOURCES = Symbol("SOURCES");

/** The document itself is wrong, so another try would end the same way. The person sees the text. */
export class Refused extends Error {
  constructor(readonly both: Both) {
    super(both.en);
  }
}
/** The document waits for something that is not there now. It uses up no try, and goes on when a person asks for it. */
export class Held extends Error {
  constructor(readonly both: Both) {
    super(both.en);
  }
}
export const refuse = (pl: string, en: string): never => {
  throw new Refused({ pl, en });
};
