import type { Both } from "language";
import { useLanguage, useSay } from "language/react";
import { Fragment } from "react";
import { checkedByUser, discrepancies, discrepancyText, rateNeedsReview, zoningFromGeneralPlan } from "@/lib/agent/zoning";
import { plotNumbers } from "@/lib/parcelId";
import type { ParcelCard, Zoning, ZoningKey } from "@/lib/types";
import { areaName, planAreas, zoningOf } from "@/lib/zoneAreas";
import { StepView } from "./StepView";

const FIELDS: [ZoningKey, Both, string][] = [
  ["maxCoverage", { pl: "Powierzchnia zabudowy, maks.", en: "Building coverage, max." }, "%"],
  ["maxFloorAreaRatio", { pl: "Intensywność zabudowy, maks.", en: "Floor area ratio, max." }, ""],
  ["minGreen", { pl: "Powierzchnia biologicznie czynna, min.", en: "Green area, min." }, "%"],
  ["maxHeight", { pl: "Wysokość budynku, maks.", en: "Building height, max." }, "m"],
  ["parkingPerDwelling", { pl: "Miejsca postojowe na lokal", en: "Parking spaces per dwelling" }, ""],
  ["parkingPer1000", { pl: "Miejsca na 1000 m² usług", en: "Spaces per 1000 m² of services" }, ""],
];

interface Props {
  card: ParcelCard;
  zoning: Zoning | null;
  buildingType: string;
  canRead: boolean;
  message: string;
  busy: boolean;
  zoneSymbol: string;
  withLines: boolean;
  onLines: (on: boolean) => void;
  onZone: (symbol: string) => void;
  /** Symbols of the plots other than the main one. */
  zoneSymbols: Record<string, string>;
  onZones: (symbols: Record<string, string>) => void;
  onRead: () => void;
  onManual: () => void;
  onChange: (z: Zoning) => void;
  onNext: () => void;
}

const first = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function Limits({ zoning, end = "", onChange }: { zoning: Zoning; /** Keeps the ids of the fields apart from those of the main zone. */ end?: string; onChange: (zoning: Zoning) => void }) {
  const say = useSay();
  const language = useLanguage();
  return (
    <div className="fields">
      {FIELDS.map(([key, label, unit]) => {
        const quote = zoning.quotes.find((q) => q.key === key);
        return (
          <div key={key} className="field">
            <label className="f" htmlFor={key + end}>{label[language]}</label>
            <span className="input"><input id={key + end} type="number" step="any" min={0} value={zoning.values[key] ?? ""} placeholder={say("brak", "none")}
              onChange={(e) => onChange({ ...zoning, values: { ...zoning.values, [key]: e.target.value === "" ? null : Number(e.target.value) } })} />{unit}</span>
            {quote?.quote && (quote.verified
              ? <blockquote lang="pl">„{quote.quote}” <cite>{say("str.", "p.")} {quote.page}</cite></blockquote>
              : <p className="bad">{say(`Odrzucono odczyt „${quote.value}”: cytatu z tą liczbą nie ma w uchwale.`, `The reading “${quote.value}” was rejected: the resolution has no quote with this number.`)}</p>)}
          </div>
        );
      })}
    </div>
  );
}

