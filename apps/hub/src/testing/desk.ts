import type { InvoicesView, WaitingThing } from "../lib/contract";

type Said = Omit<WaitingThing, "opens" | "alike" | "later"> & { view: InvoicesView; alike?: Omit<NonNullable<WaitingThing["alike"]>, "opens"> & { view: InvoicesView } };
/** Something as the agent of invoices says it. */
export const waits = (over: Partial<Said> = {}): Said => ({ id: "finding-1", kind: "blocking", title: "Duplikat: Chmurnik Software", company: "Studio Trzmiel", detail: "CS/2026/12/2051 · KSeF, plik", amount: "492,00 zł", action: "Sprawdź uwagę", many: 1, since: "2026-12-04", view: { company: "c", month: "2026-12", invoice: "0a1b2c3d-0000-4000-8000-000000000001" }, invoice: "0a1b2c3d-0000-4000-8000-000000000001", ...over });
/** A project as the agent of plots says it. */
export const plotWaits = (over: Partial<Omit<WaitingThing, "opens"> & { plot: string; variant: number }> = {}) => ({ id: "326201_1.4119.16/9", kind: "plot", title: "Złamane zasady: działka 16/9", company: "", detail: "Najlepszy wariant „Zwarty dom”, złamane zasady: 2. Pierwsza: „Odległość od granicy”", amount: "", action: "Popraw układ", many: 1, since: "2026-12-28T12:00:00.000Z", plot: "326201_1.4119.16/9", variant: 1, matters: [over.id ?? "326201_1.4119.16/9"], ...over });
const queue = { company: "c", month: "2026-12", tab: "queue" as const };

/** One of each kind, and more of some. */
export const MANY: Said[] = [
  waits({ id: "all", kind: "invoices", title: "Faktury do sprawdzenia: 200", company: "Northdesk", detail: "grudzień 2026", amount: "", action: "Przejrzyj po kolei", many: 200, since: "2026-12-01", view: queue, invoice: undefined }),
  waits({ id: "all-bakery", kind: "invoices", title: "Faktury do sprawdzenia: 9", company: "Kwarcowa Piekarnia", detail: "grudzień 2026", amount: "", action: "Przejrzyj po kolei", many: 9, since: "2026-12-02", view: queue, invoice: undefined }),
  waits({ id: "late", kind: "finding", title: "Po terminie: Energia Modrzew", company: "Kwarcowa Piekarnia", detail: "E/202611/40388 · termin 14 gru 2026", amount: "1 284,12 zł", since: "2026-12-14", invoice: "0a1b2c3d-0000-4000-8000-000000000002" }),
  waits({ id: "missing", kind: "finding", title: "Brak faktury: Telekom Świerszcz", company: "Kwarcowa Piekarnia", detail: "listopad 2026 · ostatnia: TS/2026/10/5588", amount: "184,50 zł", since: "2026-11-01", view: { company: "c", month: "2026-11", finding: "missing" }, invoice: undefined }),
  waits({ id: "file", kind: "import", title: "Import czeka na wybór firmy", company: "", detail: "OR/2026/12/308 · sowa.xml", amount: "", action: "Wybierz firmę", since: null, view: { import: "file" }, invoice: undefined }),
  waits({ id: "letter", kind: "message", title: "Niewysłana wiadomość", company: "Northdesk", detail: "Dwie sprawy z listopada 2026", amount: "", action: "Otwórz szkic", since: "2026-12-29T09:00:00.000Z", view: { company: "c", message: "letter" }, invoice: undefined }),
  waits({ id: "sums", title: "Kwoty się nie zgadzają: Opakowania Szary Zając", company: "Kwarcowa Piekarnia", detail: "OZ/12/2026/56 · VAT powinno być 211,60 zł", amount: "1 131,60 zł", since: "2026-12-02" }),
  waits(),
];

const REASONS = ["W tym miesiącu nie było faktury", "Umowa z tą firmą się skończyła"];
const missing = (id: string, name: string, amount: string, company = "Northdesk") => waits({
  id, kind: "finding", title: `Brak faktury: ${name}`, company, detail: "grudzień 2026", amount, since: "2026-12-01", view: { company, month: "2026-12", finding: id }, invoice: undefined,
  fine: { reasons: REASONS }, alike: { key: `missing ${company} 2026-12`, name, title: "Brak faktury", detail: "grudzień 2026", view: { company, month: "2026-12", tab: "queue", finding: id } },
});
/** As an agent says it that lets a Finding be closed on the desk: three alike, one alone, one that stops an approval, and one about which the company was asked. */
export const CLEARABLE: Said[] = [
  waits({ id: "blocks", fine: { reasons: [] }, alike: { key: "duplicate", name: "Chmurnik Software", title: "Duplikat", detail: "grudzień 2026", view: queue } }),
  missing("gone-1", "Telekom Świerszcz", "184,50 zł"), missing("gone-2", "Energia Modrzew", "1 284,12 zł"), missing("gone-3", "Biuro Rachunkowe Sowa", "615,00 zł"),
  missing("alone", "Chmurnik Software", "492,00 zł", "Kwarcowa Piekarnia"),
  { ...missing("asked", "Opakowania Szary Zając", "1 131,60 zł", "Studio Trzmiel"), answer: { asked: "2026-12-30T10:00:00.000Z", until: "2027-01-06" } },
  MANY[1]!,
];
