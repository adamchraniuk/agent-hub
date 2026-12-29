import type { Task } from "@/lib/project";
import type { ParcelCard } from "@/lib/types";
import { inBialystok } from "@/lib/parcelId";
import { num } from "./api";

const USE_NAMES: Record<string, string> = { dr: "drogi", R: "grunty orne", "Ł": "łąki", Ps: "pastwiska", Ls: "lasy", Lzr: "zadrzewienia", B: "tereny mieszkaniowe", Bi: "inne tereny zabudowane", Bp: "tereny niezabudowane", Bz: "tereny rekreacyjne", Br: "grunty rolne zabudowane", Tp: "grunty pod drogi", W: "rowy" };

export function CardTab({ card, tasks, onRefresh, busy, onTask }: { card: ParcelCard; tasks: Task[]; onRefresh: () => void; busy: boolean; onTask: (title: string, about: string) => void }) {
  const m = card.measurements;
  const r = m.largestRectangle;
  return (
    <>
      <section>
        <h2>Wymiary</h2>
        <p><small>Działka {card.id}, obręb {card.region}, {card.commune}</small></p>
        <p className="big" data-testid="area">{num(m.area, 1)} m²</p>
        <dl>
          {card.registeredArea && <div><dt>Powierzchnia ewidencyjna</dt><dd>{num(card.registeredArea, 0)} m²</dd></div>}
          <div><dt>Obwód</dt><dd>{num(m.perimeter)} m</dd></div>
          <div><dt>Najmniejsza szerokość</dt><dd>{num(m.narrowestWidth)} m</dd></div>
          <div><dt>Największy prostokąt</dt><dd>{num(r.width, 1)} × {num(r.depth, 1)} m</dd></div>
          {card.terrain && <div><dt>Teren</dt><dd>{num(card.terrain.min, 1)}–{num(card.terrain.max, 1)} m n.p.m., spadek {num(card.terrain.slope, 1)}%</dd></div>}
        </dl>
        <details>
          <summary>Boki, kąty i współrzędne</summary>
          <table>
            <thead><tr><th>Bok</th><th>Długość</th><th>Kąt na początku</th><th>Wierzchołek początkowy ({card.crs}, E / N)</th></tr></thead>
            <tbody>
              {m.sides.map((s, i) => {
                const p = card.polygon[0]![i]!;
                return <tr key={i}><td>{i + 1}</td><td>{num(s.length)} m</td><td>{num(m.angles[i]!, 1)}°</td><td>{(p[0] + card.origin[0]).toFixed(2)} / {(p[1] + card.origin[1]).toFixed(2)}</td></tr>;
              })}
            </tbody>
          </table>
        </details>
        <p className="note">Wymiary obliczono z geometrii rejestru publicznego. To nie jest pomiar. Musi je potwierdzić geodeta.</p>
      </section>
      <section>
        <h2>Przeznaczenie</h2>
        {card.localPlan ? <p>Plan nr {card.localPlan.plan}{card.localPlan.documentUrl && <>, <a href={card.localPlan.documentUrl} target="_blank" rel="noreferrer">uchwała (PDF)</a></>}<br /><small>{card.localPlan.title}</small></p> : <p>{card.failed.includes("localPlans") ? "Nie sprawdzono planów miejscowych." : "Brak obowiązującego planu miejscowego."}</p>}
        <ul className="plain">
          {card.zones.map((z) => <li key={z.symbol}><strong>{z.symbol}</strong> {num(z.share * 100, 0)}% {z.description}</li>)}
          {card.generalPlan && <li><strong>{card.generalPlan.zone}</strong> plan ogólny, obowiązuje od {card.generalPlan.since}{card.generalPlan.infillArea && `, obszar uzupełnienia zabudowy ${card.generalPlan.infillArea}`}</li>}
          {card.landUse.map((u) => <li key={u.code}><strong>{u.code}</strong> {num(u.share * 100, 0)}% użytek: {USE_NAMES[u.code] ?? USE_NAMES[u.code.replace(/[IVXab]+$/, "")] ?? "według ewidencji"}</li>)}
        </ul>
        {card.drafts.map((d) => <p key={d.title} className="warn">Projekt, jeszcze nie obowiązuje ({d.status}): {d.title}</p>)}
      </section>
      {tasks.some((t) => t.done) && (
        <section data-testid="findings">
          <h2>Ustalenia zespołu</h2>
          <ul className="plain">{tasks.filter((t) => t.done).map((t) => <li key={t.id}><strong>{t.about}</strong>: {t.result} <small>({t.person})</small></li>)}</ul>
        </section>
      )}
      <section>
        <h2>Braki i sprawy do sprawdzenia</h2>
        <ul className="gaps">
          {card.gaps.map((g) => (
            <li key={g.id}><div><strong>{g.title}</strong><p>{g.detail}</p></div><button type="button" onClick={() => onTask(`Sprawdź: ${g.title}`, g.title)}>Dodaj zadanie</button></li>
          ))}
        </ul>
      </section>
      <section>
        <h2>Źródła</h2>
        <p>Pobrano {new Date(card.fetchedAt).toLocaleString("pl-PL", { dateStyle: "medium", timeStyle: "short" })}{card.fromFixture && " (dane zapisane na potrzeby demo)"}.</p>
        <p><small>GUGiK: ULDK, ewidencja gruntów i budynków, numeryczny model terenu, ortofotomapa. Rejestr Urbanistyczny.{inBialystok(card.id) && " Urząd Miejski w Białymstoku: przeznaczenie, linie zabudowy, użytki."}</small></p>
        <button type="button" onClick={onRefresh} disabled={busy}>Pobierz dane na nowo</button>
      </section>
    </>
  );
}
