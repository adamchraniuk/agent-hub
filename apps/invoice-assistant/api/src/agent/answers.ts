import { inSpoken, localeOf, say, spoken } from "language";
import { formatsIn } from "../../../shared/formats.ts";
import { type Company, type CompanyMessage, type Direction, type Finding, FINDING_KINDS, type Invoice, type InvoicesCard, type InvoiceSummary, type Made, type MonthReport, type Office, type Sums, type View } from "../../../shared/types.ts";
import { categoryName, directionName, findingName, numberName, outOfScopeName, sourceName, stateName } from "../../../shared/words.ts";
import { shifted } from "../findings/find.ts";
import { aboutOf, type Doubled, doubledIn, findingRow, givenBy, openOf, readCopy } from "../findings/findingRow.ts";
import { isCounted, isWaiting, sumsOf } from "../invoices/sums.ts";
import { canBeNamed, type Matters } from "../messages/letter.ts";
import { choose, type Found } from "./contents.ts";
import type { Passage } from "../contents/contents.service.ts";
import type { Question, Wanted } from "./question.ts";
import type { Sheet } from "./sheet.ts";
import { dayOf, isAmountUnread, isUnread, mayBeFrom, mayBeMisread, mayMatch, monthOf, notRead, numberOf, partnerOf, waitsFor } from "../invoices/unread.ts";

/** What the agent may read. It has no other way to the data, so it can change nothing. */
export interface Books {
  office: Office;
  invoices: InvoiceSummary[];
  findings: Finding[];
  open: (id: string) => Promise<Invoice>;
  /** Places in the contents of these Invoices, the best first. */
  search: (invoiceIds: string[], things: string[][]) => Promise<Passage[]>;
  /** All that stands in these Invoices, in its order. */
  everything: (invoiceIds: string[]) => Promise<Passage[]>;
  /** Null when the month has nothing to report. */
  report: (companyId: string, month: string) => Promise<Made<MonthReport> | null>;
  /** The message to a Company, or to any, that waits for a person to send it. */
  unsent: (companyId?: string) => Promise<Made | null>;
  /** YYYY-MM-DD */
  today: string;
}

export type Card = Omit<InvoicesCard, "asked">;
export interface Answer {
  /** What code says by itself. For the model it is the facts, and for the person the answer when the model's words are refused. Called in the language of the message. */
  tell: (sheet: Sheet) => string;
  /** What the person has to read whatever the model writes, so code puts it after the answer. */
  warn?: (sheet: Sheet) => string;
  /** Called in the language of the screen. */
  card?: () => Card;
  /** A lasting result. It is the card of the answer, and an Artifact in the hub. */
  made?: Made;
  /** A letter to write about these matters. It becomes the card of the answer, and `tell` speaks about it. */
  letter?: Matters;
  /** Places in the documents. The model answers from them, and `tell` is what is said when it finds no answer there. */
  found?: Found;
  /** The words of the code are the answer, and no model writes another one. */
  fixed?: true | undefined;
}
type Answering = (question: Question, books: Books) => Answer | Promise<Answer>;

const MAX_ROWS = 12;
const MAX_NAMED = 12;
export const formats = () => formatsIn(localeOf(spoken()));
const same = (text: string) => text.normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
const companyOf = ({ company }: Question, { office }: Books): Company | undefined => office.companies.find(({ name }) => name === company);

interface Scope {
  company?: Company;
  month: string | null;
}
const scopeOf = (question: Question, books: Books): Scope => ({ company: companyOf(question, books), month: question.month });
const isIn = ({ company, month }: Scope) => (one: { companyId: string }, of: string | null) => (!company || one.companyId === company.id) && (!month || of === month);
export const titleOf = ({ company, month }: Scope) => [company?.name ?? say("Wszystkie firmy", "All companies"), month && formats().month(month)].filter(Boolean).join(" · ");
export const viewOf = ({ company, month }: Scope): View => ({ ...(company && { company: company.id }), ...(month && { month }) });
const told = (sheet: Sheet, { company, month }: Scope) => `${company ? sheet.name(company.name) : say("Wszystkie firmy", "All companies")}, ${month ? sheet.month(month) : say("wszystkie miesiące", "all months")}`;
const nameOf = (books: Books, id: string) => books.office.companies.find((one) => one.id === id)?.name ?? "";
const heading = (direction: Direction) => (direction === "sales" ? say("Sprzedaż", "Sales") : say("Koszty", "Costs"));
const others = (left: number) => (left > 0 ? say(`Pozostałe: ${left}. Wszystkie są w oknie faktur.`, `Others: ${left}. All of them are in the invoices window.`) : "");

