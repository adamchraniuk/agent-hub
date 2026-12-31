import { isDeepStrictEqual } from "node:util";
import { Inject, Injectable } from "@nestjs/common";
import type { Database } from "database";
import { localeOf, say, spoken } from "language";
import { formatsIn } from "../../../shared/formats.ts";
import { type Finding, type InvoiceSummary, type SaidFinding, STOPS_APPROVAL, type WaitingThing, type WaitingThings } from "../../../shared/types.ts";
import { DATABASE } from "../core/tokens.ts";
import { aboutOf, findingRow, openOf, saidFinding } from "../findings/findingRow.ts";
import { FindingsService } from "../findings/findings.service.ts";
import type { ReadInvoice } from "../imports/source.ts";
import { InvoicesService } from "../invoices/invoices.service.ts";
import { monthOf } from "../invoices/unread.ts";

/** More of one kind than this stand in one row. */
const APART = 3;
interface Draft { id: string; companyId: string; month: string | null; subject: string; about: SaidFinding[]; at: string }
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

/**
 * What waits for a person in the Office. It only reads, and it never opens an Office: the demo data of somebody
 * who has not come to the Invoices yet is not work that waits for them.
 */
@Injectable()
export class WaitingService {
  constructor(@Inject(DATABASE) private readonly db: Database, private readonly invoices: InvoicesService, private readonly findings: FindingsService) {}

  all(owner: string): Promise<WaitingThings> {
    return this.db.together(async (on) => {
      const companies = await on.all<{ id: string; name: string }>("SELECT id, name FROM companies WHERE owner = $1", [owner]);
      if (!companies.length) return { things: [] };
      const invoices = await this.invoices.listed(on, owner, {});
      const open = openOf(invoices, await this.findings.all(on, owner));
      const drafts = await on.all<Draft>(`SELECT id, company_id AS "companyId", month, subject, about, changed_at AS at FROM messages WHERE owner = $1 AND sent_at IS NULL ORDER BY changed_at, position`, [owner]);
      const homeless = await on.all<Homeless>("SELECT id, name, read FROM imports WHERE owner = $1 AND state = 'no_company' ORDER BY position", [owner]);
      const names = new Map(companies.map(({ id, name }) => [id, name]));
      const nameOf = (id: string) => names.get(id) ?? "";
      const said = drafts.length ? open.map((finding) => ({ finding, words: saidFinding(finding, invoices) })) : [];
      const written = drafts.map((draft) => ({ draft, findings: said.filter(({ words }) => draft.about.some((one) => isDeepStrictEqual(one, words))).map(({ finding }) => finding) }));
      const told = new Set(written.flatMap(({ findings }) => findings));
      return { things: [...ofFindings(open.filter((one) => !told.has(one)), invoices, nameOf), ...written.map(({ draft, findings }) => ofDraft(draft, findings, nameOf)), ...ofImports(homeless), ...ofInvoices(invoices, open, nameOf)] };
    }, { readOnly: true });
  }
}

const monthName = (month: string | null) => (month ? formatsIn(localeOf(spoken())).month(month) : say("bez odczytanej daty", "without a date that was read"));
const inQueue = (company: string, month: string | null) => ({ company, ...(month && { month }), tab: "queue" as const });
const oneByOne = () => say("Przejrzyj po kolei", "Go one by one");

function ofFindings(findings: Finding[], invoices: InvoiceSummary[], nameOf: (id: string) => string): WaitingThing[] {
  const kindOf = (one: Finding) => (STOPS_APPROVAL.includes(one.kind) ? "blocking" as const : "finding" as const);
  const sinceOf = (one: Finding) => (one.kind === "unpaid" ? one.dueOn : one.kind === "missing" ? `${one.month}-01` : monthOf(aboutOf(invoices, one)) ? aboutOf(invoices, one).issuedOn : null);
  return grouped(findings, (one) => JSON.stringify([kindOf(one), one.companyId, one.month])).flatMap((group): WaitingThing[] => {
    const { companyId, month } = group[0]!;
    const kind = kindOf(group[0]!);
    const company = nameOf(companyId);
    if (group.length > APART) {
      return [{
        id: `${kind}-${companyId}-${month}`, kind, company, amount: "", many: group.length, action: oneByOne(), view: inQueue(companyId, month),
        title: kind === "blocking" ? say(`Uwagi, które blokują zatwierdzenie: ${group.length}`, `Findings that stop an approval: ${group.length}`) : say(`Uwagi do wyjaśnienia: ${group.length}`, `Findings to clear up: ${group.length}`),
        detail: monthName(month), since: earliest(group.flatMap((one) => sinceOf(one) ?? [])),
      }];
    }
    return group.map((one) => {
      const { title, tag, detail, amount } = findingRow(one, invoices);
      const [invoice] = one.invoices;
      return {
        id: one.id, kind, company, title: `${tag}: ${title}`, detail, amount, many: 1, since: sinceOf(one), action: say("Sprawdź uwagę", "Check the finding"),
        view: { company: companyId, ...(month && { month }), ...(invoice ? { invoice } : { finding: one.id }) }, ...(invoice && { invoice }),
      };
    });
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
      many: group.length, since: month && earliest(group.map(({ issuedOn }) => issuedOn)), action: oneByOne(), view: inQueue(companyId, month),
    };
  });
}