export function PlanTab({ card, zoning, buildingType, canRead, message, busy, zoneSymbol, onZone, zoneSymbols, onZones, withLines, onLines, onRead, onManual, onChange, onNext }: Props) {
  const say = useSay();
  const local = Boolean((card.localPlan?.zone || card.localPlan?.drawing) && card.localPlan.documentUrl);
  const fromDrawing = local && !card.localPlan!.zone;
  const review = zoning !== null && rateNeedsReview(zoning, buildingType);
  const confirmed = zoning !== null && checkedByUser(zoning) && !review;
  const [main, ...others] = planAreas(card);
  const change = (next: Zoning) => onChange({ ...next, confirmed: false, acceptedBy: undefined });
  const typed = card.plots.length > 1 ? card.plots.filter((p) => p.plan && p.zoneByUser && !p.road) : [];
  const numbers = plotNumbers(card.plots.map((p) => p.id));
  const confirm = () => { onChange({ ...zoning!, confirmed: true, toRead: undefined, acceptedBy: undefined, rateUse: buildingType.trim() }); onNext(); };
  return (
    <StepView next={(
      <>
        {confirmed || !zoning ? <button type="button" className={confirmed ? "main" : undefined} onClick={onNext}>{say("Dalej: zamierzenie", "Next: brief")}</button> : <button type="button" className="main" onClick={confirm}>{say("Zatwierdź parametry i dalej", "Confirm the parameters and go on")}</button>}
        {confirmed && <small role="status">{say("Zatwierdzone. Zmiana wartości cofnie zatwierdzenie.", "Confirmed. Changing a value takes the confirmation back.")}</small>}
      </>
    )}>
    <section>
      <h2>{say("Parametry zabudowy", "Limits for building")}</h2>
      {fromDrawing
        ? <p>{say("Gmina podaje strefy tego planu tylko na rysunku. Model odczyta z niego symbol strefy i linie zabudowy, a potem limity z uchwały. Kod sprawdza, czy symbol i cytaty są w uchwale. Ty zatwierdzasz wartości.", "The municipality gives the zones of this plan only on a drawing. The model reads the zone symbol and the building lines from it, and then the limits from the resolution. Code checks that the symbol and the quotes are in the resolution. You confirm the values.")}</p>
        : local
        ? <p>{say(`Model odczytuje uchwałę dla strefy ${card.localPlan!.zone}. Kod sprawdza, czy każdy cytat jest w dokumencie. Ty zatwierdzasz wartości.`, `The model reads the resolution for zone ${card.localPlan!.zone}. Code checks that each quote is in the document. You confirm the values.`)}</p>
        : <p>{card.failed.includes("localPlans") ? say("Nie sprawdzono planów miejscowych.", "Local plans were not checked.") : card.localPlan ? say("Plan obowiązuje, ale do odczytania uchwały potrzebny jest symbol strefy.", "A plan is in force, but reading the resolution needs the zone symbol.") : say("Nie ma uchwały do odczytania.", "There is no resolution to read.")} {say("Wartości z planu ogólnego są punktem wyjścia, a brakujące wpisz jako założenia.", "The values of the general plan are a starting point. Type the missing ones as assumptions.")}</p>}
      {(card.localPlan?.zoneByUser || typed.length > 0) && <div className="field">
        {typed.length ? typed.map((p) => {
          const number = numbers[card.plots.indexOf(p)];
          return <Fragment key={p.id}><label className="f" htmlFor={`zone-${p.id}`}>{say(`Symbol strefy działki ${number} z rysunku planu`, `Zone symbol of plot ${number} from the drawing of the plan`)}</label>
            <input id={`zone-${p.id}`} maxLength={40} placeholder={p.zone || say("np. 3MN", "e.g. 3MN")} value={(p.id === card.id ? zoneSymbol : zoneSymbols[p.id]) ?? ""} onChange={(e) => (p.id === card.id ? onZone(e.target.value) : onZones({ ...zoneSymbols, [p.id]: e.target.value }))} /></Fragment>;
        }) : <><label className="f" htmlFor="zone">{say("Symbol strefy z rysunku planu", "Zone symbol from the drawing of the plan")}</label>
        <input id="zone" maxLength={40} placeholder={card.localPlan?.zoneRead ?? say("np. 3MN", "e.g. 3MN")} value={zoneSymbol} onChange={(e) => onZone(e.target.value)} /></>}
        {card.localPlan?.documentUrl && <p><small>{card.localPlan.zoneRead ? say("Odczytał go model. Porównaj go z warstwą „Rysunek planu”, a błędny popraw tutaj.", "The model read it. Compare it with the layer “Drawing of the plan” and correct a wrong one here.") : say("Żadna publiczna usługa go tu nie podaje.", "No public service gives it here.")} <a href={card.localPlan.documentUrl} target="_blank" rel="noreferrer">{say("Otwórz uchwałę", "Open the resolution")}</a></small></p>}
        {card.readLines && <label className="c"><input type="checkbox" checked={withLines} onChange={(e) => onLines(e.target.checked)} /> {say(`Użyj linii zabudowy odczytanych przez model (${card.readLines.lines.length})`, `Use the building lines that the model read (${card.readLines.lines.length})`)}</label>}
      </div>}
      {zoning?.unread && <p className="note">{zoning.unread}. {say("Wartości przepisz ręcznie.", "Copy the values by hand.")}</p>}
      <div className="row">
        <button type="button" className={zoning ? "s" : "main"} disabled={busy || (local && !canRead)} onClick={onRead}>{busy ? say("Czytam…", "Reading…") : fromDrawing ? say("Odczytaj rysunek i uchwałę", "Read the drawing and the resolution") : local ? (zoning ? say("Odczytaj ponownie", "Read again") : say("Odczytaj uchwałę", "Read the resolution")) : say("Wczytaj wartości z planu ogólnego", "Load values from the general plan")}</button>
        {local && !zoning && <button type="button" onClick={onManual}>{say("Wpisz ręcznie", "Type by hand")}</button>}
      </div>
      {local && !canRead && <p className="note">{message}</p>}
      {zoning && (
        <>
          {discrepancies(zoning, card.localPlan ? card.generalPlan : null).map((d) => (
            <p key={d.label} className="note" data-testid="discrepancy">{discrepancyText(d)} {say("Trzeba ustalić, który limit obowiązuje.", "It has to be settled which limit applies.")}</p>
          ))}
          {others.length > 0 && <h3>{first(areaName(card, main!))}</h3>}
          {zoning.toRead && <p className="note">{say("Limitów tej strefy jeszcze nie odczytano. Odczytaj plan ponownie albo wpisz je.", "The limits of this zone have not been read. Read the plan again, or type them.")}</p>}
          <Limits zoning={zoning} onChange={(next) => change({ ...next, toRead: undefined })} />
          {zoning.allowedBuildings.length > 0 && <>
            <h3>{say("Dopuszczone formy zabudowy", "Forms of building allowed")}</h3>
            <p><span lang="pl">{zoning.allowedBuildings.join(", ")}</span> <small>{say("(odczyt modelu bez cytatu, sprawdź w uchwale)", "(read by the model without a quote, in the words of the plan; check in the resolution)")}</small></p>
          </>}
          {zoning.conditions.length > 0 && <>
            <h3>{say("Inne warunki", "Other conditions")}</h3>
            <ul className="plain">{zoning.conditions.map((c) => <li key={c.text}>{c.verified ? c.text : <span className="bad">{c.text} {say("(bez potwierdzenia w tekście, pominięte)", "(not confirmed in the text, left out)")}</span>}{c.verified && <blockquote lang="pl">„{c.quote}” <cite>{say("str.", "p.")} {c.page}</cite></blockquote>}</li>)}</ul>
          </>}
          {review && <p className="note" data-testid="rate-review">{buildingType.trim()
            ? say(`Wskaźnika miejsc postojowych dla usług nie odczytano dla typu „${buildingType.trim()}”. Odczytaj uchwałę ponownie albo sprawdź wskaźnik i zatwierdź parametry.`, `The parking rate for services was not read for the type “${buildingType.trim()}”. Read the resolution again, or check the rate and confirm the parameters.`)
            : say("Wskaźnik miejsc postojowych dla usług odczytano bez typu zabudowy, a uchwała może mieć ich kilka. Wpisz typ w zakładce „Zamierzenie” i odczytaj ponownie albo sprawdź wskaźnik i zatwierdź parametry.", "The parking rate for services was read without a type of building, and a resolution can have several. Type it in the “Brief” tab and read again, or check the rate and confirm the parameters.")}</p>}
          {zoning.acceptedBy === "agent" && zoning.confirmed && <p className="note">{say("Agent przyjął te wartości sam. Porównaj je z cytatami, a błędną popraw.", "The agent accepted these values itself. Compare them with the quotes and correct a wrong one.")}</p>}
          {others.map((part) => {
            const own = zoningOf(zoning, part.id);
            const shown = own ?? zoningFromGeneralPlan(part.general);
            return (
              <section key={part.id} data-testid="other-zone">
                <h3>{first(areaName(card, part))}</h3>
                {!own && <p className="note">{say("Limitów tej strefy jeszcze nie odczytano. Odczytaj plan ponownie albo wpisz je.", "The limits of this zone have not been read. Read the plan again, or type them.")}</p>}
                {own?.unread && <p className="note">{own.unread}.</p>}
                <Limits zoning={shown} end={part.id} onChange={(next) => change({ ...zoning, others: [...(zoning.others ?? []).filter((o) => o.area !== part.id && others.some((p) => p.id === o.area)), { area: part.id, zoning: next }] })} />
                {shown.conditions.some((c) => c.verified) && <ul className="plain">{shown.conditions.filter((c) => c.verified).map((c) => <li key={c.text}>{c.text}</li>)}</ul>}
              </section>
            );
          })}
        </>
      )}
    </section>
    </StepView>
  );
}
