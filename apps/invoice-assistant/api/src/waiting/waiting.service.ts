import { isDeepStrictEqual } from "node:util";
import { Inject, Injectable } from "@nestjs/common";
import type { Database } from "database";
import { localeOf, say, spoken } from "language";
import { casesOf } from "../../../shared/cases.ts";
import { formatsIn } from "../../../shared/formats.ts";
import { findingName } from "../../../shared/words.ts";
import { type Finding, type FindingKind, type InvoiceSummary, type SaidFinding, STOPS_APPROVAL, type WaitingThing, type WaitingThings } from "../../../shared/types.ts";
import { polishDay } from "../core/polishDay.ts";
import { Originals } from "../core/originals.ts";
import { type Clock, CLOCK, DATABASE } from "../core/tokens.ts";
import { aboutOf, findingRow, openOf, saidFinding } from "../findings/findingRow.ts";
import { FindingsService } from "../findings/findings.service.ts";
import type { ReadInvoice } from "../imports/source.ts";
import { InvoicesService } from "../invoices/invoices.service.ts";
import { monthOf } from "../invoices/unread.ts";

/** More imports than this stand in one row. */
const APART = 3;
/** So long a Company has for an answer. Then the Finding waits for the person again. */
const ANSWER_DAYS = 7;
interface Draft { id: string; companyId: string; month: string | null; subject: string; about: SaidFinding[]; at: string }
interface Sent { about: SaidFinding[]; at: string }
interface Homeless { id: string; name: string; read: ReadInvoice | null }

function grouped<Item>(items: Item[], keyOf: (item: Item) => string): Item[][] {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups.values()];
}
const earliest = (days: string[]) => days.reduce<string | null>((first, day) => (first === null || day < first ? day : first), null);

const after = (day: string, days: number) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * What waits for a person in the Office. It only reads, and it never opens an Office: the demo data of somebody
 * who has not come to the Invoices yet is not work that waits for them.
 */
@Injectable()
export class WaitingService {
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CLOCK) private readonly clock: Clock, private readonly invoices: InvoicesService, private readonly findings: FindingsService, private readonly originals: Originals) {}

  async all(owner: string): Promise<WaitingThings> {
    const safe = await this.originals.safeOrNull();
    return this.db.together(async (on) => {
      const companies = await on.all<{ id: string; name: string }>("SELECT id, name FROM companies WHERE owner = $1", [owner]);
      if (!companies.length) return { things: [], matters: 0 };
      const invoices = await this.invoices.listed(on, owner, {});
      const findings = await this.findings.all(on, owner);
      const open = openOf(invoices, findings);
      const drafts = await on.all<Draft>(`SELECT id, company_id AS "companyId", month, subject, about, changed_at AS at FROM messages WHERE owner = $1 AND sent_at IS NULL ORDER BY changed_at, position`, [owner]);
      const sent = await on.all<Sent>("SELECT about, sent_at AS at FROM messages WHERE owner = $1 AND sent_at > $2 ORDER BY sent_at", [owner, new Date(this.clock().getTime() - (ANSWER_DAYS + 1) * 86_400_000).toISOString()]);
      const homeless = (await on.all<Omit<Homeless, "read"> & { read: Buffer }>("SELECT id, name, read FROM imports WHERE owner = $1 AND state = 'no_company' ORDER BY position", [owner])).map((one): Homeless => ({ ...one, read: safe && safe.openRead(one.id, one.read) }));
      const names = new Map(companies.map(({ id, name }) => [id, name]));
      const nameOf = (id: string) => names.get(id) ?? "";
      const said = drafts.length || sent.length ? open.map((finding) => ({ finding, words: saidFinding(finding, invoices) })) : [];
      const namedIn = (about: SaidFinding[]) => said.filter(({ words }) => about.some((one) => isDeepStrictEqual(one, words))).map(({ finding }) => finding);
      const written = drafts.map((draft) => ({ draft, findings: namedIn(draft.about) }));
      const told = new Set(written.flatMap(({ findings }) => findings));
      const today = polishDay(this.clock());
      const asked = new Map(sent.flatMap(({ about, at }) => {
        const answer = { asked: new Date(at).toISOString(), until: after(polishDay(new Date(at)), ANSWER_DAYS) };
        return today < answer.until ? namedIn(about).map((finding): [Finding, typeof answer] => [finding, answer]) : [];
      }));
      return { matters: casesOf(invoices, findings).length, things: [...ofFindings(open.filter((one) => !told.has(one)), invoices, nameOf, asked), ...written.map(({ draft, findings }) => ofDraft(draft, findings, nameOf)), ...ofImports(homeless), ...ofInvoices(invoices, open, nameOf)] };
    }, { readOnly: true });
  }
}

