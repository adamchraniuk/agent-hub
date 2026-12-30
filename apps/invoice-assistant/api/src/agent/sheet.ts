import { type Language, localeOf } from "language";
import { formatsIn } from "../../../shared/formats.ts";

const MAX_NAME = 120;
/** A text from an Invoice stays in one line, so it cannot look like a part of the prompt. */
export const cleanName = (text: string) => text.replace(/[<>*\s]+/g, " ").trim().slice(0, MAX_NAME);

/** Writes the facts of one answer and remembers every value that it wrote, so that the words of the model can be compared with them. */
export class Sheet {
  /** In hundredths, with the currency: "PLN 12160". */
  readonly amounts = new Set<string>();
  readonly counts = new Set<number>();
  /** YYYY-MM-DD */
  readonly days = new Set<string>();
  /** YYYY-MM */
  readonly months = new Set<string>();
  /** Names, numbers of Invoices and tax numbers. Digits inside them are not amounts. */
  readonly names = new Set<string>();
  readonly taxIds = new Set<string>();
  private readonly format: ReturnType<typeof formatsIn>;

  constructor(readonly language: Language) {
    this.format = formatsIn(localeOf(language));
  }

  money(hundredths: number, currency = "PLN"): string {
    this.amounts.add(`${currency} ${hundredths}`);
    return this.format.money(hundredths, currency);
  }
  count(value: number): string {
    this.counts.add(value);
    return String(value);
  }
  day(iso: string): string {
    this.days.add(iso);
    return this.format.day(iso);
  }
  /** As in a letter. */
  longDay(iso: string): string {
    this.days.add(iso);
    return this.format.longDay(iso);
  }
  month(iso: string): string {
    this.months.add(iso);
    return this.format.month(iso);
  }
  taxId(text: string): string {
    const clean = this.name(text);
    this.taxIds.add(clean);
    return clean;
  }
  name(text: string): string {
    const clean = cleanName(text);
    this.names.add(clean);
    return clean;
  }
}