const waitingLine = (sheet: Sheet, many: number) => many > 0 && `${say("Czekają na uzupełnienie przez człowieka i nie ma ich w tej odpowiedzi", "Waiting for a person to fill in their values, and not in this answer")}: ${sheet.count(many)}.`;
const moreOf = (left: number, waiting: number) => [others(left), waiting > 0 && `${say("Czekają na uzupełnienie", "Waiting to be filled in")}: ${waiting}.`].filter(Boolean).join(" ");

/** What narrows the answer besides the Company and the month, or nothing. */
const onlyOf = (name: (text: string) => string, { partner, category, direction, state }: Partial<Question>) =>
  [partner && name(partner), category && categoryName(say)[category], direction && heading(direction), state && stateName(say)[state]].filter(Boolean).join(", ");
const onlyLine = (sheet: Sheet, narrowed: Partial<Question>) => {
  const only = onlyOf((text) => sheet.name(text), narrowed);
  return only && `${say("Tylko", "Only")}: ${only}.`;
};

/** The user decided that the sum stays whole and gets a warning: only a person can say which of the two goes. */
const doubledLines = (doubled: Doubled[], name: (text: string) => string, money: (amount: number, currency: string) => string) => doubled.map(({ invoice, many, gross }) => say(
  `Uwaga: możliwy duplikat. Faktura ${numberOf(invoice, name)} (${partnerOf(invoice, name)}) jest w sumie ${many} razy, więc suma może być za wysoka o ${money(gross, invoice.currency)} brutto.`,
  `Note: a possible duplicate. The invoice ${numberOf(invoice, name)} (${partnerOf(invoice, name)}) is in the sum ${many} times, so the sum may be too high by ${money(gross, invoice.currency)} gross.`,
));
const warnOf = (doubled: Doubled[]) => (sheet: Sheet) => doubledLines(doubled, (text) => sheet.name(text), (amount, currency) => sheet.money(amount, currency)).join("\n");

/** Invoices with values that were not read, which belong to the question or may belong to it. */
const waitingIn = ({ company, month }: Scope, { partner, direction, category }: Question, { invoices }: Books) =>
  invoices.filter((one) => one.unsure.length > 0 && one.state !== "rejected" && (!company || one.companyId === company.id) && (!direction || one.direction === direction)
    && mayMatch(one, "issuedOn", !month || monthOf(one) === month) && mayBeFrom(one, partner) && mayMatch(one, "lines", !category || one.category === category));


export function findingLine(sheet: Sheet, one: Finding, books: Books): string {
  const about = aboutOf(books.invoices, one);
  const name = (text: string) => sheet.name(text);
  const from = partnerOf(about, name);
  const number = numberOf(about, name);
  const amount = (value: number, currency?: string) => (isAmountUnread(about, "gross") ? notRead(isUnread(about, "currency") ? "currency" : "gross") : sheet.money(value, currency));
  const waits = waitsFor(about) ? ` (${waitsFor(about)})` : "";
  switch (one.kind) {
    case "duplicate": {
      const copy = readCopy(books.invoices, one);
      return `${from}, ${number}: ${say("ta sama faktura jest", "the same invoice is there")} ${sheet.count(one.copies.length)} ${say("razy, źródła", "times, sources")}: ${one.copies.map(({ source }) => sourceName(say)[source]).join(", ")}. ${copy ? `${say("Kwota brutto", "Gross amount")}: ${sheet.money(copy.gross, copy.currency)}. ` : ""}${say("Jedną z nich trzeba odrzucić.", "One of them has to be rejected.")}${waits}`;
    }
    case "sums": {
      const names: Record<keyof Sums, string> = { net: say("netto", "net"), vat: "VAT", gross: say("brutto", "gross") };
      const [onIt, first] = mayBeMisread(about)
        ? [say("według odczytu", "as it was read"), ` ${say("Czytał to model, więc najpierw trzeba porównać wartości z dokumentem.", "A model read it, so the values have to be compared with the document first.")}`]
        : [say("na fakturze", "on the invoice"), ""];
      return `${from}, ${number}: ${one.parts.map(({ part, stated, counted, line }) => `${names[part]} ${line ? `${say("w pozycji", "of the line")} „${sheet.name(line.name)}” ` : ""}${onIt} ${amount(stated)}, ${line && part === "net" ? `${say("a", "and")} ${givenBy(line)}` : say("a powinno być", "and it should be")} ${amount(counted)}`).join("; ")}.${first}${waits}`;
    }
    case "tax_id":
      return `${from}, ${number}: ${one.side === "seller" ? say("NIP sprzedawcy", "the seller's tax number") : say("NIP nabywcy", "the buyer's tax number")} ${sheet.taxId(one.taxId)} ${say("ma złą cyfrę kontrolną. Trzeba poprosić o poprawioną fakturę.", "has a wrong check digit. A corrected invoice is needed.")}${waits}`;
    case "missing":
      return `${from}: ${say("nie ma faktury za", "there is no invoice for")} ${sheet.month(one.month)}, ${say("a przychodziła co miesiąc", "and it came every month")}. ${say("Ostatnia", "The last one")}: ${number} ${say("z dnia", "of")} ${sheet.day(about.issuedOn)}, ${amount(about.gross, about.currency)}.${waits}`;
    case "unpaid":
      return `${from}, ${number}: ${say("nie jest oznaczona jako zapłacona, termin minął", "is not marked as paid, it was due on")} ${sheet.day(one.dueOn)}, ${say("do zapłaty", "to pay")} ${amount(one.gross)}.${waits}`;
  }
}

