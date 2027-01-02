"use client";

import "../admin.css";
import type { EventName, SavedEvent } from "audit-log";
import type { Say } from "language";
import { useSay } from "language/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { startTransition, useOptimistic } from "react";
import { useApi, when } from "@/components/api";
import { zoneHere } from "@/components/Period";
import { Records } from "@/components/Records";

/** The same as the limit of the log. */
const MOST = 200;

const eventNames = (say: Say): Record<EventName, string> => ({
  "signed-in": say("Logowanie", "Sign-in"),
  "signed-out": say("Wylogowanie", "Sign-out"),
  "guest-joined": say("Gość przeszedł na konto", "Guest became the account"),
  "account-made": say("Nowe konto", "New account"),
  "role-set": say("Zmiana roli", "Change of role"),
  blocked: say("Blokada konta", "Account blocked"),
  unblocked: say("Odblokowanie konta", "Account unblocked"),
  "password-set": say("Nowe hasło", "New password"),
  "invoice-opened": say("Otwarcie faktury", "Invoice opened"),
  "pages-seen": say("Podgląd stron faktury", "Pages of an invoice seen"),
  "original-taken": say("Pobranie oryginału", "Original downloaded"),
  "csv-taken": say("Eksport CSV", "CSV export"),
  "file-added": say("Import faktury", "Invoice imported"),
  "file-removed": say("Usunięcie importu", "Import removed"),
  approved: say("Zatwierdzenie faktury", "Invoice approved"),
  rejected: say("Odrzucenie faktury", "Invoice rejected"),
  "decision-undone": say("Cofnięcie decyzji", "Decision taken back"),
  corrected: say("Korekta wartości", "Values corrected"),
  paid: say("Oznaczenie zapłaty", "Marked as paid"),
  unpaid: say("Cofnięcie zapłaty", "Payment taken back"),
  "invoice-deleted": say("Usunięcie faktury", "Invoice deleted"),
  "office-restored": say("Przywrócenie danych demo", "Demo data restored"),
  "sent-to-model": say("Wysłanie dokumentu do modelu", "Document sent to a model"),
});

const SHORT = 8;

export default function LogPage() {
  const say = useSay();
  const names = eventNames(say);
  const details: Record<string, string> = { user: say("użytkownik", "user"), file: say("plik", "file"), ksef: "KSeF", northdesk: "Northdesk", command: "–" };
  const router = useRouter();
  const path = usePathname();
  const [chosen, setChosen] = useOptimistic(useSearchParams().toString());
  const query = new URLSearchParams(chosen);
  const [event, person, day, before] = ["event", "person", "day", "before"].map((name) => query.get(name) ?? "");
  const choose = (name: string, value: string) => {
    const next = new URLSearchParams(query);
    if (name !== "before") next.delete("before");
    if (value) next.set(name, value);
    else next.delete(name);
    startTransition(() => {
      setChosen(next.toString());
      router[name === "before" ? "push" : "replace"](next.size ? `${path}?${next}` : path, { scroll: name === "before" });
    });
  };
  const asked = new URLSearchParams({ ...(event && { event }), ...(person && { person }), ...(day && { day }), ...(before && { before }), zone: zoneHere() });
  const { data, error, reload } = useApi<{ events: SavedEvent[]; people: { id: string; name: string }[]; months: number }>(`/api/log?${asked}`);
  const whoOf = ({ name, role, person: id, detail }: SavedEvent) => name ?? (role === "guest" ? say("gość", "guest") : id ? data?.people.find((one) => one.id === id)?.name ?? id.slice(0, SHORT) : detail === "command" ? say("polecenie w terminalu", "a command in the terminal") : say("nieznana osoba", "unknown person"));
  return (
    <main className="stack report">
      <header><h1>{say("Dziennik", "Log")}</h1></header>
      <p className="hint">{say(`Kto się logował oraz kto otwierał, pobierał i zmieniał faktury. Bez treści faktur.${data ? ` Wpisy są trzymane ${data.months} miesięcy.` : ""}`, `Who signed in, and who opened, downloaded and changed invoices. Without what is in them.${data ? ` Entries are kept for ${data.months} months.` : ""}`)}</p>
      <div className="filters">
        <label>{say("Zdarzenie", "Event")} <select value={event} onChange={(e) => choose("event", e.target.value)}><option value="">{say("wszystkie", "all")}</option>{Object.entries(names).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
        <label>{say("Osoba", "Person")} <select value={person} onChange={(e) => choose("person", e.target.value)}><option value="">{say("wszystkie", "all")}</option>{person && !data?.people.some(({ id }) => id === person) && <option value={person}>{person!.slice(0, SHORT)}</option>}{data?.people.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label>{say("Dzień", "Day")} <input type="date" value={day} onChange={(e) => choose("day", e.target.value)} /></label>
        <button type="button" onClick={reload}>{say("Odśwież", "Refresh")}</button>
      </div>
      {error && <p className="problem">{error}</p>}
      {!data && !error && <p className="quiet">{say("Wczytuję dziennik…", "Loading the log…")}</p>}
      {data?.events.length === 0 && <p>{chosen ? say("Nie ma takich wpisów.", "There are no such entries.") : say("Nie ma jeszcze wpisów.", "There are no entries yet.")}</p>}
      {!!data?.events.length && (
        <section aria-label={say("Lista wpisów", "List of entries")}>
          <Records label={say("Dziennik", "Log")} rows={data.events} keyOf={(one) => String(one.id)} main={1} columns={[
            { name: say("Kiedy", "When"), cell: (one) => <span className="date">{when(one.at)}</span> },
            { name: say("Zdarzenie", "Event"), cell: (one) => <>{names[one.event] ?? one.event}{one.failed && <> <span className="state bad">{say("nieudane", "failed")}</span></>}</> },
            { name: say("Kto", "Who"), narrow: "brief", cell: (one) => <>{whoOf(one)}{one.viaHub && <small>{say("przez czat huba", "through the hub's chat")}</small>}</> },
            { name: say("Czego dotyczy", "About"), narrow: "more", cell: (one) => one.thing ? <span title={one.thing}>{one.thingName ?? one.thing.slice(0, SHORT)}</span> : "–" },
            { name: say("Szczegół", "Detail"), narrow: "more", cell: (one) => (one.detail ? details[one.detail] ?? one.detail : "–") },
          ]} />
          <div className="row">
            {before && <button type="button" onClick={() => choose("before", "")}>{say("Najnowsze", "Newest")}</button>}
            {data.events.length === MOST && <button type="button" onClick={() => choose("before", String(data.events.at(-1)!.id))}>{say("Starsze", "Older")}</button>}
          </div>
        </section>
      )}
    </main>
  );
}
