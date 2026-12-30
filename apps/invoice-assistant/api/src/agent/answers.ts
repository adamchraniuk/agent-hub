import { inSpoken, localeOf, say, spoken } from "language";
import { formatsIn } from "../../../shared/formats.ts";
import { type Company, type Direction, type Finding, FINDING_KINDS, type Invoice, type InvoicesCard, type InvoiceSummary, type Made, type MonthReport, type Office, type Sums, type View } from "../../../shared/types.ts";
import { categoryName, directionName, findingName, numberName, outOfScopeName, sourceName, stateName, unsureName } from "../../../shared/words.ts";
import { shifted } from "../findings/find.ts";
import { findingRow } from "../findings/findingRow.ts";
import { isCounted, sumsOf } from "../invoices/sums.ts";
import type { Question, Wanted } from "./question.ts";
import type { Sheet } from "./sheet.ts";

/** What the agent may read. It has no other way to the data, so it can change nothing. */
export interface Books {
  office: Office;
  invoices: InvoiceSummary[];
  findings: Finding[];
  open: (id: string) => Promise<Invoice>;
  /** Null when the month has nothing to report. */
  report: (companyId: string, month: string) => Promise<Made<MonthReport> | null>;
  /** YYYY-MM-DD */
  today: string;
}

export type Card = Omit<InvoicesCard, "asked">;
export interface Answer {
  /** What code says by itself. For the model it is the facts, and for the person the answer when the model's words are refused. Called in the language of the message. */
  tell: (sheet: Sheet) => string;
  /** Called in the language of the screen. */
  card?: () => Card;
  /** A lasting result. It is the card of the answer, and an Artifact in the hub. */
  made?: Made;
  /** The words of the code are the answer, and no model writes another one. */
  fixed?: true;
}
type Answering = (question: Question, books: Books) => Answer | Promise<Answer>;

const MAX_ROWS = 12;
const MAX_NAMED = 12;
const formats = () => formatsIn(localeOf(spoken()));
const same = (text: string) => text.normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
const companyOf = ({ company }: Question, { office }: Books): Company | undefined => office.companies.find(({ name }) => name === company);

interface Scope {
  company?: Company;
  month: string | null;
}
const scopeOf = (question: Question, books: Books): Scope => ({ company: companyOf(question, books), month: question.month });
const isIn = ({ company, month }: Scope) => (one: { companyId: string }, of: string) => (!company || one.companyId === company.id) && (!month || of === month);
const titleOf = ({ company, month }: Scope) => [company?.name ?? say("Wszystkie firmy", "All companies"), month && formats().month(month)].filter(Boolean).join(" · ");
const viewOf = ({ company, month }: Scope): View => ({ ...(company && { company: company.id }), ...(month && { month }) });
const told = (sheet: Sheet, { company, month }: Scope) => `${company ? sheet.name(company.name) : say("Wszystkie firmy", "All companies")}, ${month ? sheet.month(month) : say("wszystkie miesiące", "all months")}`;
const nameOf = (books: Books, id: string) => books.office.companies.find((one) => one.id === id)?.name ?? "";
const heading = (direction: Direction) => (direction === "sales" ? say("Sprzedaż", "Sales") : say("Koszty", "Costs"));
const others = (left: number) => (left > 0 ? say(`Pozostałe: ${left}. Wszystkie są w panelu.`, `Others: ${left}. All of them are in the panel.`) : "");

