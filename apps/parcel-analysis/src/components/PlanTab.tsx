import { checkedByUser, discrepancies, discrepancyText, rateNeedsReview } from "@/lib/agent/zoning";
import type { ParcelCard, Zoning, ZoningKey } from "@/lib/types";

const FIELDS: [ZoningKey, string, string][] = [
  ["maxCoverage", "Powierzchnia zabudowy, maks.", "%"],
  ["maxFloorAreaRatio", "Intensywność zabudowy, maks.", ""],
  ["minGreen", "Powierzchnia biologicznie czynna, min.", "%"],
  ["maxHeight", "Wysokość budynku, maks.", "m"],
  ["parkingPerDwelling", "Miejsca postojowe na lokal", ""],
  ["parkingPer1000", "Miejsca na 1000 m² usług", ""],
];

interface Props {
  card: ParcelCard;
  zoning: Zoning | null;
  buildingType: string;
  canRead: boolean;
  message: string;
  busy: boolean;
  zoneSymbol: string;
  onZone: (symbol: string) => void;
  onRead: () => void;
  onManual: () => void;
  onChange: (z: Zoning) => void;
}

export function PlanTab({ card, zoning, buildingType, canRead, message, busy, zoneSymbol, onZone, onRead, onManual, onChange }: Props) {
  const local = Boolean(card.localPlan?.zone && card.localPlan.documentUrl);
  const review = zoning !== null && rateNeedsReview(zoning, buildingType);
  return (
    <section>
      <h2>Parametry zabudowy</h2>
      {local
        ? <p>Model odczytuje uchwałę dla strefy {card.localPlan!.zone}. Kod sprawdza, czy każdy cytat jest w dokumencie. Ty zatwierdzasz wartości.</p>
        : <p>{card.failed.includes("localPlans") ? "Nie sprawdzono planów miejscowych." : card.localPlan ? "Plan obowiązuje, ale do odczytania uchwały potrzebny jest symbol strefy." : "Nie ma uchwały do odczytania."} Wartości z planu ogólnego są punktem wyjścia, a brakujące wpisz jako założenia.</p>}
      {card.localPlan?.zoneByUser && <div className="field">
        <label htmlFor="zone">Symbol strefy z rysunku planu</label>
        <input id="zone" maxLength={40} placeholder="np. 3MN" value={zoneSymbol} onChange={(e) => onZone(e.target.value)} />
        {card.localPlan.documentUrl && <p><small>Żadna publiczna usługa go tu nie podaje. <a href={card.localPlan.documentUrl} target="_blank" rel="noreferrer">Otwórz uchwałę</a></small></p>}
      </div>}
      {zoning?.unread && <p className="warn">{zoning.unread}. Wartości przepisz ręcznie.</p>}
      <div className="row">
        <button type="button" className={zoning ? "" : "primary"} disabled={busy || (local && !canRead)} onClick={onRead}>{busy ? "Czytam…" : local ? (zoning ? "Odczytaj ponownie" : "Odczytaj uchwałę") : "Wczytaj wartości z planu ogólnego"}</button>
        {local && !zoning && <button type="button" onClick={onManual}>Wpisz ręcznie</button>}
      </div>
      {local && !canRead && <p className="warn">{message}</p>}
      {zoning && (
        <>
          {discrepancies(zoning, card.localPlan ? card.generalPlan : null).map((d) => (
            <p key={d.label} className="warn" data-testid="discrepancy">{discrepancyText(d)} Trzeba ustalić, który limit obowiązuje.</p>
          ))}
          <div className="fields">
            {FIELDS.map(([key, label, unit]) => {
              const quote = zoning.quotes.find((q) => q.key === key);
              return (
                <div key={key} className="field">
                  <label htmlFor={key}>{label}</label>
                  <span className="input"><input id={key} type="number" step="any" min={0} value={zoning.values[key] ?? ""} placeholder="brak"
                    onChange={(e) => onChange({ ...zoning, confirmed: false, acceptedBy: undefined, values: { ...zoning.values, [key]: e.target.value === "" ? null : Number(e.target.value) } })} />{unit}</span>
                  {quote?.quote && (quote.verified
                    ? <blockquote>„{quote.quote}” <cite>str. {quote.page}</cite></blockquote>
                    : <p className="bad">Odrzucono odczyt „{quote.value}”: cytatu z tą liczbą nie ma w uchwale.</p>)}
                </div>
              );
            })}
          </div>
          {zoning.allowedBuildings.length > 0 && <>
            <h3>Dopuszczone formy zabudowy</h3>
            <p>{zoning.allowedBuildings.join(", ")} <small>(odczyt modelu bez cytatu, sprawdź w uchwale)</small></p>
          </>}
          {zoning.conditions.length > 0 && <>
            <h3>Inne warunki</h3>
            <ul className="plain">{zoning.conditions.map((c) => <li key={c.text}>{c.verified ? c.text : <span className="bad">{c.text} (bez potwierdzenia w tekście, pominięte)</span>}{c.verified && <blockquote>„{c.quote}” <cite>str. {c.page}</cite></blockquote>}</li>)}</ul>
          </>}
          {review && <p className="warn" data-testid="rate-review">{buildingType.trim()
            ? `Wskaźnika miejsc postojowych dla usług nie odczytano dla typu „${buildingType.trim()}”. Odczytaj uchwałę ponownie albo sprawdź wskaźnik i zatwierdź parametry.`
            : "Wskaźnik miejsc postojowych dla usług odczytano bez typu zabudowy, a uchwała może mieć ich kilka. Wpisz typ w zakładce „Zamierzenie” i odczytaj ponownie albo sprawdź wskaźnik i zatwierdź parametry."}</p>}
          {zoning.acceptedBy === "agent" && zoning.confirmed && <p className="warn">Agent przyjął te wartości sam. Porównaj je z cytatami, a błędną popraw.</p>}
          {checkedByUser(zoning) && !review
            ? <p className="good" role="status">Zatwierdzone. Zmiana wartości cofnie zatwierdzenie.</p>
            : <button type="button" className="primary" onClick={() => onChange({ ...zoning, confirmed: true, acceptedBy: undefined, rateUse: buildingType.trim() })}>Zatwierdź parametry</button>}
        </>
      )}
    </section>
  );
}
