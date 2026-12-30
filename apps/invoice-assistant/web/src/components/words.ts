import { type Language, localeOf } from "language";

export * from "../../../shared/words";

export function formats(language: Language) {
  const locale = localeOf(language);
  const money = new Intl.NumberFormat(locale, { style: "currency", currency: "PLN" });
  const price = new Intl.NumberFormat(locale, { style: "currency", currency: "PLN", maximumFractionDigits: 8 });
  const amount = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const month = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
  return {
    money: (grosze: number) => money.format(grosze / 100),
    price: (grosze: number) => price.format(grosze / 100),
    amount: (value: number) => amount.format(value),
    day: (iso: string) => day.format(new Date(iso)),
    month: (iso: string) => month.format(new Date(`${iso}-01`)),
  };
}