function findingLine(sheet: Sheet, one: Finding): string {
  const from = sheet.name(one.partner);
  const at = "number" in one ? ` ${sheet.name(numberName(say, one))}` : "";
  switch (one.kind) {
    case "duplicate":
      return `${from},${at}: ${say("ta sama faktura jest", "the same invoice is there")} ${sheet.count(one.copies.length)} ${say("razy, źródła", "times, sources")}: ${one.copies.map(({ source }) => sourceName(say)[source]).join(", ")}. ${say("Kwota brutto", "Gross amount")}: ${sheet.money(one.copies[0]!.gross, one.copies[0]!.currency)}. ${say("Jedną z nich trzeba odrzucić.", "One of them has to be rejected.")}`;
    case "sums": {
      const names: Record<keyof Sums, string> = { net: say("netto", "net"), vat: "VAT", gross: say("brutto", "gross") };
      return `${from},${at}: ${one.parts.map(({ part, stated, counted }) => `${names[part]} ${say("na fakturze", "on the invoice")} ${sheet.money(stated)}, ${say("a powinno być", "and it should be")} ${sheet.money(counted)}`).join("; ")}.`;
    }
    case "tax_id":
      return `${from},${at}: ${one.side === "seller" ? say("NIP sprzedawcy", "the seller's tax number") : say("NIP nabywcy", "the buyer's tax number")} ${sheet.name(one.taxId)} ${say("ma złą cyfrę kontrolną. Trzeba poprosić o poprawioną fakturę.", "has a wrong check digit. A corrected invoice is needed.")}`;
    case "missing": {
      const [last] = one.earlier;
      return `${from}: ${say("nie ma faktury za", "there is no invoice for")} ${sheet.month(one.month)}, ${say("a przychodziła co miesiąc", "and it came every month")}. ${say("Ostatnia", "The last one")}: ${sheet.name(numberName(say, last!))} ${say("z dnia", "of")} ${sheet.day(last!.issuedOn)}, ${sheet.money(last!.gross, last!.currency)}.`;
    }
    case "unpaid":
      return `${from},${at}: ${say("nie jest oznaczona jako zapłacona, termin minął", "is not marked as paid, it was due on")} ${sheet.day(one.dueOn)}, ${say("do zapłaty", "to pay")} ${sheet.money(one.gross)}.`;
  }
}

const findings: Answering = (question, books) => {
  const scope = scopeOf(question, books);
  const inScope = isIn(scope);
  const open = books.findings.filter((one) => !one.closed && inScope(one, one.month) && (!question.partner || one.partner === question.partner));
  return {
    tell: (sheet) => {
      const kinds = FINDING_KINDS.map((kind) => ({ kind, found: open.filter((one) => one.kind === kind) }));
      for (const { found } of kinds) sheet.count(found.length);
      return [
        `${told(sheet, scope)}. ${say("Do wyjaśnienia", "To look into")}: ${sheet.count(open.length)}. ${say("Brakujące faktury", "Missing invoices")}: ${sheet.count(kinds.find(({ kind }) => kind === "missing")!.found.length)}.`,
        ...open.slice(0, MAX_ROWS).map((one) => `- **${findingName(say)[one.kind]}**${scope.company ? "" : ` (${sheet.name(nameOf(books, one.companyId))}, ${sheet.month(one.month)})`}: ${findingLine(sheet, one)}`),
        open.length > MAX_ROWS && `${say("Pozostałe są w panelu", "The others are in the panel")}: ${sheet.count(open.length - MAX_ROWS)}.`,
      ].filter(Boolean).join("\n");
    },
    card: () => ({
      title: titleOf(scope), label: open.length ? `${say("Do wyjaśnienia", "To look into")}: ${open.length}` : say("Nic do wyjaśnienia", "Nothing to look into"), attention: open.length > 0,
      rows: open.slice(0, MAX_ROWS).map(findingRow), basis: [], more: others(open.length - MAX_ROWS), view: viewOf(scope),
    }),
  };
};

const basisOf = (invoices: InvoiceSummary[]): Card["basis"] => invoices.map(({ id, number, partner, gross, currency }) => ({ invoice: id, number: numberName(say, { number }), partner, amount: formats().money(gross, currency) }));

