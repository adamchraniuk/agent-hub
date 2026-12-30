import { type Both, localeOf, say, spoken } from "language";
import { inLanguage } from "language/server";
import { formatsIn } from "../../../shared/formats.ts";
import { CATEGORIES, type Company, type Direction, type Finding, type InvoiceSummary, type MonthReport, type Sums, VAT_RATES, type VatRate } from "../../../shared/types.ts";
import { categoryName, outOfScopeName, rateName, stateName, unsureName } from "../../../shared/words.ts";
import { NO_FILTERS, type Question } from "../agent/question.ts";
import { findingRow } from "../findings/findingRow.ts";
import { isCounted, sumsOf } from "../invoices/sums.ts";

export interface Facts {
  company: Pick<Company, "id" | "name">;
  month: string;
  invoices: InvoiceSummary[];
  /** Of the lines of the counted Invoices. */
  rates: ({ direction: Direction; rate: VatRate } & Sums)[];
  findings: Finding[];
}

const DIRECTIONS: Direction[] = ["sales", "cost"];
const inBoth = <T>(make: () => T): Both<T> => ({ pl: inLanguage("pl", make), en: inLanguage("en", make) });

export const reportName = ({ company, month }: Pick<MonthReport, "company" | "month">) => say(`${company}: raport za`, `${company}: report for`) + ` ${formatsIn(localeOf(spoken())).month(month)}`;

function ratesOf({ rates, invoices }: Facts): MonthReport["rates"] {
  return DIRECTIONS.flatMap((direction) => {
    const mine = VAT_RATES.flatMap((rate) => rates.filter((one) => one.direction === direction && one.rate === rate));
    const stated = sumsOf(invoices, direction);
    const left = (part: keyof Sums) => mine.reduce((rest, one) => rest - one[part], stated[part]);
    const difference = { net: left("net"), vat: left("vat"), gross: left("gross") };
    return [
      ...mine.map(({ rate, net, vat, gross }) => ({ direction, name: inBoth(() => rateName(say, rate)), net, vat, gross })),
      ...(Object.values(difference).some(Boolean) ? [{ direction, name: inBoth(() => say("Różnica: kwoty na fakturach a pozycje", "Difference: amounts on the invoices and the lines")), ...difference }] : []),
    ];
  });
}

const aboutOf = ({ state, unsure, outOfScope }: InvoiceSummary) => [
  stateName(say)[state],
  outOfScope.length > 0 && `${say("poza zakresem", "out of scope")}: ${outOfScope.map((why) => outOfScopeName(say)[why]).join(", ")}`,
  unsure.length > 0 && `${say("nie odczytano", "not read")}: ${unsure.map((name) => unsureName(say)[name]).join(", ")}`,
].filter(Boolean).join(" · ");

export function reportOf(facts: Facts): MonthReport {
  const { company, month, invoices, findings } = facts;
  const counted = invoices.filter(isCounted);
  const costs = CATEGORIES.map((category) => ({ category, own: counted.filter((one) => one.category === category) })).filter(({ own }) => own.length);
  return {
    company: company.name, month,
    totals: DIRECTIONS.map((direction) => ({ direction, invoices: counted.filter((one) => one.direction === direction).length, ...sumsOf(counted, direction) })),
    categories: costs.map(({ category, own }) => ({ name: inBoth(() => categoryName(say)[category]), invoices: own.length, ...sumsOf(own, "cost") })).sort((a, b) => b.gross - a.gross),
    rates: ratesOf(facts),
    findings: findings.map((one) => {
      const { title, invoice } = findingRow(one);
      return { partner: title, said: inBoth(() => { const { tag, detail, amount } = findingRow(one); return { tag, detail, amount }; }), ...(invoice && { invoice }) };
    }),
    invoices: invoices.map((one) => ({
      id: one.id, number: one.number, partner: one.partner, direction: one.direction, currency: one.currency, counted: isCounted(one),
      issuedOn: one.unsure.includes("issuedOn") ? null : one.issuedOn, gross: one.unsure.includes("gross") ? null : one.gross, about: inBoth(() => aboutOf(one)),
    })),
    unread: counted.filter(({ unsure }) => unsure.length).length,
    uncounted: invoices.length - counted.length,
    view: { company: company.id, month },
    asked: { ...NO_FILTERS, wants: "report", company: company.name, month } satisfies Question,
  };
}
