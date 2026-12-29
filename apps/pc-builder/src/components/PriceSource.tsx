import { say } from "language";
import { type FormEvent, useState } from "react";
import { day } from "@/lib/day";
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
    const price = Number(String(new FormData(event.currentTarget).get("price")).replace(/\s|zł|,(?=\d{3}(?!\d))/g, "").replace(",", "."));
    if (!(price > 0 && price <= 100_000)) return;
    onPrice(part.id, Math.round(price * 100) / 100);
    setOpen(false);
  };
  return (
    <div className="source">
      <span className={mine ? "tag mine" : "tag"}>{mine ? say(`Twoja cena z ${day(mine.on, false)}`, `Your price from ${day(mine.on, false)}`) : part.price === null ? say("brak ceny", "no price") : part.kind === "cooler" ? say("cena z polskiego sklepu", "price from a Polish shop") : sample ? say("cena przykładowa", "sample price") : say("szacunek z USA", "estimate from the US")}</span>
      <a href={shopSearch(part.name)} target="_blank" rel="noreferrer noopener">{say("Sprawdź cenę w Polsce", "Check the price in Poland")}</a>
      <button type="button" className="link" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`${mine ? say("Zmień cenę", "Change the price") : say("Wpisz cenę", "Enter a price")}: ${part.name}, ${where}`}>{mine ? say("Zmień cenę", "Change the price") : say("Wpisz cenę", "Enter a price")}</button>
      {mine && <button type="button" className="link" onClick={() => onPrice(part.id, null)} aria-label={say(`Usuń moją cenę: ${part.name}, ${where}`, `Remove my price: ${part.name}, ${where}`)}>{say("Usuń", "Remove")}</button>}
      {part.source && <a href={part.source} target="_blank" rel="noreferrer noopener">{say("parametry", "specifications")}</a>}
      {open && <form onSubmit={save}><input name="price" inputMode="decimal" autoFocus aria-label={say("Moja cena w złotych", "My price in złoty")} placeholder={say("np. 1299", "e.g. 1299")} defaultValue={mine?.price ?? ""} pattern="[0-9][0-9 ]*(,[0-9]{3})*([.,][0-9]{1,2})?( ?zł)?" required /><button type="submit">{say("Zapisz", "Save")}</button></form>}
    </div>
  );
}