const sums: Answering = (question, books) => {
  const { by, category, partner } = question;
  const scope = scopeOf(question, by === "month" ? { ...books } : books);
  if (by === "month") scope.month = null;
  const directions: Direction[] = question.direction ? [question.direction] : by === "category" || category ? ["cost"] : partner ? ["sales", "cost"] : by === "partner" ? ["cost"] : ["sales", "cost"];
  const inScope = isIn(scope);
  const all = books.invoices.filter((one) => inScope(one, one.issuedOn.slice(0, 7)) && directions.includes(one.direction) && (!category || one.category === category) && (!partner || one.partner === partner));
  const counted = all.filter(isCounted);
  const unsure = counted.filter((one) => one.unsure.length > 0);
  const totals = directions.map((direction) => ({ direction, sums: sumsOf(counted, direction), many: counted.filter((one) => one.direction === direction).length }));
  const keyOf = (one: InvoiceSummary) => (by === "category" ? (one.category ?? "other") : by === "partner" ? one.partner : one.issuedOn.slice(0, 7));
  const groups = by ? directions.flatMap((direction) => {
    const mine = counted.filter((one) => one.direction === direction);
    return [...new Set(mine.map(keyOf))].map((key) => {
      const invoices = mine.filter((one) => keyOf(one) === key);
      return { direction, key, invoices, sums: sumsOf(invoices, direction) };
    }).sort((a, b) => (by === "month" ? b.key.localeCompare(a.key) : b.sums.gross - a.sums.gross));
  }) : [];
  const shown = groups.slice(0, MAX_ROWS);
  const about = [category && categoryName(say)[category].toLowerCase(), partner].filter(Boolean).join(", ");
  const groupName = (key: string, month: (iso: string) => string, name: (text: string) => string) => (by === "category" ? categoryName(say)[key as InvoiceSummary["category"] & string] : by === "month" ? month(key) : name(key));
  return {
    tell: (sheet) => {
      const of = [category && categoryName(say)[category], partner && sheet.name(partner)].filter(Boolean).join(", ");
      return [
        `${told(sheet, scope)}${of && `. ${say("Tylko", "Only")}: ${of}`}.`,
        ...totals.map(({ direction, sums, many }) => `${heading(direction)}: **${sheet.money(sums.gross)}** ${say("brutto", "gross")}, ${sheet.money(sums.net)} ${say("netto", "net")}, VAT ${sheet.money(sums.vat)}. ${say("Liczba faktur", "Invoices")}: ${sheet.count(many)}.`),
        ...shown.map(({ direction, key, sums, invoices }) => `- ${directions.length > 1 ? `${heading(direction)}, ` : ""}**${groupName(key, (iso) => sheet.month(iso), (text) => sheet.name(text))}**: ${sheet.money(sums.gross)} ${say("brutto", "gross")}, ${sheet.money(sums.net)} ${say("netto", "net")}, ${say("liczba faktur", "invoices")}: ${sheet.count(invoices.length)}`),
        groups.length > shown.length && `${say("Pozostałe grupy", "Other groups")}: ${sheet.count(groups.length - shown.length)}.`,
        counted.length > 0 && counted.length <= MAX_NAMED && `${say("Na podstawie faktur", "Based on the invoices")}: ${counted.map((one) => `${sheet.name(numberName(say, one))} (${sheet.name(one.partner)}, ${sheet.money(one.gross)})`).join("; ")}.`,
        unsure.length > 0 && `${say("Faktury z nieodczytanymi wartościami, przez które suma może być za mała", "Invoices with values that were not read, so the sum may be too low")}: ${sheet.count(unsure.length)}.`,
        all.length > counted.length && `${say("Bez odrzuconych i poza zakresem, których jest", "Without the rejected ones and those out of scope, which are")}: ${sheet.count(all.length - counted.length)}.`,
      ].filter(Boolean).join("\n");
    },
    card: () => {
      const { money, month } = formats();
      const count = (many: number) => `${say("liczba faktur", "invoices")}: ${many}`;
      const label = by === "category" ? say("według kategorii", "by category") : by === "partner" ? (directions[0] === "sales" ? say("według nabywcy", "by buyer") : say("według dostawcy", "by supplier")) : by === "month" ? say("według miesiąca", "by month") : say("razem brutto", "gross total");
      return {
        title: titleOf(scope), attention: false, label: `${directions.map(heading).join(say(" i ", " and "))} ${label}${about && `: ${about}`}`,
        rows: [
          ...shown.map(({ direction, key, sums, invoices }) => ({ title: groupName(key, month, (text) => text), detail: directions.length > 1 ? `${directionName(say)[direction]} · ${count(invoices.length)}` : count(invoices.length), amount: money(sums.gross), ...(invoices.length === 1 && { invoice: invoices[0]!.id }) })),
          ...totals.map(({ direction, sums, many }) => ({ title: directions.length > 1 ? heading(direction) : say("Razem", "Total"), detail: `${say("netto", "net")} ${money(sums.net)} · ${count(many)}`, amount: money(sums.gross) })),
        ],
        basis: basisOf(counted.slice(0, MAX_ROWS * 2)), more: others(counted.length - MAX_ROWS * 2), view: viewOf(scope),
      };
    },
  };
};

