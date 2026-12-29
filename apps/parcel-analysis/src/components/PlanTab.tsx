import type { Both } from "language";
import { useLanguage, useSay } from "language/react";
import { checkedByUser, discrepancies, discrepancyText, rateNeedsReview } from "@/lib/agent/zoning";
import type { ParcelCard, Zoning, ZoningKey } from "@/lib/types";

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
  onRead: () => void;
  onManual: () => void;
  onChange: (z: Zoning) => void;
}

export function PlanTab({ card, zoning, buildingType, canRead, message, busy, zoneSymbol, onZone, withLines, onLines, onRead, onManual, onChange }: Props) {
  const say = useSay();
  const language = useLanguage();
  const local = Boolean((card.localPlan?.zone || card.localPlan?.drawing) && card.localPlan.documentUrl);
  const fromDrawing = local && !card.localPlan!.zone;
  const review = zoning !== null && rateNeedsReview(zoning, buildingType);
  return (
    <section>
      <h2>{say("Parametry zabudowy", "Limits for building")}</h2>
      {fromDrawing
        ? <p>{say("Gmina podaje strefy tego planu tylko na rysunku. Model odczyta z niego symbol strefy i linie zabudowy, a potem limity z uchwały. Kod sprawdza, czy symbol i cytaty są w uchwale. Ty zatwierdzasz wartości.", "The municipality gives the zones of this plan only on a drawing. The model reads the zone symbol and the building lines from it, and then the limits from the resolution. Code checks that the symbol and the quotes are in the resolution. You confirm the values.")}</p>
        : local
        ? <p>{say(`Model odczytuje uchwałę dla strefy ${card.localPlan!.zone}. Kod sprawdza, czy każdy cytat jest w dokumencie. Ty zatwierdzasz wartości.`, `The model reads the resolution for zone ${card.localPlan!.zone}. Code checks that each quote is in the document. You confirm the values.`)}</p>
        : <p>{card.failed.includes("localPlans") ? say("Nie sprawdzono planów miejscowych.", "Local plans were not checked.") : card.localPlan ? say("Plan obowiązuje, ale do odczytania uchwały potrzebny jest symbol strefy.", "A plan is in force, but reading the resolution needs the zone symbol.") : say("Nie ma uchwały do odczytania.", "There is no resolution to read.")} {say("Wartości z planu ogólnego są punktem wyjścia, a brakujące wpisz jako założenia.", "The values of the general plan are a starting point. Type the missing ones as assumptions.")}</p>}
      {card.localPlan?.zoneByUser && <div className="field">
        <label htmlFor="zone">{say("Symbol strefy z rysunku planu", "Zone symbol from the drawing of the plan")}</label>
        <input id="zone" maxLength={40} placeholder={card.localPlan.zoneRead ?? say("np. 3MN", "e.g. 3MN")} value={zoneSymbol} onChange={(e) => onZone(e.target.value)} />
        {card.localPlan.documentUrl && <p><small>{card.localPlan.zoneRead ? say("Odczytał go model. Porównaj go z warstwą „Rysunek planu”, a błędny popraw tutaj.", "The model read it. Compare it with the layer “Drawing of the plan” and correct a wrong one here.") : say("Żadna publiczna usługa go tu nie podaje.", "No public service gives it here.")} <a href={card.localPlan.documentUrl} target="_blank" rel="noreferrer">{say("Otwórz uchwałę", "Open the resolution")}</a></small></p>}
        {card.readLines && <label><input type="checkbox" checked={withLines} onChange={(e) => onLines(e.target.checked)} /> {say(`Użyj linii zabudowy odczytanych przez model (${card.readLines.lines.length})`, `Use the building lines that the model read (${card.readLines.lines.length})`)}</label>}
      </div>}
      {zoning?.unread && <p className="warn">{zoning.unread}. {say("Wartości przepisz ręcznie.", "Copy the values by hand.")}</p>}
      <div className="row">
        <button type="button" className={zoning ? "" : "primary"} disabled={busy || (local && !canRead)} onClick={onRead}>{busy ? say("Czytam…", "Reading…") : fromDrawing ? say("Odczytaj rysunek i uchwałę", "Read the drawing and the resolution") : local ? (zoning ? say("Odczytaj ponownie", "Read again") : say("Odczytaj uchwałę", "Read the resolution")) : say("Wczytaj wartości z planu ogólnego", "Load values from the general plan")}</button>
        {local && !zoning && <button type="button" onClick={onManual}>{say("Wpisz ręcznie", "Type by hand")}</button>}
      </div>
      {local && !canRead && <p className="warn">{message}</p>}
      {zoning && (
        <>
          {discrepancies(zoning, card.localPlan ? card.generalPlan : null).map((d) => (
            <p key={d.label} className="warn" data-testid="discrepancy">{discrepancyText(d)} {say("Trzeba ustalić, który limit obowiązuje.", "It has to be settled which limit applies.")}</p>
          ))}
          <div className="fields">
            {FIELDS.map(([key, label, unit]) => {
              const quote = zoning.quotes.find((q) => q.key === key);
              return (
                <div key={key} className="field">
                  <label htmlFor={key}>{label[language]}</label>
                  <span className="input"><input id={key} type="number" step="any" min={0} value={zoning.values[key] ?? ""} placeholder={say("brak", "none")}
                    onChange={(e) => onChange({ ...zoning, confirmed: false, acceptedBy: undefined, values: { ...zoning.values, [key]: e.target.value === "" ? null : Number(e.target.value) } })} />{unit}</span>
                  {quote?.quote && (quote.verified
                    ? <blockquote lang="pl">„{quote.quote}” <cite>{say("str.", "p.")} {quote.page}</cite></blockquote>
                    : <p className="bad">{say(`Odrzucono odczyt „${quote.value}”: cytatu z tą liczbą nie ma w uchwale.`, `The reading “${quote.value}” was rejected: the resolution has no quote with this number.`)}</p>)}
                </div>
              );
            })}
          </div>
          {zoning.allowedBuildings.length > 0 && <>
            <h3>{say("Dopuszczone formy zabudowy", "Forms of building allowed")}</h3>
            <p><span lang="pl">{zoning.allowedBuildings.join(", ")}</span> <small>{say("(odczyt modelu bez cytatu, sprawdź w uchwale)", "(read by the model without a quote, in the words of the plan; check in the resolution)")}</small></p>
          </>}
          {zoning.conditions.length > 0 && <>
            <h3>{say("Inne warunki", "Other conditions")}</h3>
            <ul className="plain">{zoning.conditions.map((c) => <li key={c.text}>{c.verified ? c.text : <span className="bad">{c.text} {say("(bez potwierdzenia w tekście, pominięte)", "(not confirmed in the text, left out)")}</span>}{c.verified && <blockquote lang="pl">„{c.quote}” <cite>{say("str.", "p.")} {c.page}</cite></blockquote>}</li>)}</ul>
          </>}
          {review && <p className="warn" data-testid="rate-review">{buildingType.trim()
            ? say(`Wskaźnika miejsc postojowych dla usług nie odczytano dla typu „${buildingType.trim()}”. Odczytaj uchwałę ponownie albo sprawdź wskaźnik i zatwierdź parametry.`, `The parking rate for services was not read for the type “${buildingType.trim()}”. Read the resolution again, or check the rate and confirm the parameters.`)
            : say("Wskaźnik miejsc postojowych dla usług odczytano bez typu zabudowy, a uchwała może mieć ich kilka. Wpisz typ w zakładce „Zamierzenie” i odczytaj ponownie albo sprawdź wskaźnik i zatwierdź parametry.", "The parking rate for services was read without a type of building, and a resolution can have several. Type it in the “Brief” tab and read again, or check the rate and confirm the parameters.")}</p>}
          {zoning.acceptedBy === "agent" && zoning.confirmed && <p className="warn">{say("Agent przyjął te wartości sam. Porównaj je z cytatami, a błędną popraw.", "The agent accepted these values itself. Compare them with the quotes and correct a wrong one.")}</p>}
          {checkedByUser(zoning) && !review
            ? <p className="good" role="status">{say("Zatwierdzone. Zmiana wartości cofnie zatwierdzenie.", "Confirmed. Changing a value takes the confirmation back.")}</p>
            : <button type="button" className="primary" onClick={() => onChange({ ...zoning, confirmed: true, acceptedBy: undefined, rateUse: buildingType.trim() })}>{say("Zatwierdź parametry", "Confirm the parameters")}</button>}
        </>
      )}
    </section>
  );
}
