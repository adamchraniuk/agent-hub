export const STATES = ["to_check", "approved", "rejected"] as const;
export type InvoiceState = (typeof STATES)[number];

export const SOURCES = ["northdesk", "ksef", "file"] as const;
export type Source = (typeof SOURCES)[number];

/** Why the assistant does not check an Invoice and leaves it out of the sums. */
export const OUT_OF_SCOPE = ["currency", "correction", "advance", "simplified", "rate", "procedure", "gross_prices"] as const;
export type OutOfScope = (typeof OUT_OF_SCOPE)[number];

/** Values that the model did not find. A person has to look at each of them. */
export const UNSURE = ["number", "issuedOn", "soldOn", "dueOn", "seller", "sellerTaxId", "buyer", "buyerTaxId", "currency", "lines", "net", "vat", "gross"] as const;
export type Unsure = (typeof UNSURE)[number];

export type Direction = "sales" | "cost";
export const VAT_RATES = ["23", "8", "5", "0", "exempt"] as const;
export type VatRate = (typeof VAT_RATES)[number];

export interface Party {
  name: string;
  taxId: string;
  address: string;
}

export interface Company extends Party {
  id: string;
}

export interface Office {
  companies: Company[];
  /** YYYY-MM, those with Invoices, from the newest. */
  months: string[];
}

