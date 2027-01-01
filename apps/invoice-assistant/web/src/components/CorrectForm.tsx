import { useSay } from "language/react";
import { type FormEvent, type InputHTMLAttributes, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useUnsaved } from "ui/react";
import { type Correction, type Invoice, type Line, OUT_OF_SCOPE, type OutOfScope, type Unsure, VAT_RATES, type VatRate } from "../../../shared/types";
import { groszeOf, MONEY, numberOf, PRICE, typed, typedMoney, typedPrice } from "./amounts";
import { send } from "./api";
import { leave } from "./leaving";
import { useAction } from "./useAction";
import { outOfScopeName, rateName } from "./words";

const REASONS = OUT_OF_SCOPE.filter((why) => why !== "currency");

export function CorrectForm({ invoice, onSaved, onCancel }: { invoice: Invoice; onSaved: () => void; onCancel: () => void }) {
  const say = useSay();
  const form = useRef<HTMLFormElement>(null);
  const { busy, error, run } = useAction();
  const nextRow = useRef(invoice.lines.length);
  const [rows, setRows] = useState<{ key: number; line?: Line }[]>(() => (invoice.lines.length ? invoice.lines.map((line, key) => ({ key, line })) : invoice.outOfScope.length ? [] : [{ key: -1 }]));
  const [currency, setCurrency] = useState(invoice.unsure.includes("currency") ? "" : invoice.currency);
  const [reasons, setReasons] = useState<OutOfScope[]>(invoice.outOfScope.filter((why) => why !== "currency"));
  const code = currency.trim().toUpperCase();
  const outside = (code.length === 3 && code !== "PLN") || reasons.length > 0;
  const unsure = new Set<Unsure>(invoice.unsure);
  const [isTyped, setTyped] = useState(false);
  useUnsaved(isTyped);

  /** A zero or the day of import may stand in for a value that was not read, and nobody may save it as one from the document. */
  const read = (name: Unsure, value: string) => (unsure.has(name) ? "" : value);
  /** A line has no list of its own of what was not read, only nothing in that place. */
  const lost = (value: number) => value === 0 && unsure.has("lines");

  useEffect(() => {
    const first = form.current?.querySelector<HTMLElement>("label.missing input") ?? form.current?.querySelector<HTMLElement>("input");
    first?.focus();
  }, []);

  const field = (name: string, label: string, value: string, { missing, note, ...rest }: InputHTMLAttributes<HTMLInputElement> & { missing?: Unsure; note?: string } = {}) => (
    <label className={missing && unsure.has(missing) ? "missing" : undefined}>
      <span>{label}{missing && unsure.has(missing) && <em> {say("nie odczytano", "not read")}</em>}{note && <small> {note}</small>}</span>
      <input name={name} defaultValue={value} autoComplete="off" maxLength={512} {...rest} />
    </label>
  );
  const amount = { inputMode: "decimal", required: true, pattern: MONEY, title: say("Kwota, na przykład 1234,56", "An amount, for example 1234.56") } as const;
  const ifGiven = say("puste, gdy jej nie podano", "empty when none is given");
  const price = { ...amount, pattern: PRICE };

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    const party = (side: string) => ({ name: text(`${side}.name`), taxId: text(`${side}.taxId`), address: text(`${side}.address`) });
    const correction: Correction = {
      number: text("number"), issuedOn: text("issuedOn"), soldOn: text("soldOn") || null, dueOn: text("dueOn") || null, seller: party("seller"), buyer: party("buyer"),
      currency: code, outOfScope: reasons, net: groszeOf(text("net")), vat: groszeOf(text("vat")), gross: groszeOf(text("gross")),
      lines: outside ? [] : rows.map(({ key }) => ({
        name: text(`${key}.name`), quantity: numberOf(text(`${key}.quantity`)), unit: text(`${key}.unit`), unitPrice: groszeOf(text(`${key}.unitPrice`)),
        vatRate: text(`${key}.vatRate`) as VatRate, net: groszeOf(text(`${key}.net`)), vat: groszeOf(text(`${key}.vat`)),
      })),
    };
    void run(async () => {
      await send<Invoice>(`invoices/${invoice.id}/correct`, correction);
      onSaved();
    });
  }

  const escape = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    leave(onCancel);
  };

  const side = (name: "seller" | "buyer", title: string) => (
    <fieldset>
      <legend>{title}</legend>
      {field(`${name}.name`, say("Nazwa", "Name"), invoice[name].name, { required: true, missing: name })}
      {field(`${name}.taxId`, say("NIP", "Tax no."), invoice[name].taxId, { type: "text", maxLength: 50, missing: `${name}TaxId` })}
      {field(`${name}.address`, say("Adres", "Address"), invoice[name].address)}
    </fieldset>
  );

  return (
    <form ref={form} className="correct" aria-label={say("Poprawianie wartości", "Correcting the values")} onSubmit={save} onInput={() => setTyped(true)} onKeyDown={escape}>
      <div className="fields">
        {field("number", say("Numer", "Number"), invoice.number, { required: true, missing: "number" })}
        {field("issuedOn", say("Wystawiona", "Issued"), read("issuedOn", invoice.issuedOn), { type: "date", required: true, missing: "issuedOn" })}
        {field("soldOn", say("Sprzedaż", "Sold"), invoice.soldOn ?? "", { type: "date", missing: "soldOn", note: ifGiven })}
        {field("dueOn", say("Termin płatności", "Payment due"), invoice.dueOn ?? "", { type: "date", missing: "dueOn", note: ifGiven })}
      </div>
      {side("seller", say("Sprzedawca", "Seller"))}
      {side("buyer", say("Nabywca", "Buyer"))}
      <fieldset>
        <legend>{say("Razem", "Total")}</legend>
        <div className="fields">
          {field("net", say("Netto", "Net"), read("net", typedMoney(invoice.net)), { ...amount, missing: "net" })}
          {field("vat", "VAT", read("vat", typedMoney(invoice.vat)), { ...amount, missing: "vat" })}
          {field("gross", say("Brutto", "Gross"), read("gross", typedMoney(invoice.gross)), { ...amount, missing: "gross" })}
          <label className={unsure.has("currency") ? "missing" : undefined}>
            <span>{say("Waluta", "Currency")}{unsure.has("currency") && <em> {say("nie odczytano", "not read")}</em>}</span>
            <input value={currency} required maxLength={3} pattern="[A-Za-z]{3}" title={say("Trzy litery, na przykład PLN", "Three letters, for example PLN")} autoComplete="off" onChange={({ target }) => setCurrency(target.value)} />
          </label>
        </div>
      </fieldset>
      <fieldset>
        <legend>{say("Poza zakresem", "Out of scope")}</legend>
        <div className="reasons">
          {REASONS.map((why) => (
            <label key={why}><input type="checkbox" checked={reasons.includes(why)} onChange={({ target }) => setReasons((before) => (target.checked ? [...before, why] : before.filter((one) => one !== why)))} />{outOfScopeName(say)[why]}</label>
          ))}
        </div>
      </fieldset>
      {outside ? <p className="q">{say("Faktura poza zakresem nie ma tu pozycji. Zostają w oryginale.", "An invoice out of scope has no items here. They stay in the original.")}</p> : (
        <fieldset className={unsure.has("lines") ? "missing" : undefined}>
          <legend>{say("Pozycje", "Items")}{unsure.has("lines") && <em> {say("sprawdź puste pola", "check the empty fields")}</em>}</legend>
          {rows.map(({ key, line }, at) => (
            <div key={key} className="line" role="group" aria-label={`${say("Pozycja", "Item")} ${at + 1}`}>
              {field(`${key}.name`, say("Nazwa", "Name"), line?.name ?? "", { required: true })}
              {field(`${key}.quantity`, say("Ilość", "Quantity"), line?.quantity ? typed(line.quantity) : "", { ...price, title: say("Liczba, na przykład 1,5", "A number, for example 1.5") })}
              {field(`${key}.unit`, say("Jednostka", "Unit"), line?.unit ?? "", { maxLength: 50 })}
              {field(`${key}.unitPrice`, say("Cena netto", "Net price"), line && !lost(line.unitPrice) ? typedPrice(line.unitPrice) : "", price)}
              <label><span>{say("Stawka VAT", "VAT rate")}</span>
                <select name={`${key}.vatRate`} defaultValue={line?.vatRate ?? "23"}>{VAT_RATES.map((rate) => <option key={rate} value={rate}>{rateName(say, rate)}</option>)}</select>
              </label>
              {field(`${key}.net`, say("Netto", "Net"), line && !lost(line.net) ? typedMoney(line.net) : "", amount)}
              {field(`${key}.vat`, "VAT", line && !lost(line.net) ? typedMoney(line.vat) : "", amount)}
              <button type="button" className="s" disabled={rows.length === 1} aria-label={`${say("Usuń pozycję", "Remove item")} ${at + 1}`} onClick={() => { setTyped(true); setRows(rows.filter((row) => row.key !== key)); }}>{say("Usuń", "Remove")}</button>
            </div>
          ))}
          <button type="button" onClick={() => { setTyped(true); setRows([...rows, { key: nextRow.current++ }]); }}>{say("Dodaj pozycję", "Add an item")}</button>
        </fieldset>
      )}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="saving row">
        <button type="submit" className="main" disabled={busy}>{say("Zapisz wartości", "Save the values")}</button>
        <button type="button" disabled={busy} onClick={() => leave(onCancel)}>{say("Anuluj", "Cancel")}</button>
      </div>
    </form>
  );
}
