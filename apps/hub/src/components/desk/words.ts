import { localeOf, type Say, spoken } from "language";
import type { WaitingKind, WaitingThing } from "@/lib/contract";
import type { Row } from "@/lib/waiting/order";

/** A day, or the day of a moment, as in Poland. */
export const dayOf = (at: string) => new Date(at).toLocaleDateString(localeOf(spoken()), { day: "numeric", month: "long", timeZone: "Europe/Warsaw" });

type Forms = [one: string, few: string, many: string, english: string, englishMany: string];
const FINDINGS: Forms = ["uwaga", "uwagi", "uwag", "finding", "findings"];
const FORMS: Record<WaitingKind, Forms> = {
  order: ["zamówienie", "zamówienia", "zamówień", "order", "orders"],
  blocking: FINDINGS,
  finding: FINDINGS,
  message: ["wiadomość", "wiadomości", "wiadomości", "message", "messages"],
  import: ["import", "importy", "importów", "import", "imports"],
  plot: ["działka", "działki", "działek", "plot", "plots"],
  invoices: ["faktura", "faktury", "faktur", "invoice", "invoices"],
};
const POLISH = new Intl.PluralRules("pl");

/** "3 uwagi", "9 faktur". */
export function counted(say: Say, kind: WaitingKind, count: number): string {
  const [one, few, many, english, englishMany] = FORMS[kind];
  const form = POLISH.select(count);
  return `${count} ${say(form === "one" ? one : form === "few" ? few : many, count === 1 ? english : englishMany)}`;
}

export const titleOf = (say: Say, { things, pile }: Pick<Row, "things" | "pile">): string =>
  !pile ? things[0]!.title : pile === "plots" ? say(`Złamane zasady: kolejne działki (${things.length})`, `Broken rules: more plots (${things.length})`) : `${things[0]!.alike!.title}: ${things.length}`;

/** The name of a row inside a sentence that has a colon of its own. */
export function saidOf(say: Say, row: Pick<Row, "things" | "pile">): string {
  const [{ kind, alike }] = row.things as [WaitingThing];
  if (!alike || row.pile === "plots") return titleOf(say, row).replace(": ", ", ");
  const title = alike.title.charAt(0).toLowerCase() + alike.title.slice(1);
  return `${row.pile ? counted(say, kind, row.things.length) : alike.name}, ${title}`;
}

/** What a whole row opens. A pile has a key of its own, because the window tells by it what is open. */
export const wholeOf = (say: Say, row: Pick<Row, "things" | "pile">): WaitingThing => {
  const first = row.things[0]!;
  return row.pile === "alike" ? { ...first, id: first.alike!.key, title: titleOf(say, row), opens: first.alike!.opens } : first;
};