const findings: Answering = (question, books) => {
  const scope = scopeOf(question, books);
  const inScope = isIn(scope);
  const { partner } = question;
  const all = openOf(books.invoices, books.findings).filter((one) => inScope(one, one.month));
  const open = all.filter((one) => !partner || one.partner === partner);
  const besides = all.length - open.length;
  const waiting = waitingIn(scope, question, books).filter(({ id }) => !open.slice(0, MAX_ROWS).some((one) => aboutOf(books.invoices, one).id === id)).length;
  return {
    tell: (sheet) => {
      const kinds = FINDING_KINDS.map((kind) => ({ kind, found: open.filter((one) => one.kind === kind) }));
      for (const { found } of kinds) sheet.count(found.length);
      return [
        [`${told(sheet, scope)}.`, onlyLine(sheet, { partner }), `${say("Do wyjaśnienia", "To look into")}: ${sheet.count(open.length)}. ${say("Brakujące faktury", "Missing invoices")}: ${sheet.count(kinds.find(({ kind }) => kind === "missing")!.found.length)}.`].filter(Boolean).join(" "),
        ...open.slice(0, MAX_ROWS).map((one) => `- **${findingName(say)[one.kind]}**${scope.company ? "" : ` (${[sheet.name(nameOf(books, one.companyId)), one.month && sheet.month(one.month)].filter(Boolean).join(", ")})`}: ${findingLine(sheet, one, books)}`),
        open.length > MAX_ROWS && `${say("Pozostałe są w oknie faktur", "The others are in the invoices window")}: ${sheet.count(open.length - MAX_ROWS)}.`,
        besides > 0 && `${say("Inne sprawy do wyjaśnienia w tym zakresie", "Other matters to look into here")}: ${sheet.count(besides)}.`,
        waitingLine(sheet, waiting),
      ].filter(Boolean).join("\n");
    },
    card: () => ({
      title: titleOf(scope), label: `${open.length ? `${say("Do wyjaśnienia", "To look into")}: ${open.length}` : say("Nic do wyjaśnienia", "Nothing to look into")}${partner ? (open.length ? `, ${partner}` : `: ${partner}`) : ""}`, attention: open.length > 0,
      rows: open.slice(0, MAX_ROWS).map((one) => findingRow(one, books.invoices)), basis: [], more: [moreOf(open.length - MAX_ROWS, waiting), besides > 0 && `${say("Inne sprawy do wyjaśnienia", "Other matters to look into")}: ${besides}.`].filter(Boolean).join(" "), view: viewOf(scope),
    }),
  };
};

const basisOf = (invoices: InvoiceSummary[]): Card["basis"] => invoices.map(({ id, number, partner, gross, currency }) => ({ invoice: id, number: numberName(say, { number }), partner, amount: formats().money(gross, currency) }));