const monthName = (month: string | null) => (month ? formatsIn(localeOf(spoken())).month(month) : say("bez odczytanej daty", "without a date that was read"));
const inQueue = (company: string, month: string | null) => ({ company, ...(month && { month }), tab: "queue" as const });
const oneByOne = () => say("Przejrzyj po kolei", "Go one by one");

/** Ready reasons. None for a Finding that stops an approval: the person says it in their own words. */
const reasonsFor = (kind: FindingKind): string[] => {
  if (kind === "missing") return [say("W tym miesiącu nie było faktury", "There was no invoice this month"), say("Umowa z tą firmą się skończyła", "The contract with this company has ended")];
  if (kind === "unpaid") return [say("Zapłacona, czeka na wyciąg z banku", "Paid, waits for the bank statement"), say("Ustalony jest późniejszy termin", "A later date is agreed"), say("Rozliczona z inną fakturą", "Settled with another invoice")];
  return [];
};

function ofFindings(findings: Finding[], invoices: InvoiceSummary[], nameOf: (id: string) => string, asked: Map<Finding, NonNullable<WaitingThing["answer"]>>): WaitingThing[] {
  const sinceOf = (one: Finding) => (one.kind === "unpaid" ? one.dueOn : one.kind === "missing" ? `${one.month}-01` : monthOf(aboutOf(invoices, one)) ? aboutOf(invoices, one).issuedOn : null);
  return findings.map((one) => {
    const { id, companyId, month } = one;
    const { title, tag, detail, amount } = findingRow(one, invoices);
    const [invoice] = one.invoices;
    const answer = asked.get(one);
    return {
      id, kind: STOPS_APPROVAL.includes(one.kind) ? "blocking" : "finding", company: nameOf(companyId), title: `${tag}: ${title}`, detail, amount, many: 1, since: sinceOf(one), action: say("Sprawdź uwagę", "Check the finding"),
      view: { company: companyId, ...(month && { month }), ...(invoice ? { invoice } : { finding: id }) }, ...(invoice && { invoice }),
      matters: one.invoices.length ? one.invoices : [id], fine: { reasons: reasonsFor(one.kind) }, ...(answer && { answer }),
      alike: { key: `${one.kind} ${companyId} ${month}`, name: title, title: findingName(say)[one.kind], detail: monthName(month), view: { ...inQueue(companyId, month), finding: id } },
    };
  });
}

function ofDraft({ id, companyId, month, subject, at }: Draft, findings: Finding[], nameOf: (id: string) => string): WaitingThing {
  const [invoice, ...others] = new Set(findings.flatMap((one) => one.invoices));
  return {
    id, kind: "message", title: say("Niewysłana wiadomość", "A message that is not sent"), company: nameOf(companyId), detail: subject, amount: "", many: 1, since: new Date(at).toISOString(),
    action: say("Otwórz szkic", "Open the draft"), view: { company: companyId, ...(month && { month }), message: id }, ...(invoice && !others.length && { invoice }),
  };
}

function ofImports(imports: Homeless[]): WaitingThing[] {
  const row = { kind: "import" as const, company: "", amount: "", since: null };
  if (imports.length > APART) {
    return [{ ...row, id: "imports", title: say(`Importy bez firmy: ${imports.length}`, `Imports without a company: ${imports.length}`), detail: say("Nie wiadomo, do której firmy należą te faktury.", "It is not known to which company these invoices belong."), many: imports.length, action: say("Otwórz importy", "Open the imports"), view: { tab: "add" } }];
  }
  return imports.map(({ id, name, read }) => ({ ...row, id, title: say("Import czeka na wybór firmy", "An import waits for the choice of a company"), detail: [read?.number, name].filter(Boolean).join(" · "), many: 1, action: say("Wybierz firmę", "Choose the company"), view: { import: id } }));
}

/** One with an open Finding already waits because of that Finding, or of the draft about it. */
function ofInvoices(invoices: InvoiceSummary[], open: Finding[], nameOf: (id: string) => string): WaitingThing[] {
  const found = new Set(open.flatMap((one) => one.invoices));
  const waiting = invoices.filter(({ id, state }) => state === "to_check" && !found.has(id));
  return grouped(waiting, (one) => JSON.stringify([one.companyId, monthOf(one)])).map((group) => {
    const { companyId } = group[0]!;
    const month = monthOf(group[0]!) || null;
    return {
      id: `invoices-${companyId}-${month}`, kind: "invoices", title: say(`Faktury do sprawdzenia: ${group.length}`, `Invoices to check: ${group.length}`), company: nameOf(companyId), detail: monthName(month), amount: "",
      many: group.length, matters: group.map(({ id }) => id), since: month && earliest(group.map(({ issuedOn }) => issuedOn)), action: oneByOne(), view: inQueue(companyId, month),
    };
  });
}
