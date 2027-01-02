import { type Both, localeOf } from "language";
import { useLanguage, useSay } from "language/react";
import type { ReactNode } from "react";
import type { Task } from "@/lib/project";
import type { ParcelCard } from "@/lib/types";
import { named } from "@/lib/names";
import { inBialystok } from "@/lib/parcelId";
import { siteTitle } from "@/lib/site";
import { num } from "./api";
import { StepView } from "./StepView";

const USE_NAMES: Record<string, Both> = {
  dr: { pl: "drogi", en: "roads" }, R: { pl: "grunty orne", en: "arable land" }, "Ł": { pl: "łąki", en: "meadows" }, Ps: { pl: "pastwiska", en: "pastures" }, Ls: { pl: "lasy", en: "forests" },
  Lzr: { pl: "zadrzewienia", en: "wooded land" }, B: { pl: "tereny mieszkaniowe", en: "residential land" }, Bi: { pl: "inne tereny zabudowane", en: "other built-up land" }, Bp: { pl: "tereny niezabudowane", en: "undeveloped urban land" },
  Bz: { pl: "tereny rekreacyjne", en: "recreational land" }, Br: { pl: "grunty rolne zabudowane", en: "built-up farmland" }, Tp: { pl: "grunty pod drogi", en: "land for roads" }, W: { pl: "rowy", en: "ditches" },
};