const sums: Answering = (question, books) => {
  const { by, category, partner } = question;
  const scope = scopeOf(by === "month" ? { ...question, month: null } : question, books);
  const directions: Direction[] = question.direction ? [question.direction] : by === "category" || category ? ["cost"] : partner ? ["sales", "cost"] : by === "partner" ? ["cost"] : ["sales", "cost"];
  const inScope = isIn(scope);
  const all = books.invoices.filter((one) => inScope(one, monthOf(one)) && directions.includes(one.direction) && (!category || one.category === category) && (!partner || one.partner === partner));
  const counted = all.filter(isCounted);
  const doubled = doubledIn(counted, books.invoices, books.findings);
  const isDoubled = (group: InvoiceSummary[]) => doubled.some(({ invoice }) => group.includes(invoice));
  const left = all.filter((one) => !isCounted(one) && !isWaiting(one)).length;
  const waiting = waitingIn(scope, question, books).filter((one) => isWaiting(one) && directions.includes(one.direction)).length;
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
    ...(doubled.length > 0 && { warn: warnOf(doubled) }),
    tell: (sheet) => {
      return [
        [`${told(sheet, scope)}.`, onlyLine(sheet, { category, partner })].filter(Boolean).join(" "),
        ...totals.map(({ direction, sums, many }) => `${heading(direction)}: **${sheet.money(sums.gross)}** ${say("brutto", "gross")}, ${sheet.money(sums.net)} ${say("netto", "net")}, VAT ${sheet.money(sums.vat)}. ${say("Liczba faktur", "Invoices")}: ${sheet.count(many)}.`),
        ...shown.map(({ direction, key, sums, invoices }) => `- ${directions.length > 1 ? `${heading(direction)}, ` : ""}**${groupName(key, (iso) => sheet.month(iso), (text) => sheet.name(text))}**: ${sheet.money(sums.gross)} ${say("brutto", "gross")}, ${sheet.money(sums.net)} ${say("netto", "net")}, ${say("liczba faktur", "invoices")}: ${sheet.count(invoices.length)}${isDoubled(invoices) ? `, ${say("w tym możliwy duplikat", "with a possible duplicate")}` : ""}`),
        groups.length > shown.length && `${say("Pozostałe grupy", "Other groups")}: ${sheet.count(groups.length - shown.length)}.`,
        counted.length > 0 && counted.length <= MAX_NAMED && `${say("Na podstawie faktur", "Based on the invoices")}: ${counted.map((one) => `${sheet.name(numberName(say, one))} (${sheet.name(one.partner)}, ${sheet.money(one.gross)})`).join("; ")}.`,
        waitingLine(sheet, waiting),
        left > 0 && `${say("Bez odrzuconych i poza zakresem, których jest", "Without the rejected ones and those out of scope, which are")}: ${sheet.count(left)}.`,
      ].filter(Boolean).join("\n");
    },
    card: () => {
      const { money, month } = formats();
      const count = (many: number) => `${say("liczba faktur", "invoices")}: ${many}`;
      const countOf = (group: InvoiceSummary[]) => `${count(group.length)}${isDoubled(group) ? ` · ${say("możliwy duplikat", "a possible duplicate")}` : ""}`;
      const label = by === "category" ? say("według kategorii", "by category") : by === "partner" ? (directions[0] === "sales" ? say("według nabywcy", "by buyer") : say("według dostawcy", "by supplier")) : by === "month" ? say("według miesiąca", "by month") : say("razem brutto", "gross total");
      return {
        title: titleOf(scope), attention: doubled.length > 0, label: `${directions.map(heading).join(say(" i ", " and "))} ${label}${about && `: ${about}`}`,
        rows: [
          ...shown.map(({ direction, key, sums, invoices }) => ({ title: groupName(key, month, (text) => text), detail: directions.length > 1 ? `${directionName(say)[direction]} · ${countOf(invoices)}` : countOf(invoices), amount: money(sums.gross), ...(invoices.length === 1 && { invoice: invoices[0]!.id }) })),
          ...totals.map(({ direction, sums, many }) => ({ title: directions.length > 1 ? heading(direction) : say("Razem", "Total"), detail: `${say("netto", "net")} ${money(sums.net)} · ${count(many)}`, amount: money(sums.gross) })),
        ],
        basis: basisOf(counted.slice(0, MAX_ROWS * 2)), more: [...doubledLines(doubled, (text) => text, money), moreOf(counted.length - MAX_ROWS * 2, waiting)].filter(Boolean).join(" "), view: viewOf(scope),
      };
    },
  };
};

function amountsOf(sheet: Sheet, one: InvoiceSummary): string {
  const names = { gross: say("brutto", "gross"), net: say("netto", "net"), vat: "VAT" };
  return (["gross", "net", "vat"] as const).map((part) => (isUnread(one, part) ? notRead(part) : `${names[part]} ${sheet.money(one[part], one.currency)}`)).join(", ");
}