const invoices: Answering = async (question, books) => {
  const { number, partner, direction, category, state } = question;
  const wanted = number && same(number);
  // A number leads to its Invoice also when the talk was about another Company or month.
  const scope: Scope = wanted ? { month: null } : scopeOf(question, books);
  const inScope = isIn(scope);
  const all = books.invoices.filter((one) => inScope(one, one.issuedOn.slice(0, 7)) && (!wanted || same(one.number) === wanted) && (!partner || one.partner === partner) && (!direction || one.direction === direction) && (!category || one.category === category) && (!state || one.state === state));
  const shown = all.slice(0, MAX_ROWS);
  const only = all.length === 1 ? await books.open(all[0]!.id) : null;
  const at: Scope = only ? { company: books.office.companies.find(({ id }) => id === only.companyId), month: only.issuedOn.slice(0, 7) } : scope;
  return {
    tell: (sheet) => [
      `${told(sheet, at)}. ${say("Znalezione faktury", "Invoices found")}: ${sheet.count(all.length)}.`,
      wanted && !all.length && say("W biurze nie ma faktury o takim numerze.", "The office has no invoice with this number."),
      ...shown.map((one) => `- **${sheet.name(numberName(say, one))}**, ${directionName(say)[one.direction]}, ${sheet.name(one.partner)}, ${say("z dnia", "of")} ${sheet.day(one.issuedOn)}: ${sheet.money(one.gross, one.currency)} ${say("brutto", "gross")}, ${sheet.money(one.net, one.currency)} ${say("netto", "net")}, VAT ${sheet.money(one.vat, one.currency)}. ${[
        `${say("Stan", "State")}: ${stateName(say)[one.state]}`, `${say("źródło", "source")}: ${sourceName(say)[one.source]}`,
        one.direction === "cost" && (one.paidOn ? `${say("zapłacona", "paid on")} ${sheet.day(one.paidOn)}` : say("nie jest oznaczona jako zapłacona", "is not marked as paid")),
        one.dueOn && `${say("termin", "due")} ${sheet.day(one.dueOn)}`,
        one.unsure.length > 0 && `${say("model nie odczytał, więc brakuje", "the model could not read it, so it is missing")}: ${one.unsure.map((name) => unsureName(say)[name]).join(", ")}`,
        one.outOfScope.length > 0 && `${say("poza zakresem", "out of scope")}: ${one.outOfScope.map((why) => outOfScopeName(say)[why]).join(", ")}`,
        one.attention.length > 0 && `${say("do wyjaśnienia", "to look into")}: ${one.attention.map((kind) => findingName(say)[kind]).join(", ")}`,
      ].filter(Boolean).join(", ")}.`),
      ...(only?.lines.slice(0, MAX_ROWS).map((line) => `- ${say("pozycja", "line")}: ${sheet.name(line.name)}, ${sheet.money(line.net)} ${say("netto", "net")}, ${sheet.money(line.gross)} ${say("brutto", "gross")}`) ?? []),
      ...(only?.findings.filter(({ closed }) => !closed).map((one) => `- **${findingName(say)[one.kind]}**: ${findingLine(sheet, one)}`) ?? []),
      all.length > shown.length && `${say("Pozostałe są w panelu", "The others are in the panel")}: ${sheet.count(all.length - shown.length)}.`,
    ].filter(Boolean).join("\n"),
    card: () => ({
      title: titleOf(at), label: `${say("Faktury", "Invoices")}: ${all.length}`, attention: shown.some((one) => one.attention.length > 0),
      rows: shown.map((one) => ({ title: one.partner, detail: `${numberName(say, one)} · ${formats().day(one.issuedOn)} · ${stateName(say)[one.state]}`, amount: formats().money(one.gross, one.currency), invoice: one.id, ...(one.attention[0] && { tag: findingName(say)[one.attention[0]] }) })),
      basis: [], more: others(all.length - shown.length), view: { ...viewOf(at), ...(state && { state }), ...(only && { invoice: only.id }) },
    }),
  };
};

