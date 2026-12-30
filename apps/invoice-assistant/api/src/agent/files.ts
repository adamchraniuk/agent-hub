import { say } from "language";
import { cleanName } from "../core/cleanName.ts";
import type { Import, InvoicesCard, InvoiceSummary } from "../../../shared/types.ts";
import { findingName, importStateName } from "../../../shared/words.ts";
import { openOf } from "../findings/findingRow.ts";
import { isAmountUnread, monthOf, numberOf, partnerOf } from "../invoices/unread.ts";
import { type Answer, type Books, type Card, findingLine, formats, invoiceLine, titleOf, viewOf } from "./answers.ts";
import { NO_FILTERS, type Question, type Wanted } from "./question.ts";
import type { ChatRequest } from "./schema.ts";
import type { Sheet } from "./sheet.ts";

const KNOWN = ":known";
/** The id under which the hub keeps a file. It also says that the Office had this file before, because the import itself does not remember it. */
export const fileId = (id: string, known: boolean) => (known ? `${id}${KNOWN}` : id);
const importId = (id: string) => (id.endsWith(KNOWN) ? id.slice(0, -KNOWN.length) : id);
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const importsOf = (files: ChatRequest["files"]) => [...new Set(files.map(({ id }) => importId(id)).filter((id) => UUID.test(id)))];

export const isAtWork = ({ state }: Import) => state === "waiting" || state === "reading";

interface FromFile {
  name: string;
  /** Missing when it was removed, when the data was restored, and when it is somebody else's. */
  file?: Import;
  known: boolean;
  /** The name of an earlier file of this message with the same content. */
  same?: string | undefined;
  invoices: InvoiceSummary[];
}
export interface AboutFiles extends Answer {
  card: () => Card;
  /** What the next message goes on from. */
  asked: Question;
  invoices: InvoiceSummary[];
}

/** What became of the files of a message. All of it comes from the saved Invoices, so no model says it. */
export function aboutFiles(files: ChatRequest["files"], imports: Import[], books: Books): AboutFiles {
  const all: FromFile[] = [];
  for (const { id, name: given } of files) {
    const name = cleanName(given);
    const file = imports.find((one) => one.id === importId(id));
    const before = all.find((one) => file && one.file === file);
    if (before && all.some((one) => one.file === file && one.name === name)) continue;
    all.push({ name, file, known: !!file?.known || id.endsWith(KNOWN), same: before?.name, invoices: file?.invoices.flatMap(({ id }) => books.invoices.find((one) => one.id === id) ?? []) ?? [] });
  }
  const outcomes = all.map(outcomeOf);
  const invoices = [...new Set(all.flatMap((one) => one.invoices))];
  const only = invoices.length === 1 ? invoices[0]! : undefined;
  const companies = [...new Set(invoices.map(({ companyId }) => companyId))];
  const company = companies.length === 1 ? books.office.companies.find(({ id }) => id === companies[0]) : undefined;
  const scope = { company, month: (only && monthOf(only)) || null };
  const findings = openOf(books.invoices, books.findings).filter(({ invoices: ids }) => ids.some((id) => invoices.some((one) => one.id === id)));
  const waits = all.some(({ file }) => file?.state === "no_company");
  const read = all.filter((one) => one.invoices.length > 0).length;
  return {
    fixed: true, invoices,
    asked: { ...NO_FILTERS, wants: "invoices", company: company?.name ?? null, number: (only && !only.unsure.includes("number") && only.number) || null },
    tell: (sheet) => [
      ...outcomes.flatMap(({ lines }) => lines(sheet)),
      ...findings.map((one) => `- **${findingName(say)[one.kind]}**: ${findingLine(sheet, one, books)}`),
      waits && say("Fakturę, która nie należy do żadnej firmy z biura, znajdziesz na karcie albo w oknie faktur w zakładce „Dodaj faktury”: wybierz tam, która strona to Twoja firma, i dodaj ją.", "An invoice that belongs to no company of the office is on the card, and in the invoices window under “Add invoices”: choose there which side is your company, and add it."),
      invoices.some(({ state }) => state === "to_check") && say("Sprawdź dane i zdecyduj w oknie faktur. Ja niczego nie zatwierdzam.", "Check the values and decide in the invoices window. I approve nothing."),
    ].filter(Boolean).join("\n"),
    card: () => ({
      title: invoices.length && company ? titleOf(scope) : say("Pliki z wiadomości", "Files of the message"),
      label: `${say("Wczytane pliki", "Files read")}: ${read} ${say("z", "of")} ${all.length}`,
      attention: read < all.length || invoices.some(({ attention, unsure }) => attention.length > 0 || unsure.length > 0),
      rows: outcomes.flatMap(({ rows }) => rows()), basis: [], more: "", view: { ...viewOf(scope), ...(only && { invoice: only.id }) },
    }),
  };
}