function soldLine(sheet: Sheet, one: Invoice): string {
  if (isUnread(one, "soldOn")) return notRead("soldOn");
  return one.soldOn ? `${say("data sprzedaży", "date of sale")} ${sheet.day(one.soldOn)}` : say("daty sprzedaży nie podano, przyjęto datę wystawienia", "no date of sale is given, so the date of issue is taken");
}

/** One Invoice in one line. `full` is the same one when all of it was read. */
export function invoiceLine(sheet: Sheet, one: InvoiceSummary, full?: Invoice | null): string {
  return `**${numberOf(one, (text) => sheet.name(text))}**, ${directionName(say)[one.direction]}, ${partnerOf(one, (text) => sheet.name(text))}, ${isUnread(one, "issuedOn") ? "" : `${say("z dnia", "of")} `}${dayOf(one, (iso) => sheet.day(iso))}: ${isUnread(one, "currency") ? notRead("currency") : amountsOf(sheet, one)}. ${[
    `${say("Stan", "State")}: ${stateName(say)[one.state]}`, `${say("źródło", "source")}: ${sourceName(say)[one.source]}`,
    one.direction === "cost" && (one.paidOn ? `${say("zapłacona", "paid on")} ${sheet.day(one.paidOn)}` : say("nie jest oznaczona jako zapłacona", "is not marked as paid")),
    isUnread(one, "dueOn") ? notRead("dueOn") : one.dueOn ? `${say("termin", "due")} ${sheet.day(one.dueOn)}` : say("terminu płatności nie podano", "no payment date is given"),
    full && soldLine(sheet, full),
    waitsFor(one),
    one.outOfScope.length > 0 && `${say("poza zakresem", "out of scope")}: ${one.outOfScope.map((why) => outOfScopeName(say)[why]).join(", ")}`,
    one.attention.length > 0 && `${say("do wyjaśnienia", "to look into")}: ${one.attention.map((kind) => findingName(say)[kind]).join(", ")}`,
      ].filter(Boolean).join(", ")}.`;
}

const invoices: Answering = async (question, books) => {
  const { number, partner, direction, category, state } = question;
  const wanted = number && same(number);
  // A number leads to its Invoice also when the talk was about another Company or month.
  const scope: Scope = wanted ? { month: null } : scopeOf(question, books);
  const inScope = isIn(scope);
  const narrowed = { partner, direction, category, state };
  const all = books.invoices.filter((one) => inScope(one, monthOf(one)) && (!wanted || same(one.number) === wanted) && (!partner || one.partner === partner) && (!direction || one.direction === direction) && (!category || one.category === category) && (!state || one.state === state));
  const shown = all.slice(0, MAX_ROWS);
  const only = all.length === 1 ? await books.open(all[0]!.id) : null;
  const at: Scope = only ? { company: books.office.companies.find(({ id }) => id === only.companyId), month: monthOf(only) || null } : scope;
  const waiting = wanted && all.length ? 0 : waitingIn(scope, question, books).filter((one) => !all.includes(one) && (!state || one.state === state) && mayMatch(one, "number", !wanted)).length;
  /** Said only when nothing was found: then the filter may be the reason. */
  const wider = !all.length && !wanted && Object.values(narrowed).some(Boolean) ? books.invoices.filter((one) => inScope(one, monthOf(one))).length : 0;
  const widerLine = (many: string | number) => `${say("Bez tego zawężenia faktur jest", "Without this narrowing the invoices are")}: ${many}.`;
  return {
    tell: (sheet) => [
      [`${told(sheet, at)}.`, onlyLine(sheet, narrowed), `${say("Znalezione faktury", "Invoices found")}: ${sheet.count(all.length)}.`].filter(Boolean).join(" "),
      wider > 0 && widerLine(sheet.count(wider)),
      wanted && !all.length && say("W biurze nie ma faktury o takim numerze.", "The office has no invoice with this number."),
      ...shown.map((one) => `- ${invoiceLine(sheet, one, only)}`),
      ...(only && !isUnread(only, "lines", "currency") ? only.lines.slice(0, MAX_ROWS).map((line) => `- ${say("pozycja", "line")}: ${sheet.name(line.name)}, ${sheet.money(line.net)} ${say("netto", "net")}, ${sheet.money(line.gross)} ${say("brutto", "gross")}`) : []),
      ...(only ? openOf(books.invoices, only.findings).map((one) => `- **${findingName(say)[one.kind]}**: ${findingLine(sheet, one, books)}`) : []),
      all.length > shown.length && `${say("Pozostałe są w oknie faktur", "The others are in the invoices window")}: ${sheet.count(all.length - shown.length)}.`,
      waitingLine(sheet, waiting),
    ].filter(Boolean).join("\n"),
    card: () => ({
      title: titleOf(at), label: `${say("Faktury", "Invoices")}: ${all.length}`, attention: shown.some((one) => one.attention.length > 0),
      rows: shown.map((one) => ({ title: partnerOf(one), detail: `${numberOf(one)} · ${dayOf(one, (iso) => formats().day(iso))} · ${stateName(say)[one.state]}`, amount: isAmountUnread(one, "gross") ? "" : formats().money(one.gross, one.currency), invoice: one.id, ...(one.attention[0] && { tag: findingName(say)[one.attention[0]] }) })),
      basis: [], more: [wider > 0 && widerLine(wider), moreOf(all.length - shown.length, waiting)].filter(Boolean).join(" "), view: { ...viewOf(at), ...(state && { state }), ...(only && { invoice: only.id }) },
    }),
  };
};

