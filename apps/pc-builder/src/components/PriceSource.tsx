import { type FormEvent, useState } from "react";
import type { Part } from "@/lib/types";
import type { MyPrice } from "./storage";

interface Props {
  part: Part;
  mine: MyPrice | undefined;
  where: string;
  sample?: boolean;
  onPrice: (id: string, price: number | null) => void;
}

/** Only a link that the user opens: Ceneo does not allow programs to use its search. */
export const shopSearch = (name: string) => `https://www.ceneo.pl/;szukaj-${encodeURIComponent(name.replace(/[^\p{L}\p{N}.+-]+/gu, " ").trim()).replaceAll("%20", "+")}`;

export function PriceSource({ part, mine, where, sample, onPrice }: Props) {
  const [open, setOpen] = useState(false);
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const price = Number(String(new FormData(event.currentTarget).get("price")).replace(/\s|zł/g, "").replace(",", "."));
    if (!(price > 0 && price <= 100_000)) return;
    onPrice(part.id, Math.round(price * 100) / 100);
    setOpen(false);
  };
  return (
    <div className="source">
      <span className={mine ? "tag mine" : "tag"}>{mine ? `Twoja cena z ${mine.on.split("-").reverse().slice(0, 2).join(".")}` : part.price === null ? "brak ceny" : part.kind === "cooler" ? "cena z polskiego sklepu" : sample ? "cena przykładowa" : "szacunek z USA"}</span>
      <a href={shopSearch(part.name)} target="_blank" rel="noreferrer noopener">Sprawdź cenę w Polsce</a>
      <button type="button" className="link" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`${mine ? "Zmień cenę" : "Wpisz cenę"}: ${part.name}, ${where}`}>{mine ? "Zmień cenę" : "Wpisz cenę"}</button>
      {mine && <button type="button" className="link" onClick={() => onPrice(part.id, null)} aria-label={`Usuń moją cenę: ${part.name}, ${where}`}>Usuń</button>}
      {part.source && <a href={part.source} target="_blank" rel="noreferrer noopener">parametry</a>}
      {open && <form onSubmit={save}><input name="price" inputMode="decimal" autoFocus aria-label="Moja cena w złotych" placeholder="np. 1299" defaultValue={mine?.price ?? ""} pattern="[0-9][0-9 ]*([.,][0-9]{1,2})?( ?zł)?" required /><button type="submit">Zapisz</button></form>}
    </div>
  );
}
