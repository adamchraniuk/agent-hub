import { say } from "language";
import type { Import, InvoicesCard, InvoiceSummary } from "../../../shared/types.ts";
import { findingName, importStateName } from "../../../shared/words.ts";
import { openOf } from "../findings/findingRow.ts";
import { isAmountUnread, monthOf, numberOf, partnerOf } from "../invoices/unread.ts";
import { type Answer, type Books, type Card, findingLine, formats, invoiceLine, titleOf, viewOf } from "./answers.ts";
import { NO_FILTERS, type Question } from "./question.ts";
import type { ChatRequest } from "./schema.ts";
import { cleanName, type Sheet } from "./sheet.ts";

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
  invoices: InvoiceSummary[];
}
interface AboutFiles extends Answer {
  card: () => Card;
  /** What the next message goes on from. */
  asked: Question;
  invoices: InvoiceSummary[];
}

/** What became of the files of a message. All of it comes from the saved Invoices, so no model says it. */
export function aboutFiles(files: ChatRequest["files"], imports: Import[], books: Books): AboutFiles {
  const all = files.filter(({ id }, at) => files.findIndex((one) => importId(one.id) === importId(id)) === at).map(({ id, name }): FromFile => {
    const file = imports.find((one) => one.id === importId(id));
    return { name: cleanName(name), file, known: !!file?.known || id.endsWith(KNOWN), invoices: file?.invoices.flatMap(({ id }) => books.invoices.find((one) => one.id === id) ?? []) ?? [] };
  });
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
      ...all.flatMap((one) => linesOf(sheet, one)),
      ...findings.map((one) => `- **${findingName(say)[one.kind]}**: ${findingLine(sheet, one, books)}`),
      waits && say("Fakturę, która nie należy do żadnej firmy z biura, znajdziesz na karcie albo w panelu pod „Importuj”: wybierz, która strona to Twoja firma, i dodaj ją w panelu.", "An invoice that belongs to no company of the office is on the card, and in the panel under “Import”: choose which side is your company, and add it in the panel."),
      invoices.some(({ state }) => state === "to_check") && say("Sprawdź dane i zdecyduj w panelu. Ja niczego nie zatwierdzam.", "Check the values and decide in the panel. I approve nothing."),
    ].filter(Boolean).join("\n"),
    card: () => ({
      title: invoices.length && company ? titleOf(scope) : say("Pliki z wiadomości", "Files of the message"),
      label: `${say("Wczytane pliki", "Files read")}: ${read} ${say("z", "of")} ${all.length}`,
      attention: read < all.length || invoices.some(({ attention, unsure }) => attention.length > 0 || unsure.length > 0),
      rows: all.flatMap(rowsOf), basis: [], more: "", view: { ...viewOf(scope), ...(only && { invoice: only.id }) },
    }),
  };
}

function linesOf(sheet: Sheet, { name, file, known, invoices }: FromFile): string[] {
  const said = (words: string) => `- **${sheet.name(name)}**: ${words}`;
  if (!file) return [said(say("nie mam już tego pliku. Dodaj go do wiadomości jeszcze raz.", "I no longer have this file. Add it to a message again."))];
  if (isAtWork(file)) return [said(say("jeszcze czytam. Faktura pojawi się w panelu, gdy skończę.", "I am still reading it. The invoice will be in the panel when I finish."))];
  if (file.sides) {
    const { number, seller, buyer } = file.sides;
    return [said(`${number ? `${say("faktura", "the invoice")} ${sheet.name(number)} ` : ""}${say("nie należy do żadnej firmy z Twojego biura. Sprzedawca", "belongs to no company of your office. Seller")}: ${sheet.name(seller.name) || say("nie odczytano", "not read")}, ${say("nabywca", "buyer")}: ${sheet.name(buyer.name) || say("nie odczytano", "not read")}.`)];
  }
  if (!invoices.length) return [said(`${file.state === "held" ? say("czeka na model.", "waits for a model.") : say("nie udało się wczytać.", "could not be read.")} ${file.error ?? ""}`.trim())];
  return invoices.map((one) => said(`${known ? say("ta faktura już jest w biurze, nic nie dodałem. ", "this invoice is already in the office, I added nothing. ") : ""}${invoiceLine(sheet, one)}`));
}

function rowsOf({ name, file, known, invoices }: FromFile): InvoicesCard["rows"] {
  if (invoices.length) {
    return invoices.map((one) => {
      const tag = one.attention[0] ? findingName(say)[one.attention[0]] : one.unsure.length ? say("Do uzupełnienia", "To fill in") : known ? say("Już w biurze", "Already here") : undefined;
      return { title: partnerOf(one), detail: `${numberOf(one)} · ${name}`, amount: isAmountUnread(one, "gross") ? "" : formats().money(one.gross, one.currency), invoice: one.id, ...(tag && { tag }) };
    });
  }
  const row = { title: name, amount: "" };
  if (!file) return [{ ...row, detail: say("Nie ma już tego pliku", "This file is gone"), tag: importStateName(say).failed }];
  const tag = importStateName(say)[isAtWork(file) ? "reading" : file.state];
  if (file.sides) return [{ ...row, detail: [file.sides.seller.name, file.sides.buyer.name].map(cleanName).filter(Boolean).join(" → "), tag, import: file.id }];
  return [{ ...row, detail: file.error ?? "", tag }];
}

/** The same books with nothing but these Invoices, for a question about the files. A missing Invoice came with no file. */
export const onlyThese = (books: Books, invoices: InvoiceSummary[]): Books => ({ ...books, invoices, findings: books.findings.filter(({ kind }) => kind !== "missing") });