const report: Answering = async (question, books) => {
  const company = companyOf(question, books);
  // The card brings the question back, so that the next message may be only the name of a Company.
  if (!company) return { fixed: true, tell: () => `${say("Dla której firmy przygotować raport? W biurze są", "For which company should I prepare the report? In the office are")}: ${books.office.companies.map(({ name }) => name).join(", ")}.`, card: (await findings(question, books)).card };
  const scope = { company, month: question.month ?? shifted(books.today.slice(0, 7), -1) };
  const made = await books.report(company.id, scope.month);
  if (!made) return { fixed: true, tell: (sheet) => `${told(sheet, scope)}. ${say("Ta firma nie ma faktur z tego miesiąca, więc nie ma też raportu.", "This company has no invoices of this month, so there is no report either.")}`, card: (await findings({ ...question, month: scope.month }, books)).card };
  const { totals, categories, unread, uncounted } = made.content;
  const inScope = isIn(scope);
  const open = books.findings.filter((one) => !one.closed && inScope(one, one.month));
  const inState = (state: Invoice["state"]) => books.invoices.filter((one) => inScope(one, one.issuedOn.slice(0, 7)) && one.state === state).length;
  return {
    made,
    tell: (sheet) => [
      `${told(sheet, scope)}. ${say("Raport jest na karcie.", "The report is on the card.")}`,
      !question.month && say("Nie było podanego miesiąca, więc raport jest za poprzedni.", "No month was given, so the report is of the last one."),
      ...totals.map(({ direction, net, vat, gross, invoices }) => `${heading(direction)}: **${sheet.money(gross)}** ${say("brutto", "gross")}, ${sheet.money(net)} ${say("netto", "net")}, VAT ${sheet.money(vat)}. ${say("Liczba faktur", "Invoices")}: ${sheet.count(invoices)}.`),
      categories.length > 0 && `${say("Największa kategoria kosztów", "The largest category of costs")}: ${inSpoken(categories[0]!.name)}, ${sheet.money(categories[0]!.gross)} ${say("brutto", "gross")}.`,
      `${say("Zatwierdzone", "Approved")}: ${sheet.count(inState("approved"))}, ${say("do sprawdzenia", "to check")}: ${sheet.count(inState("to_check"))}, ${say("odrzucone", "rejected")}: ${sheet.count(inState("rejected"))}.`,
      `${say("Do wyjaśnienia", "To look into")}: ${sheet.count(open.length)}.`,
      ...open.slice(0, MAX_ROWS).map((one) => `- **${findingName(say)[one.kind]}**: ${findingLine(sheet, one)}`),
      unread > 0 && `${say("Faktury z nieodczytanymi wartościami, przez które sumy mogą być za małe", "Invoices with values that were not read, so the sums may be too low")}: ${sheet.count(unread)}.`,
      uncounted > 0 && `${say("Bez odrzuconych i poza zakresem, których jest", "Without the rejected ones and those out of scope, which are")}: ${sheet.count(uncounted)}.`,
    ].filter(Boolean).join("\n"),
  };
};

const decision: Answering = async (question, books) => ({
  fixed: true,
  tell: () => say(
    "Tego nie robię. Zatwierdzanie, odrzucanie, poprawianie, usuwanie i wysyłanie należy do Ciebie. Otwieram faktury w panelu: tam obejrzysz je i zdecydujesz.",
    "I do not do that. Approving, rejecting, correcting, deleting and sending are up to you. I open the invoices in the panel, where you can look at them and decide.",
  ),
  card: (await invoices({ ...question, state: question.number ? null : "to_check" }, books)).card,
});

/** An answer for each thing that a person may want. A new ability, such as a message, is a new entry. */
export const ANSWERS: Record<Wanted, Answering> = {
  findings, sums, invoices, report, decision,
  tax: () => ({ fixed: true, tell: () => say("Nie doradzam w sprawach podatków. Taką decyzję podejmuje księgowy albo doradca podatkowy. Mogę za to pokazać kwoty, brakujące faktury i to, co wymaga wyjaśnienia.", "I give no tax advice. An accountant or a tax adviser decides about that. What I can show are the amounts, the missing invoices and what has to be looked into.") }),
  other: () => ({ fixed: true, tell: () => say("Odpowiadam na pytania o faktury firm z Twojego biura: czego brakuje, co wymaga wyjaśnienia, jakie są koszty i sprzedaż według kategorii, dostawcy albo miesiąca. Przygotuję też raport miesiąca. Napisz na przykład: „Czego brakuje w Kwarcowej Piekarni w zeszłym miesiącu?”", "I answer questions about the invoices of the companies in your office: what is missing, what has to be looked into, and the costs and sales by category, supplier or month. I also prepare a report of a month. For example: “What is missing for Kwarcowa Piekarnia last month?”") }),
};

export const unknownCompany = ({ office }: Books): Answer => ({
  fixed: true,
  tell: () => `${say("Tej firmy nie ma w Twoim biurze. Są", "This company is not in your office. There are")}: ${office.companies.map(({ name }) => name).join(", ")}.`,
});