interface Outcome {
  lines: (sheet: Sheet) => string[];
  rows: () => InvoicesCard["rows"];
}

function outcomeOf({ name, file, known, same, invoices }: FromFile): Outcome {
  const line = (sheet: Sheet, words: string) => `- **${sheet.name(name)}**: ${words}`;
  const one = (words: (sheet: Sheet) => string, detail: string, tag: string, waiting?: string): Outcome => ({
    lines: (sheet) => [line(sheet, words(sheet))],
    rows: () => [{ title: name, amount: "", detail, tag, ...(waiting && { import: waiting }) }],
  });
  const states = importStateName(say);
  if (!file) return one(() => say("nie mam już tego pliku. Dodaj go do wiadomości jeszcze raz.", "I no longer have this file. Add it to a message again."), say("Nie ma już tego pliku", "This file is gone"), states.failed);
  if (same) return one((sheet) => `${say("ma tę samą treść co", "has the same content as")} **${sheet.name(same)}**.`, `${say("Ta sama treść co", "The same content as")} ${same}`, say("Powtórzony", "Repeated"));
  if (isAtWork(file)) return one(() => say("jeszcze czytam. Faktura pojawi się w oknie faktur, gdy skończę.", "I am still reading it. The invoice will be in the invoices window when I finish."), "", states.reading);
  if (file.sides) {
    const { number, seller, buyer } = file.sides;
    const named = (sheet: Sheet, side: string) => sheet.name(side) || say("nie odczytano", "not read");
    return one(
      (sheet) => `${number ? `${say("faktura", "the invoice")} ${sheet.name(number)} ` : ""}${say("nie należy do żadnej firmy z Twojego biura. Sprzedawca", "belongs to no company of your office. Seller")}: ${named(sheet, seller.name)}, ${say("nabywca", "buyer")}: ${named(sheet, buyer.name)}.`,
      [seller.name, buyer.name].map(cleanName).filter(Boolean).join(" → "), states[file.state], file.id,
    );
  }
  if (!invoices.length) return one(() => `${file.state === "held" ? say("czeka na model.", "waits for a model.") : say("nie udało się wczytać.", "could not be read.")} ${file.error ?? ""}`.trim(), file.error ?? "", states[file.state]);
  return {
    lines: (sheet) => invoices.map((invoice) => line(sheet, `${known ? say("ta faktura już jest w biurze, nic nie dodałem. ", "this invoice is already in the office, I added nothing. ") : ""}${invoiceLine(sheet, invoice)}`)),
    rows: () => invoices.map((invoice) => {
      const [finding] = invoice.attention;
      const tag = finding ? findingName(say)[finding] : invoice.unsure.length ? say("Do uzupełnienia", "To fill in") : known ? say("Już w biurze", "Already here") : undefined;
      return { title: partnerOf(invoice), detail: `${numberOf(invoice)} · ${name}`, amount: isAmountUnread(invoice, "gross") ? "" : formats().money(invoice.gross, invoice.currency), invoice: invoice.id, ...(tag && { tag }) };
    }),
  };
}

/** The same books with nothing but these Invoices, for a question about the files. A missing Invoice came with no file. */
const onlyThese = (books: Books, invoices: InvoiceSummary[]): Books => ({ ...books, invoices, findings: books.findings.filter(({ kind }) => kind !== "missing") });

/** Whether an answer can be only about the files. "whole" is one that cannot, and then it says so; "fixed" is one that reads no Invoices. */
const REACH: Record<Wanted, "files" | "whole" | "fixed"> = {
  findings: "files", sums: "files", invoices: "files", contents: "files", report: "whole", message: "whole", send: "fixed", decision: "fixed", tax: "fixed", other: "fixed",
};

export function narrowed(wants: Wanted, books: Books, invoices: InvoiceSummary[]): { these?: Books; note?: () => string } {
  if (REACH[wants] === "files") return { these: onlyThese(books, invoices) };
  if (REACH[wants] === "fixed") return {};
  return { note: () => say("Raport i wiadomość obejmują wszystkie faktury firmy, a nie tylko te z wysłanych plików.", "A report and a message cover all invoices of the company, and not only those from the sent files.") };
}
