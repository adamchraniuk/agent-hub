import { json, type Queries } from "database";
import type { Invoice, Line } from "../../../shared/types.ts";
import { formatsIn } from "../../../shared/formats.ts";
import { rateName } from "../../../shared/words.ts";
import { wordsOf } from "./words.ts";

const LONGEST = 500;
/** Of one Invoice. A PDF may hold much more text than anybody sees on its pages. */
const MOST = 100;

const shorter = (text: string): string[] => {
  if (text.length <= LONGEST) return [text];
  const end = Math.max(text.lastIndexOf(". ", LONGEST - 1) + 1, 0) || Math.max(text.lastIndexOf(" ", LONGEST), 0) || LONGEST;
  return [text.slice(0, end).trim(), ...shorter(text.slice(end).trim())];
};

/** Puts the lines of a text together into passages of a few sentences. */
export function passagesOf(texts: string[]): string[] {
  const found = texts.flatMap((text) => {
    const parts: string[] = [];
    for (const line of text.slice(0, LONGEST * MOST).split("\n").map((one) => one.replace(/\s+/g, " ").trim()).filter(Boolean)) {
      const last = parts.at(-1);
      if (last && last.length + line.length < LONGEST) parts[parts.length - 1] = `${last}\n${line}`;
      else parts.push(...shorter(line));
    }
    return parts;
  });
  return [...new Set(found)].slice(0, MOST);
}

const { money, amount } = formatsIn("pl-PL");
const polish = (pl: string) => pl;
/** Values that were not read are kept as zeros, so then the name stands alone. */
const lineText = ({ name, quantity, unit, net, gross, vatRate }: Line, unread: boolean) =>
  (unread ? name : `${name}: ${amount(quantity)} ${unit}, ${money(net)} netto, VAT ${rateName(polish, vatRate)}, ${money(gross)} brutto`).replace(/\s+/g, " ");

type Kind = "line" | "text";
const rowsOf = (invoiceId: string, kind: Kind, texts: string[]) => texts.map((text, position) => ({ invoice_id: invoiceId, kind, position, text, words: wordsOf(text) }));

export interface Contents extends Pick<Invoice, "id" | "lines" | "unsure"> {
  /** What the document says besides the values. */
  texts?: string[];
}

/** After a person corrected the lines. The text of the document is the same. */
export async function saveLinePassages(on: Queries, invoice: Omit<Contents, "texts">): Promise<void> {
  await on.run("DELETE FROM passages WHERE invoice_id = $1 AND kind = 'line'", [invoice.id]);
  await savePassages(on, [invoice]);
}

export async function savePassages(on: Queries, invoices: Contents[]): Promise<void> {
  const rows = invoices.flatMap(({ id, lines, unsure, texts = [] }) => [...rowsOf(id, "line", lines.map((line) => lineText(line, unsure.includes("lines")))), ...rowsOf(id, "text", passagesOf(texts))]);
  await on.run(
    `INSERT INTO passages (invoice_id, kind, position, text, words)
     SELECT invoice_id, kind, position, text, array_to_tsvector(words) FROM jsonb_to_recordset($1) AS row (invoice_id UUID, kind TEXT, position INTEGER, text TEXT, words TEXT[])`,
    [json(rows)],
  );
}
