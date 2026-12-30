import type { Category, Direction, FindingKind, ImportState, InvoiceState, OutOfScope, Source, Unsure, VatRate } from "./types.ts";

type Say = (pl: string, en: string) => string;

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
  held: say("Czeka na model", "Waits for a model"),
  no_company: say("Czeka na firmę", "Waits for a company"),
});
export const sourceName = (say: Say): Record<Source, string> => ({
  northdesk: "Northdesk",
  ksef: say("KSeF (symulacja)", "KSeF (simulated)"),
  file: say("Plik", "File"),
});
export const directionName = (say: Say): Record<Direction, string> => ({ sales: say("Sprzedaż", "Sales"), cost: say("Koszt", "Cost") });
export const rateName = (say: Say, rate: VatRate) => (rate === "exempt" ? say("zw.", "exempt") : `${rate}%`);
export const findingName = (say: Say): Record<FindingKind, string> => ({
  duplicate: say("Duplikat", "Duplicate"),
  sums: say("Kwoty się nie zgadzają", "Sums disagree"),
  tax_id: say("Błędny NIP", "Wrong tax number"),
  missing: say("Brak faktury", "Missing invoice"),
  unpaid: say("Po terminie", "Overdue"),
});
export const numberName = (say: Say, { number }: { number: string }) => number || say("bez numeru", "no number");
export const unsureName = (say: Say): Record<Unsure, string> => ({
  number: say("numer", "number"),
  issuedOn: say("data wystawienia", "date of issue"),
  soldOn: say("data sprzedaży", "date of sale"),
  dueOn: say("termin płatności", "payment due"),
  paidOn: say("data zapłaty", "date of payment"),
  seller: say("sprzedawca", "seller"),
  sellerTaxId: say("NIP sprzedawcy", "seller's tax no."),
  buyer: say("nabywca", "buyer"),
  buyerTaxId: say("NIP nabywcy", "buyer's tax no."),
  currency: say("waluta", "currency"),
  lines: say("pozycje", "items"),
  net: say("netto", "net"),
  vat: "VAT",
  gross: say("brutto", "gross"),
});
export const outOfScopeName = (say: Say): Record<OutOfScope, string> => ({
  currency: say("inna waluta", "currency"),
  correction: say("korekta", "correction"),
  advance: say("zaliczka", "advance"),
  simplified: say("faktura uproszczona", "simplified invoice"),
  rate: say("inna stawka VAT", "other VAT rate"),
  procedure: say("szczególna procedura VAT", "special VAT procedure"),
  gross_prices: say("ceny brutto", "gross prices"),
});
export const categoryName = (say: Say): Record<Category, string> => ({
  rent: say("Najem", "Rent"),
  energy: say("Energia i media", "Energy and utilities"),
  telecom: say("Internet i telefon", "Internet and phone"),
  fuel: say("Paliwo", "Fuel"),
  software: say("Programy i licencje", "Software and licences"),
  waste: say("Odpady i czystość", "Waste and cleaning"),
  materials: say("Towary i materiały", "Goods and materials"),
  equipment: say("Wyposażenie", "Equipment"),
  services: say("Usługi", "Services"),
  other: say("Inne", "Other"),
});