const contents: Answering = async (question, books) => {
  const { partner, direction, state } = question;
  const isNumber = (word: string) => /\d/.test(word) && word.length > 3 && books.invoices.some((one) => same(one.number) === same(word));
  const number = question.number ?? question.search?.flat().find(isNumber);
  const wanted = number && same(number);
  const things = (question.search ?? []).filter((forms) => !forms.some(isNumber));
  const scope: Scope = wanted ? { month: null } : scopeOf(question, books);
  const all = books.invoices.filter((one) => one.state !== "rejected" && (!scope.company || one.companyId === scope.company.id) && mayMatch(one, "issuedOn", !scope.month || monthOf(one) === scope.month)
    && (!wanted || same(one.number) === wanted) && mayBeFrom(one, partner) && (!direction || one.direction === direction) && (!state || one.state === state));
  const ids = all.map(({ id }) => id);
  const passages = wanted && !things.length ? await books.everything(ids) : await books.search(ids, things);
  const nothing: Answer = {
    fixed: true,
    tell: (sheet) => `${[`${told(sheet, scope)}.`, onlyLine(sheet, { partner, direction, state })].filter(Boolean).join(" ")} ${say("Nie znalazłem tego w treści faktur. Odrzuconych nie przeszukuję.", "I did not find this in the contents of the invoices. I do not search the rejected ones.")}`,
    card: () => ({ title: titleOf(scope), label: say("Nic nie znaleziono", "Nothing found"), attention: false, rows: [], basis: [], more: "", view: viewOf(scope) }),
  };
  if (!passages.length) return nothing;
  const { given, alike } = choose(passages, all);
  const sold = new Map(await Promise.all([...new Set(given.map(({ invoiceId }) => invoiceId))].map(async (id) => {
    const one = await books.open(id);
    return [id, isUnread(one, "soldOn") ? null : one.soldOn] as const;
  })));
  return { ...nothing, fixed: undefined, found: { given: given.map((one) => ({ ...one, soldOn: sold.get(one.invoiceId) })), alike, title: titleOf(scope), view: viewOf(scope) } };
};

