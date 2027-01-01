import type { InvoicesView, WaitingThing } from "../lib/contract";

type Said = Omit<WaitingThing, "opens"> & { view: InvoicesView };
/** Something as the agent of invoices says it. */
export const waits = (over: Partial<Said> = {}): Said => ({ id: "finding-1", kind: "blocking", title: "Duplikat: Chmurnik Software", company: "Studio Trzmiel", detail: "CS/2026/12/2051 · KSeF, plik", amount: "492,00 zł", action: "Sprawdź uwagę", many: 1, since: "2026-12-04", view: { company: "c", month: "2026-12", invoice: "0a1b2c3d-0000-4000-8000-000000000001" }, invoice: "0a1b2c3d-0000-4000-8000-000000000001", ...over });
/** A project as the agent of plots says it. */
export const plotWaits = (over: Partial<Omit<WaitingThing, "opens"> & { plot: string; variant: number }> = {}) => ({ id: "326201_1.4119.16/9", kind: "plot", title: "Złamane zasady: działka 16/9", company: "", detail: "Najlepszy wariant „Zwarty dom”, złamane zasady: 2. Pierwsza: „Odległość od granicy”", amount: "", action: "Popraw układ", many: 1, since: "2026-12-28T12:00:00.000Z", plot: "326201_1.4119.16/9", variant: 1, ...over });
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
