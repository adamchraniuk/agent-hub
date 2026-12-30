/** Amounts, days and months as a person reads them, for a locale such as pl-PL. */
export function formatsIn(locale: string) {
  const moneyIn = (currency: string) => new Intl.NumberFormat(locale, { style: "currency", currency });
  const zloty = moneyIn("PLN");
  const price = new Intl.NumberFormat(locale, { style: "currency", currency: "PLN", maximumFractionDigits: 8 });
  const amount = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const longDay = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const month = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
  return {
    /** In hundredths of the currency. */
    money: (amount: number, currency = "PLN") => (currency === "PLN" ? zloty : moneyIn(currency)).format(amount / 100),
    price: (grosze: number) => price.format(grosze / 100),
    amount: (value: number) => amount.format(value),
    day: (iso: string) => day.format(new Date(iso)),
    longDay: (iso: string) => longDay.format(new Date(iso)),
    month: (iso: string) => month.format(new Date(`${iso}-01`)),
  };
}