const report: Answering = async (question, books) => {
  const company = companyOf(question, books);
  // The card brings the question back, so that the next message may be only the name of a Company.
  if (!company) return { fixed: true, tell: () => `${say("Dla której firmy przygotować raport? W biurze są", "For which company should I prepare the report? In the office are")}: ${books.office.companies.map(({ name }) => name).join(", ")}.`, card: (await findings(question, books)).card };
  const scope = { company, month: question.month ?? shifted(books.today.slice(0, 7), -1) };
  const made = await books.report(company.id, scope.month);
  if (!made) return { fixed: true, tell: (sheet) => `${told(sheet, scope)}. ${say("Ta firma nie ma faktur z tego miesiąca, więc nie ma też raportu.", "This company has no invoices of this month, so there is no report either.")}`, card: (await findings({ ...question, month: scope.month }, books)).card };
  const { totals, categories, waiting, undated, uncounted } = made.content;
  const inScope = isIn(scope);
  const open = openOf(books.invoices, books.findings).filter((one) => inScope(one, one.month));
  const doubled = doubledIn(books.invoices.filter((one) => inScope(one, monthOf(one)) && isCounted(one)), books.invoices, books.findings);
  const inState = (state: Invoice["state"]) => books.invoices.filter((one) => inScope(one, monthOf(one)) && one.state === state).length;
  return {
    made,
    ...(doubled.length > 0 && { warn: warnOf(doubled) }),
    tell: (sheet) => [
      `${told(sheet, scope)}. ${say("Raport jest na karcie.", "The report is on the card.")}`,
      !question.month && say("Nie było podanego miesiąca, więc raport jest za poprzedni.", "No month was given, so the report is of the last one."),
      ...totals.map(({ direction, net, vat, gross, invoices }) => `${heading(direction)}: **${sheet.money(gross)}** ${say("brutto", "gross")}, ${sheet.money(net)} ${say("netto", "net")}, VAT ${sheet.money(vat)}. ${say("Liczba faktur", "Invoices")}: ${sheet.count(invoices)}.`),
      categories.length > 0 && `${say("Największa kategoria kosztów", "The largest category of costs")}: ${inSpoken(categories[0]!.name)}, ${sheet.money(categories[0]!.gross)} ${say("brutto", "gross")}.`,
      `${say("Zatwierdzone", "Approved")}: ${sheet.count(inState("approved"))}, ${say("do sprawdzenia", "to check")}: ${sheet.count(inState("to_check"))}, ${say("odrzucone", "rejected")}: ${sheet.count(inState("rejected"))}.`,
      `${say("Do wyjaśnienia", "To look into")}: ${sheet.count(open.length)}.`,
      ...open.slice(0, MAX_ROWS).map((one) => `- **${findingName(say)[one.kind]}**: ${findingLine(sheet, one, books)}`),
      waitingLine(sheet, waiting),
      undated > 0 && `${say("W tym bez odczytanej daty, więc mogą być z innego miesiąca", "Of these without a read date, so they may be of another month")}: ${sheet.count(undated)}.`,
      uncounted > 0 && `${say("Bez odrzuconych i poza zakresem, których jest", "Without the rejected ones and those out of scope, which are")}: ${sheet.count(uncounted)}.`,
    ].filter(Boolean).join("\n"),
  };
};

const message: Answering = async (question, books) => {
  const company = companyOf(question, books);
  if (!company) return { fixed: true, tell: () => `${say("Do której firmy napisać? W biurze są", "Which company should I write to? In the office are")}: ${books.office.companies.map(({ name }) => name).join(", ")}.`, card: (await findings(question, books)).card };
  const scope = { company, month: question.month };
  const inScope = isIn(scope);
  const { partner, finding } = question;
  const all = openOf(books.invoices, books.findings).filter((one) => inScope(one, one.month));
  const from = all.filter((one) => !partner || one.partner === partner);
  const wanted = from.filter((one) => !finding || one.kind === finding);
  const nameable = (some: Finding[]) => some.filter((one) => canBeNamed(one, books.invoices));
  // A kind is easily misread and a draft harms nobody, so it is then about the others. A supplier that the person named is not replaced.
  const instead = !nameable(wanted).length && nameable(from).length > 0;
  const named = nameable(instead ? from : wanted);
  const shown = named.slice(0, MAX_ROWS);
  const waiting = waitingIn(scope, question, books).filter(({ id }) => !shown.some((one) => aboutOf(books.invoices, one).id === id)).length;
  if (!shown.length) {
    const rest = all.slice(0, MAX_ROWS);
    return {
      fixed: true,
      tell: (sheet) => [
        `${told(sheet, scope)}. ${partner ? `${sheet.name(partner)}: ` : ""}${from.length
          ? say("są sprawy do wyjaśnienia, ale na fakturach nie odczytano numeru albo wystawcy, więc firma by ich nie rozpoznała.", "there are matters to look into, but the number or the issuer of the invoices was not read, so the company would not recognise them.")
          : partner ? say("nic nie czeka na wyjaśnienie, więc nie ma o co pytać firmy.", "nothing has to be looked into, so there is nothing to ask the company about.") : say("Nic nie czeka na wyjaśnienie, więc nie ma o co pytać firmy.", "Nothing has to be looked into, so there is nothing to ask the company about.")}`,
        !from.length && rest.length > 0 && `${say("Czekają inne sprawy", "Other matters are waiting")}: ${sheet.count(all.length)}. ${say("Napisz, czy przygotować wiadomość o nich.", "Say whether I should prepare a message about them.")}`,
        ...(from.length ? [] : rest.map((one) => `- **${findingName(say)[one.kind]}**: ${findingLine(sheet, one, books)}`)),
        waitingLine(sheet, waiting),
      ].filter(Boolean).join("\n"),
      card: (await findings({ ...question, partner: from.length ? partner : null }, books)).card,
    };
  }
  return {
    fixed: true, letter: { company, month: scope.month, findings: shown, invoices: books.invoices },
    tell: (sheet) => [
      instead && finding && `${[sheet.name(company.name), scope.month && sheet.month(scope.month), partner && sheet.name(partner)].filter(Boolean).join(", ")}: ${wanted.length
        ? say(`sprawy „${findingName(say)[finding]}” nie da się opisać, bo na fakturze nie odczytano numeru albo wystawcy. Szkic jest o innych, które czekają.`, `the matter “${findingName(say)[finding]}” cannot be described, because the number or the issuer of the invoice was not read. The draft is about others that are waiting.`)
        : say(`nie ma sprawy „${findingName(say)[finding]}”, ale czekają inne, więc szkic jest o nich.`, `there is no matter “${findingName(say)[finding]}”, but others are waiting, so the draft is about them.`)}`,
      `${say("Szkic wiadomości do firmy", "The draft of a message to")} ${sheet.name(company.name)} ${say("jest na karcie. Liczba spraw", "is on the card. Matters")}: ${sheet.count(shown.length)}.`,
      named.length > shown.length && `${say("Pozostałe sprawy, których w niej nie ma", "Other matters that are not in it")}: ${sheet.count(named.length - shown.length)}.`,
      waitingLine(sheet, waiting),
    ].filter(Boolean).join("\n"),
  };
};

