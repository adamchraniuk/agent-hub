import { useSay } from "language/react";
import { type FormEvent, useEffect, useState } from "react";
import { useUnsaved } from "ui/react";
import { bareTaxId, isPolishTaxId } from "../../../shared/taxId";
import { type Company, type Import, type Joined, MAX_COMPANIES, MAX_NAME } from "../../../shared/types";
import { send } from "./api";
import { useAction } from "./useAction";

type Name = "seller" | "buyer";

/** Both sides of an Invoice that nobody in the Office has. The person picks the one whose books they keep. */
export function CompanyForm({ id, sides, companies, onJoined }: { id: string; sides: NonNullable<Import["sides"]>; companies: Company[]; onJoined: (joined: Joined) => void }) {
  const say = useSay();
  const { busy, error, run, clear } = useAction();
  const [picked, setPicked] = useState<Name>();
  const [name, setName] = useState("");
  const [taxId, setTaxId] = useState("");
  const [done, setDone] = useState<Joined>();
  useUnsaved(!done && !!picked && (name !== sides[picked].name.slice(0, MAX_NAME) || taxId !== sides[picked].taxId));
  useEffect(() => { if (done) onJoined(done); }, [done]);
  const names: Record<Name, string> = { seller: say("Sprzedawca", "Seller"), buyer: say("Nabywca", "Buyer") };

  function pick(side: Name) {
    clear();
    setPicked(side);
    setName(sides[side].name.slice(0, MAX_NAME));
    setTaxId(sides[side].taxId);
  }
  function save(event: FormEvent) {
    event.preventDefault();
    void run(async () => setDone(await send<Joined>(`imports/${id}/company`, { side: picked, name, taxId })));
  }

  const typed = bareTaxId(taxId.trim());
  const right = isPolishTaxId(typed);
  const known = companies.find((company) => company.taxId === typed);
  const advice = !typed ? say("NIP-u nie odczytano. Przepisz go z dokumentu.", "The tax number was not read. Copy it from the document.")
    : !right ? say("Cyfra kontrolna się nie zgadza. Sprawdź NIP na dokumencie i popraw.", "The check digit is wrong. Check the number on the document and correct it.")
    : known ? `${say("Ta firma jest już w biurze, więc faktura trafi do niej", "This company is already in the office, so the invoice goes to it")}: ${known.name}.` : "";
  return (
    <form className="joining" aria-label={say("Nowa firma z faktury", "A new company from the invoice")} onSubmit={save}>
      <div className="pick2" role="radiogroup" aria-label={say("Strona faktury", "Side of the invoice")}>
        {(["seller", "buyer"] as const).map((side) => (
          <label key={side} className={sides[side].canBeAdded ? undefined : "off"}>
            <input type="radio" name={`side-${id}`} checked={picked === side} disabled={!sides[side].canBeAdded || busy} onChange={() => pick(side)} />
            <span>
              <small>{names[side]}</small>
              <b lang="pl">{sides[side].name || say("nazwy nie odczytano", "the name was not read")}</b>
              <small>{sides[side].taxId ? `${say("NIP", "Tax no.")} ${sides[side].taxId}` : sides[side].canBeAdded ? say("NIP-u nie odczytano", "tax number not read") : say("bez NIP-u", "no tax number")}</small>
              {sides[side].address && <small lang="pl">{sides[side].address}</small>}
              {!sides[side].canBeAdded && <small>{say("Bez polskiego NIP-u nie może być firmą w biurze.", "Without a Polish tax number it cannot be a company of the office.")}</small>}
            </span>
          </label>
        ))}
      </div>
      {picked && (
        <>
          <div className="fields">
            <label className="f">{say("Nazwa firmy", "Name of the company")}<input value={name} required maxLength={MAX_NAME} disabled={busy} autoComplete="off" onChange={({ target }) => setName(target.value)} /></label>
            <label className="f">{say("NIP", "Tax no.")}<input value={taxId} required maxLength={50} disabled={busy} autoComplete="off" inputMode="numeric" aria-invalid={!right} aria-describedby={`advice-${id}`} onChange={({ target }) => setTaxId(target.value)} /></label>
          </div>
          <p id={`advice-${id}`} role="status" className={right ? "q" : "error"}>{advice}</p>
          {error && <p role="alert" className="error">{error}</p>}
          <div className="row"><button type="submit" className="main" disabled={busy || !right || !name.trim()}>{busy ? say("Dodaję…", "Adding…") : known ? say("Dodaj fakturę do tej firmy", "Add the invoice to this company") : say("Dodaj firmę i fakturę", "Add the company and the invoice")}</button></div>
          <p className="q">{say(`Inne pliki, które czekają na tę firmę, wejdą razem z nią. Biuro może mieć najwyżej ${MAX_COMPANIES} firm.`, `Other files that wait for this company come in with it. An office can have at most ${MAX_COMPANIES} companies.`)}</p>
        </>
      )}
    </form>
  );
}