export function CardTab({ card, name, onName, site, tasks, onRefresh, busy, onTask, onNext }: { card: ParcelCard; name: string; onName: (name: string) => void; site: ReactNode; tasks: Task[]; onRefresh: () => void; busy: boolean; onTask: (title: string, about: string) => void; onNext: () => void }) {
  const say = useSay();
  const language = useLanguage();
  const m = card.measurements;
  const r = m.largestRectangle;
  return (
    <StepView next={<button type="button" className="main" onClick={onNext}>{say("Dalej: plan", "Next: plan")}</button>}>
      <section>
        <h2 className="big" data-testid="area">{num(m.area, 1)} m²</h2>
        <p>{siteTitle(card.plots.map((p) => p.id))}, {say("obręb", "precinct")} {[card.region, card.commune].filter(Boolean).join(", ")}</p>
        <label className="f">{say("Nazwa projektu", "Name of the project")}<input value={name} maxLength={80} placeholder={say("np. Dom dla rodziców", "e.g. House for my parents")} onChange={(e) => onName(e.target.value)} /></label>
        <dl className="kv">
          {card.registeredArea && <div><dt>{say("Powierzchnia ewidencyjna", "Registered area")}</dt><dd>{num(card.registeredArea, 0)} m²</dd></div>}
          <div><dt>{say("Obwód", "Perimeter")}</dt><dd>{num(m.perimeter)} m</dd></div>
          <div><dt>{say("Najmniejsza szerokość", "Smallest width")}</dt><dd>{num(m.narrowestWidth)} m</dd></div>
          <div><dt>{say("Największy prostokąt", "Largest rectangle")}</dt><dd>{num(r.width, 1)} × {num(r.depth, 1)} m</dd></div>
          {card.terrain && <div><dt>{say("Teren", "Ground")}</dt><dd>{num(card.terrain.min, 1)}–{num(card.terrain.max, 1)} {say("m n.p.m., spadek", "m above sea level, slope")} {num(card.terrain.slope, 1)}%</dd></div>}
        </dl>
        <details className="more">
          <summary>{say("Boki, kąty i współrzędne", "Sides, angles and coordinates")}</summary>
          <table className="lines sides">
            <thead><tr><th>{say("Bok", "Side")}</th><th>{say("Długość", "Length")}</th><th>{say("Kąt na początku", "Angle at the start")}</th><th>{say("Wierzchołek początkowy", "First corner")} ({card.crs}, E / N)</th></tr></thead>
            <tbody>
              {m.sides.map((s, i) => {
                const p = card.polygon[0]![i]!;
                return <tr key={i}><td>{i + 1}</td><td>{num(s.length)} m</td><td>{num(m.angles[i]!, 1)}°</td><td>{(p[0] + card.origin[0]).toFixed(2)} / {(p[1] + card.origin[1]).toFixed(2)}</td></tr>;
              })}
            </tbody>
          </table>
        </details>
        <p className="fine">{say("Wymiary obliczono z geometrii rejestru publicznego. To nie jest pomiar. Musi je potwierdzić geodeta.", "The dimensions come from the geometry of a public register. This is not a survey. A surveyor must confirm them.")}</p>
      </section>
      {site}
      <section>
        <h3>{say("Przeznaczenie", "Zoning")}</h3>
        {card.localPlan ? <p>{say("Plan nr", "Plan no.")} {card.localPlan.plan}{card.localPlan.documentUrl && <>, <a href={card.localPlan.documentUrl} target="_blank" rel="noreferrer">{say("uchwała (PDF)", "resolution (PDF)")}</a></>}<br /><small lang="pl">{card.localPlan.title}</small></p> : <p>{card.failed.includes("localPlans") ? say("Nie sprawdzono planów miejscowych.", "Local plans were not checked.") : say("Brak obowiązującego planu miejscowego.", "No local plan in force.")}</p>}
        <ul className="plain">
          {card.zones.map((z) => <li key={z.symbol}><strong>{z.symbol}</strong> {num(z.share * 100, 0)}% <span lang="pl">{z.description}</span></li>)}
          {card.generalPlan && <li><strong>{card.generalPlan.zone}</strong> {say("plan ogólny, obowiązuje od", "general plan, in force since")} {card.generalPlan.since}{card.generalPlan.infillArea && `, ${say("obszar uzupełnienia zabudowy", "infill area")} ${card.generalPlan.infillArea}`}</li>}
          {card.landUse.map((u) => <li key={u.code}><strong>{u.code}</strong> {num(u.share * 100, 0)}% {say("użytek:", "land use:")} {(USE_NAMES[u.code] ?? USE_NAMES[u.code.replace(/[IVXab]+$/, "")])?.[language] ?? say("według ewidencji", "as in the register")}</li>)}
        </ul>
        {card.drafts.map((d) => <p key={d.title} className="note">{say("Projekt, jeszcze nie obowiązuje", "Draft, not in force yet")} (<span lang="pl">{d.status}</span>): <span lang="pl">{d.title}</span></p>)}
      </section>
      {tasks.some((t) => t.done) && (
        <section data-testid="findings">
          <h3>{say("Ustalenia zespołu", "Findings of the team")}</h3>
          <ul className="plain">{tasks.filter((t) => t.done).map((t) => <li key={t.id}><strong>{named(t.about)}</strong>: {t.result} <small>({named(t.person)})</small></li>)}</ul>
        </section>
      )}
      <section>
        <h3>{say("Braki i sprawy do sprawdzenia", "Gaps and points to check")}</h3>
        <ul className="gaps">
          {card.gaps.map((g) => (
            <li key={g.id}><div><strong>{named(g.title)}</strong><p>{g.detail}</p></div><button type="button" className="s" onClick={() => onTask(`Sprawdź: ${g.title}`, g.title)}>{say("Dodaj zadanie", "Add a task")}</button></li>
          ))}
        </ul>
      </section>
      <section>
        <h3>{say("Źródła", "Sources")}</h3>
        <p>{say("Pobrano", "Loaded")} {new Date(card.fetchedAt).toLocaleString(localeOf(language), { dateStyle: "medium", timeStyle: "short" })}{card.fromFixture && say(" (dane zapisane na potrzeby demo)", " (data saved for the demo)")}.</p>
        <p><small>{say("GUGiK: ULDK, ewidencja gruntów i budynków, numeryczny model terenu, ortofotomapa. Rejestr Urbanistyczny.", "GUGiK: ULDK, the register of land and buildings, the terrain model, the aerial photo. The planning register (Rejestr Urbanistyczny).")}{card.plots.some((p) => inBialystok(p.id)) && say(" Urząd Miejski w Białymstoku: przeznaczenie, linie zabudowy, użytki.", " The city of Białystok: zoning, building lines, land use.")}</small></p>
        <button type="button" className="s" onClick={onRefresh} disabled={busy}>{say("Pobierz dane na nowo", "Load the data again")}</button>
      </section>
    </StepView>
  );
}
