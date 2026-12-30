import { type Language, localeOf, type Say } from "language";
import type { Direction, ImportState, InvoiceState, Source, VatRate } from "../../../shared/types";

export const stateName = (say: Say): Record<InvoiceState, string> => ({
  to_check: say("Do sprawdzenia", "To check"),
  approved: say("Zatwierdzona", "Approved"),
  rejected: say("Odrzucona", "Rejected"),
});
export const importStateName = (say: Say): Record<ImportState, string> => ({
  waiting: say("Czeka", "Waiting"),
  reading: say("Czytam…", "Reading…"),
  done: say("Dodana", "Added"),
  failed: say("Nie udało się", "Failed"),
});
export const sourceName = (say: Say): Record<Source, string> => ({
  northdesk: "Northdesk",
  ksef: say("KSeF (symulacja)", "KSeF (simulated)"),
  file: say("Plik", "File"),
});
export const directionName = (say: Say): Record<Direction, string> => ({ sales: say("Sprzedaż", "Sales"), cost: say("Koszt", "Cost") });
export const rateName = (say: Say, rate: VatRate) => (rate === "exempt" ? say("zw.", "exempt") : `${rate}%`);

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