const send: Answering = async (question, books) => {
  const company = companyOf(question, books);
  const made = await books.unsent(company?.id);
  const other = !made && company ? (await books.unsent())?.content as CompanyMessage | undefined : undefined;
  const none = () => (other
    ? say(`Dla firmy ${company!.name} nie ma niewysłanego szkicu. Czeka szkic do firmy ${other.company}.`, `There is no unsent draft for ${company!.name}. A draft to ${other.company} is waiting.`)
    : say("Nie ma teraz niewysłanego szkicu. Mogę go przygotować: napisz, do której firmy.", "There is no unsent draft now. I can prepare one: say to which company."));
  return {
    fixed: true, ...(made && { made }),
    tell: () => `${say("Tego nie robię.", "I do not do that.")} ${made
      ? say("Wysyłasz Ty, przyciskiem przy wiadomości w oknie faktur. Wysyłka jest symulowana: nic nie opuszcza tego komputera.", "You send it, with the button at the message in the invoices window. The sending is simulated: nothing leaves this computer.")
      : `${say("Wysyłasz Ty, przyciskiem w oknie faktur.", "You send it, with a button in the invoices window.")} ${none()}`}`,
  };
};

const decision: Answering = async (question, books) => ({
  fixed: true,
  tell: () => say(
    "Tego nie robię. Zatwierdzanie, odrzucanie, cofanie decyzji, poprawianie, usuwanie i wysyłanie należy do Ciebie. Otwórz faktury z karty: w ich oknie obejrzysz je i zdecydujesz.",
    "I do not do that. Approving, rejecting, taking a decision back, correcting, deleting and sending are up to you. Open the invoices from the card: in their window you can look at them and decide.",
  ),
  card: (await invoices({ ...question, state: question.number ? null : "to_check" }, books)).card,
});

/** An answer for each thing that a person may want. A new ability is a new entry. */
export const ANSWERS: Record<Wanted, Answering> = {
  findings, sums, invoices, contents, report, message, send, decision,
  tax: () => ({ fixed: true, tell: () => say("Nie doradzam w sprawach podatków. Taką decyzję podejmuje księgowy albo doradca podatkowy. Mogę za to pokazać kwoty, brakujące faktury i to, co wymaga wyjaśnienia.", "I give no tax advice. An accountant or a tax adviser decides about that. What I can show are the amounts, the missing invoices and what has to be looked into.") }),
  other: () => ({ fixed: true, tell: () => say("Odpowiadam na pytania o faktury firm z Twojego biura: czego brakuje, co wymaga wyjaśnienia, jakie są koszty i sprzedaż według kategorii, dostawcy albo miesiąca, i co jest napisane w dokumentach. Przygotuję też raport miesiąca i szkic wiadomości do firmy. Napisz na przykład: „Czego brakuje w Kwarcowej Piekarni w zeszłym miesiącu?”", "I answer questions about the invoices of the companies in your office: what is missing, what has to be looked into, the costs and sales by category, supplier or month, and what the documents say. I also prepare a report of a month and a draft of a message to a company. For example: “What is missing for Kwarcowa Piekarnia last month?”") }),
};

export const unknownCompany = ({ office }: Books): Answer => ({
  fixed: true,
  tell: () => `${say("Tej firmy nie ma w Twoim biurze. Są", "This company is not in your office. There are")}: ${office.companies.map(({ name }) => name).join(", ")}.`,
});