/** What a cost was for. The rule is in api/src/invoices/category.ts. */
export const CATEGORIES = ["rent", "energy", "telecom", "fuel", "software", "waste", "materials", "equipment", "services", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

/** All in whole grosze. */
export interface Sums {
  net: number;
  vat: number;
  gross: number;
}

export interface InvoiceSummary extends Sums {
  id: string;
  companyId: string;
  direction: Direction;
  number: string;
  /** The other side: the buyer of a sales Invoice, the supplier of a cost one. */
  partner: string;
  state: InvoiceState;
  source: Source;
  /** YYYY-MM-DD */
  issuedOn: string;
  /** Null when the document gives none, or when it is in `unsure`. */
  dueOn: string | null;
  /** Known only when the document or a person said so. */
  paidOn: string | null;
  /** Of all its amounts. Only PLN is in scope. */
  currency: string;
  /** Empty for an Invoice that is checked and counted. */
  outOfScope: OutOfScope[];
  /** None for a sales Invoice. */
  category: Category | null;
  /** Read by a model from a PDF or a picture. Only such values may be corrected. */
  byModel: boolean;
  /** A person has corrected or confirmed the values. */
  corrected: boolean;
  /** Empty values that wait for a person. As long as there are any, the Invoice cannot be approved. */
  unsure: Unsure[];
  /** The kinds of its open Findings. */
  attention: FindingKind[];
}

/** Invoices that are in no sum until a person fills in what was not read. */
export interface Waiting {
  waiting: number;
  /** How many of them may be of another month, because their date was not read. Zero when no month was asked for. */
  undated: number;
}

export interface InvoiceList extends Waiting {
  invoices: InvoiceSummary[];
  /** Of the listed Invoices without the rejected ones, those out of scope and those that wait. */
  sums: Record<Direction, Sums>;
}

/** What became of a decision about many Invoices. */
export interface Decided {
  changed: string[];
  skipped: { id: string; number: string; why: "decided" | "findings" | "unsure" }[];
}
/** What became of taking back the decisions about many Invoices. */
export interface Undone {
  changed: string[];
  /** "taken": the Office has a second one with the same seller and number, `other`, that is not rejected. */
  skipped: { id: string; number: string; why: "undecided" | "taken"; other?: string }[];
}

/** What went together with one file. */
export interface Removed {
  invoices: string[];
}

/** One click of a person. After taking a decision back the Invoice is `to_check` again. */
export interface Decision {
  before: InvoiceState;
  after: InvoiceState;
  /** The name of the account at that time. Null for a guest. */
  by: string | null;
  at: string;
}

export interface Line extends Sums {
  name: string;
  quantity: number;
  unit: string;
  /** In grosze as well, but it may have a part of one: 12.17 is 0,1217 zł. */
  unitPrice: number;
  /** In grosze. Only when the document states one that the unit price does not have yet. */
  discount?: number;
  vatRate: VatRate;
}

export interface Invoice extends InvoiceSummary {
  /** Null when the document gives none, or when it is in `unsure`. When none is given, the date of issue stands in for it. */
  soldOn: string | null;
  seller: Party;
  buyer: Party;
  /** None when it is out of scope: then only the original has them. */
  lines: Line[];
  /** Also those closed as fine. */
  findings: Finding[];
  /** The ids of the open ones that would go if it were paid today. */
  ifPaid: string[];
  /** From the first. A decision of the demo data, or from before this history, is not here. */
  decisions: Decision[];
  /** The name of the file from which it was read. */
  original: string | null;
  /** How many pages of the original can be shown as pictures. */
  pages: number;
  /** What the document says besides the values, such as terms of complaints. The agent answers from it. */
  texts: string[];
}

/** What a person may correct. The rest of the Invoice is counted from it. */
export interface Correction extends Sums {
  number: string;
  issuedOn: string;
  soldOn: string | null;
  dueOn: string | null;
  seller: Party;
  buyer: Party;
  currency: string;
  /** Without "currency", which follows from the currency itself. */
  outOfScope: OutOfScope[];
  /** Left out when the Invoice is out of scope. */
  lines: Omit<Line, "gross" | "discount">[];
}

export const FINDING_KINDS = ["duplicate", "sums", "tax_id", "missing", "unpaid"] as const;
export type FindingKind = (typeof FINDING_KINDS)[number];
/** An Invoice with one of these open cannot be approved. A late payment says nothing against the Invoice itself. */
export const STOPS_APPROVAL: readonly FindingKind[] = ["duplicate", "sums", "tax_id"];

interface AnyFinding {
  /** Made from the values it is about, so a Finding with other values is another one. */
  id: string;
  companyId: string;
  /** YYYY-MM, or null when the date of an Invoice that it is about was not read. */
  month: string | null;
  /** The name of the other side. */
  partner: string;
  /** The Invoices it stands at. A missing one has none. */
  invoices: string[];
  /** Closed as fine by a person. */
  closed: { reason: string; at: string } | null;
}
export interface DuplicateFinding extends AnyFinding {
  kind: "duplicate";
  number: string;
  copies: { invoiceId: string; source: Source; issuedOn: string; gross: number; currency: string; state: InvoiceState }[];
}
export interface SumsFinding extends AnyFinding {
  kind: "sums";
  number: string;
  /** What the Invoice states, and what its other values give. With `line` it is about that line, counted from 1, and otherwise about the whole Invoice. `net` of a line comes from its quantity and price, less the discount that the document states for it. */
  parts: { part: keyof Sums; stated: number; counted: number; line?: { at: number; name: string; discount?: number } }[];
}
export interface TaxIdFinding extends AnyFinding {
  kind: "tax_id";
  number: string;
  side: "seller" | "buyer";
  taxId: string;
}
export interface MissingFinding extends AnyFinding {
  kind: "missing";
  month: string;
  /** One from each of the three months before, from the newest. */
  earlier: { invoiceId: string; number: string; issuedOn: string; gross: number; currency: string }[];
}
export interface UnpaidFinding extends AnyFinding {
  kind: "unpaid";
  number: string;
  dueOn: string;
  gross: number;
}
export type Finding = DuplicateFinding | SumsFinding | TaxIdFinding | MissingFinding | UnpaidFinding;

export interface FindingList {
  findings: Finding[];
  /** Of the whole Office, whatever Company and month were asked about. */
  matters: number;
}

/** As in KSeF, for an e-invoice without attachments. */
export const MAX_XML_BYTES = 1_000_000;
/** A PDF or a picture. Next.js passes on at most 10 MB. */
export const MAX_FILE_BYTES = 8_000_000;
/** What the agent takes with a message, as it says to the hub. */
export const TAKES = { kinds: [{ extensions: [".pdf", ".jpg", ".jpeg", ".png", ".webp"], maxBytes: MAX_FILE_BYTES }, { extensions: [".xml"], maxBytes: MAX_XML_BYTES }], atOnce: 10 };

/** "held" needs a model, which is not there. It goes on when a person asks for it. "no_company" was read, but no side of it is a Company of the Office. */
export type ImportState = "waiting" | "reading" | "done" | "failed" | "held" | "no_company";

/** Together with the three of the demo data. */
export const MAX_COMPANIES = 20;
/** Of the name of an added Company. */
export const MAX_NAME = 120;

/** A side of an Invoice that a person may make a Company of the Office. */
export interface NewSide extends Party {
  /** False without a Polish tax number in the document. One that is wrong or was not read can be corrected. */
  canBeAdded: boolean;
}

/** One file, or one document of another Source, on its way to the Office. */
export interface Import {
  id: string;
  source: Source;
  name: string;
  state: ImportState;
  /** Why it failed or is held. */
  error: string | null;
  /** The Office already had this Invoice from this Source, so nothing was added. */
  known: boolean;
  /** Two, when both sides are Companies of the Office. */
  invoices: { id: string; companyId: string; number: string }[];
  /** What was read, as long as it waits for a Company. The number is empty when it was not read. */
  sides: { number: string; seller: NewSide; buyer: NewSide } | null;
}

/** What a person made of one side of an Invoice. */
export interface Joined {
  company: Company;
  /** False when the Office already had a Company with this tax number. */
  isNew: boolean;
  /** Those that waited for this Company. */
  imports: Import[];
}

export interface ImportList {
  /** From the newest. */
  imports: Import[];
}

export interface Imports extends ImportList {
  /** Those from which this person may import. */
  sources: Source[];
}

export interface Imported extends ImportList {
  /** How many of them were not known before. */
  fresh: number;
}

/** What the screen can show, as the names in its address. */
export interface View {
  company?: string;
  month?: string;
  state?: InvoiceState;
  invoice?: string;
  message?: string;
  /** One that waits for a Company. */
  import?: string;
  /** With the tab "queue", the one to begin with. */
  finding?: string;
  tab?: "queue" | "add";
}

/** An Invoice that a sum of the start may hold more than once, until a person rejects one or closes the Finding. */
export type Twice = Pick<InvoiceSummary, "id" | "partner" | "number">;
/** Invoices that the assistant does not check and never counts in its sums, each currency apart. No currency: the amount was not read. */
export interface Outside { currency: string | null; gross: number; invoices: number }
type OnStart = Pick<InvoiceSummary, "id" | "companyId" | "partner" | "number" | "gross">;
export interface DueDay {
  dueOn: string;
  gross: number;
  invoices: OnStart[];
}
/** What the start shows beside the matters. Only cost Invoices are in the payments and in the costs. */
export interface StartSums {
  /** The day in Poland. */
  today: string;
  /** Those without a noted payment. Whether they are paid, nobody knows here. */
  payments: {
    /** From the earliest. Those before `today` are late. */
    days: DueDay[];
    late: number;
    /** The document gives no day of payment. */
    undated: number;
    /** Not here until a person fills in what was not read. */
    waiting: number;
    outside: Outside[];
    twice: Twice[];
  };
  costs: {
    /** YYYY-MM, or null when no month has a cost. */
    month: string | null;
    /** Those with a cost, from the newest. */
    months: string[];
    /** Only those with a cost in this month, from the largest. */
    companies: { id: string; gross: number; categories: { category: Category; gross: number }[] }[];
    gross: number;
    waiting: number;
    outside: Outside[];
    twice: Twice[];
  };
  /** The last ones that came from a file, KSeF or Northdesk, from the newest. */
  added: (OnStart & Pick<InvoiceSummary, "source" | "currency" | "unsure">)[];
}

/** Something that only a person can move on, as the desk of the hub shows it. The texts are ready, so the hub need not know Invoices. */
export interface WaitingThing {
  id: string;
  /** "blocking" is a Finding that stops an approval. */
  kind: "blocking" | "message" | "import" | "finding" | "invoices";
  title: string;
  /** The Company, or empty when it is not known yet. */
  company: string;
  detail: string;
  amount: string;
  /** What the button does. */
  action: string;
  /** How many Invoices, Findings or imports this one row stands for. */
  many: number;
  /** From when it waits, or null when nobody knows. */
  since: string | null;
  view: View;
  /** The one Invoice whose trail can be followed from here. */
  invoice?: string;
  /** The person may close it as fine, with one of these reasons or their own. None are offered where closing opens the way to an approval. */
  fine?: { reasons: string[] };
  /** The Company has been asked about it: when, and the day from which it waits for the person again. */
  answer?: { asked: string; until: string };
  /** Things with the same key can be one row. `name` is what tells this one from the others. */
  alike?: { key: string; name: string; title: string; detail: string; view: View };
  /** The keys of the matters that this row stands for. A draft and an import are none. */
  matters?: string[];
}
export interface WaitingThings {
  things: WaitingThing[];
  /** How many there are to go through one by one. Alike ones are not put together, and a draft does not hide the Findings that it is about. */
  matters: number;
}

/** An answer of the agent as a card, with ready texts, so that the hub can draw it without knowing Invoices. */
export interface InvoicesCard {
  /** The Company and the month. */
  title: string;
  label: string;
  /** Something in it needs a person. */
  attention: boolean;
  /** One with `import` waits for a Company, which a person picks on the screen. */
  rows: { title: string; detail: string; amount: string; tag?: string; invoice?: string; import?: string }[];
  /** The Invoices behind the numbers. */
  basis: { invoice: string; number: string; partner: string; amount: string }[];
  /** What the card leaves out. */
  more: string;
  view: View;
  /** The question as the agent understood it. It comes back with the next message, because the agent remembers no conversation. */
  asked: unknown;
}

/** The same as in `language`, which this folder cannot reach. */
type Both<T = string> = Record<"pl" | "en", T>;

/** One line about a Finding, with ready texts. */
export interface FindingText {
  title: string;
  tag: string;
  detail: string;
  amount: string;
}
/** What a Finding said at that moment. A kept result has this and not the id, which changes with the values. */
export interface SaidFinding {
  said: Both<FindingText>;
  invoice?: string;
}

/** An Invoice as a person who follows a matter sees it. A value that was not read is null, or an empty text. */
export interface FollowedInvoice extends Pick<InvoiceSummary, "id" | "direction" | "state" | "source" | "dueOn" | "paidOn" | "currency"> {
  /** In whose books it is. */
  company: string;
  number: string;
  seller: string;
  buyer: string;
  issuedOn: string | null;
  net: number | null;
  vat: number | null;
  gross: number | null;
  lines: Pick<Line, "name" | "quantity" | "unit" | "unitPrice" | "net">[];
  /** From the oldest. */
  decisions: Decision[];
  /** The open ones. */
  findings: SaidFinding[];
  /** Those of them that would go if it were paid today. */
  ifPaid: SaidFinding[];
  view: View;
}
/** The Invoices of one order of Northdesk: the sale, and the cost when the buyer is a Company of the Office too. Or one Invoice without an order. */
export interface FollowedInvoices {
  order: string | null;
  invoices: FollowedInvoice[];
}

/**
 * One Company in one month. The hub keeps it, so it holds everything that is needed to draw it later. Nothing in it depends on
 * the language of the person or on the moment, or the same month would look like a new version.
 */
export interface MonthReport extends Waiting {
  company: string;
  /** YYYY-MM */
  month: string;
  /** Sales, then costs. The Invoices in no sum are the rejected ones, those out of scope and those with a value that was not read. */
  totals: ({ direction: Direction; invoices: number } & Sums)[];
  /** Of costs, from the largest. */
  categories: ({ name: Both; invoices: number } & Sums)[];
  /** From the lines. When they do not give the sums that stand on the Invoices, one more row has the difference. */
  rates: ({ direction: Direction; name: Both } & Sums)[];
  /** The open ones. */
  findings: SaidFinding[];
  /** All of the month, from the newest, and those that may be of it, because their date was not read. A value that was not read is null or empty. */
  invoices: { id: string; number: string; partner: string; direction: Direction; issuedOn: string | null; gross: number | null; currency: string; counted: boolean; about: Both }[];
  /** How many are rejected or out of scope. */
  uncounted: number;
  view: View;
  /** Comes back with the next message, as in InvoicesCard. */
  asked: unknown;
}

export const MAX_SUBJECT = 200;
export const MAX_BODY = 5000;

/** A letter to a Company about its Findings: a draft of the agent, the same after an edit, or sent. Each of these states is a version of one Artifact. */
export interface CompanyMessage {
  company: string;
  /** A made-up address. */
  to: string;
  /** Of the letter. */
  language: "pl" | "en";
  subject: string;
  /** Plain text. */
  body: string;
  /** The Findings of the draft, as they were then. */
  about: SaidFinding[];
  /** A person has changed the words of the agent. */
  edited: boolean;
  /** When a person clicked to send it. The sending is simulated. */
  sentAt: string | null;
  view: View;
  /** Comes back with the next message, as in InvoicesCard. */
  asked: unknown;
}
export interface OpenMessage extends Made<CompanyMessage> {
  /** Goes back with an edit and with the click to send, so that nobody changes or sends a text that they did not see. */
  revision: number;
}
export interface MessageList {
  /** From the one changed last. */
  messages: ({ id: string; companyId: string; month: string | null } & Pick<CompanyMessage, "subject" | "edited" | "sentAt">)[];
}

/** The cards that the hub keeps as Artifacts. */
export const MADE_KINDS = ["monthReport", "companyMessage"] as const;
export type MadeKind = (typeof MADE_KINDS)[number];
/** A lasting result. The same key always leads to the same one, with the content of now. */
export interface Made<Content = unknown> {
  kind: MadeKind;
  key: string;
  /** In the language of the person. */
  name: string;
  content: Content;
}
