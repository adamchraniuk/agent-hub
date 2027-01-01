"use client";

import { useSay } from "language/react";
import { Fragment, useEffect, useRef, useState } from "react";
import { useUnsaved } from "ui/react";
import { parseRefusal } from "@/lib/agents/vendor/northdesk/refusal";
import { collectKnowledge, salesDocument, type SalesDocument, type SalesMessage } from "@/lib/agents/vendor/northdesk/salesChat";
import { isRefused, MOST, type OfferItem, quantityIn, type Shop, type ShopTab, sumOf } from "@/lib/northdeskShop";
import { lostWords } from "./NorthdeskCards";
import { date, money, productName, quantity, unitLabel } from "./northdeskFormat";
import { Confirmation, type Decision, orderTone, orderWord, RequestSheet, requestTone, requestWord } from "./NorthdeskOrder";
import { StockTag } from "./StockTag";

interface Props {
  shop: Shop;
  thread: SalesMessage[];
  tab: ShopTab;
  /** A request that the person opened. Without it the tab shows the order in hand. */
  request?: string;
  onTab: (tab: ShopTab, request?: string) => void;
  /** The agent works, or a message is on its way. */
  busy: boolean;
  lost: boolean;
  decisionOf: (messageId: string, approvalId: string) => Decision;
  /** Sends a sentence to the agent. True when the hub took it. */
  onAsk: (text: string) => Promise<boolean>;
}

type Row = OfferItem & { typed: string };

export function ShopWindow({ shop, thread, tab, request, onTab, busy, lost, decisionOf, onAsk }: Props) {
  const say = useSay();
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [sentAs, setSentAs] = useState("");
  const [paper, setPaper] = useState<SalesDocument | null>(null);
  const body = useRef<HTMLDivElement>(null);

  const rows: Row[] = shop.offer.map((item) => {
    const text = typed[item.key] ?? (item.quantity === undefined ? "" : String(item.quantity));
    return { ...item, typed: text, quantity: quantityIn(text) };
  });
  const changed = rows.filter((row, i) => row.typed !== String(shop.offer[i]!.quantity ?? ""));
  const wrong = rows.filter((row) => row.typed.trim() !== "" && row.quantity === undefined);
  const toCheck = changed.filter((row) => row.quantity);
  const wanted = rows.filter((row) => row.quantity);
  const amounts = JSON.stringify(rows.map(({ key, typed: text }) => [key, text]));
  useUnsaved(changed.length > 0 && amounts !== sentAs);

  const part = shop.order?.part;
  const waiting = part?.state === "approval-requested" ? part : null;
  const refused = !!part && isRefused(part);
  const sent = part?.state === "output-available" ? part.output.request : null;
  const confirmed = part?.state === "approval-responded" && part.approval.approved;
  const sending = confirmed && !lost;
  const locked = busy || !!waiting || sending;
  const sum = sumOf(rows);
  const listed = (items: Row[]) => items.map((row) => `${productName(row.product)}: ${quantity(row.quantity!, row.product)}`).join("; ");
  /** A unit may be an abbreviation with its own full stop. */
  const ended = (text: string) => (text.endsWith(".") ? text : `${text}.`);
  const ask = async (text: string) => { if (await onAsk(text)) setSentAs(amounts); };

  // The button that was clicked is gone, and the keyboard would start again from the top of the page.
  const step = `${part?.state}${shop.order?.messageId}`;
  useEffect(() => { if (document.activeElement === document.body) body.current?.focus({ preventScroll: true }); }, [step]);

  const why = waiting ? say("Zamówienie czeka na Twoją decyzję. Żeby zmienić ilości, najpierw je anuluj.", "The order waits for your decision. To change quantities, cancel it first.")
    : busy || sending ? say("Agent pracuje. Poczekaj na odpowiedź.", "The agent works. Wait for the answer.") : "";
  const total = (
    <div aria-live="polite"><small>{say("Razem netto", "Total net")}</small><p className="huge num">{money(sum)}</p>
      {toCheck.length > 0 && <p className="quiet"><span className="tag warn">{say("Podgląd", "Preview")}</span> {say("Suma z ceny za sztukę. Ilości i termin sprawdzi agent.", "A sum from the unit price. The agent checks the quantities and the date.")}</p>}</div>
  );
  const invalid = wrong.length > 0 && <p className="issue bad">{say(`Wpisz całą liczbę od 0 do ${MOST}: `, `Write a whole number from 0 to ${MOST}: `)}{wrong.map(({ product }) => productName(product)).join(", ")}.</p>;

  const nothing = (title: string, text: string, sentence?: { label: string; text: string }) => (
    <section className="shop-empty"><h3>{title}</h3><p>{text}</p>{sentence && <button type="button" disabled={locked} onClick={() => void ask(sentence.text)}>{sentence.label}</button>}{sentence && why && <p className="quiet">{why}</p>}</section>
  );

  const offer = () => {
    if (!rows.length) return nothing(say("Nie ma jeszcze oferty", "There is no offer yet"), say("Napisz agentowi, czego potrzebujesz i ile.", "Write to the agent what you need and how much."));
    const short = wanted.filter(({ quantity: q, product }) => q! > product.available).length;
    return (
      <div className="shop">
        <section aria-label={say("Produkty z oferty", "Products of the offer")}>
          <h3>{!wanted.length ? say("Podaj ilości", "Give quantities") : !short ? say("Wszystko jest od ręki", "Everything is in stock") : wanted.length === 1 ? say("Od ręki nie ma całej ilości", "The whole quantity is not in stock") : say(`Od ręki brakuje części: ${short} z ${wanted.length} produktów`, `Not all in stock: ${short} of ${wanted.length} products`)}</h3>
          <ul className="shop-items">{rows.map((row, i) => {
            const { product, check } = row;
            const asIs = row.typed === String(shop.offer[i]!.quantity ?? "") && check.requestedQuantity === row.quantity;
            const missing = row.quantity ? Math.max(0, row.quantity - product.available) : 0;
            return (
              <li key={product.sku}>
                <div><span className="what"><strong>{productName(product)}</strong><small>{money(product.unitPrice)} / {unitLabel(product)}, {say("na stanie", "in stock")} {product.available}</small></span>
                  <StockTag product={product} quantity={row.quantity} check={check} />
                  <label><span className="vh">{say("Ilość:", "Quantity:")} {productName(product)}</span><input inputMode="numeric" autoComplete="off" value={row.typed} disabled={locked} aria-invalid={wrong.includes(row) || undefined} onChange={(e) => setTyped((all) => ({ ...all, [row.key]: e.target.value }))} /></label>
                  <b className="num">{row.quantity === undefined ? "—" : money(sumOf([row]))}</b></div>
                {missing > 0 && <p className="quiet">{ended(say(`Od ręki brakuje: ${quantity(missing, product)}`, `Not in stock: ${quantity(missing, product)}`))} {!asIs ? say("Termin poda agent, gdy sprawdzi tę ilość.", "The agent gives the date when it has checked this quantity.") : check.orderOption ? say(`Całość do wysłania ${date(check.orderOption.expectedDate)}.`, `All of it ships ${date(check.orderOption.expectedDate)}.`) : say("Tej części nie da się zamówić.", "This part cannot be ordered.")}</p>}
                {missing > 0 && check.alternatives?.map((other) => <p className="quiet" key={other.sku}>{say("Zamiennik:", "Substitute:")} {productName(other)}, {money(other.unitPrice)}, {say("na stanie", "in stock")} {other.available}</p>)}
              </li>
            );
          })}</ul>
          {invalid}
        </section>
        <aside>
          {total}
          <div className="actions">
            {toCheck.length > 0 && <button type="button" className="main" disabled={locked || wrong.length > 0} onClick={() => void ask(ended(`${say("Sprawdź dostępność:", "Check the availability:")} ${listed(toCheck)}`))}>{say("Sprawdź te ilości", "Check these quantities")}</button>}
            <button type="button" className={toCheck.length ? "" : "main"} disabled={!part && !wanted.length} onClick={() => onTab("order")}>{sent && !shop.fresh && !changed.length ? say("Zobacz zamówienie", "See the order") : say("Przejdź do zamówienia", "Go to the order")}</button>
          </div>
          <p className="quiet">{why || (sent && !shop.fresh ? say(`Te produkty są w prośbie ${sent.id}.`, `These products are in the request ${sent.id}.`) : say("To nie jest jeszcze zamówienie.", "This is not an order yet."))}</p>
        </aside>
      </div>
    );
  };

  const prepare = () => {
    if (!wanted.length) return nothing(say("Nie ma jeszcze zamówienia", "There is no order yet"), say("Najpierw zapytaj agenta o produkty i ich ilości.", "First ask the agent about the products and their quantities."));
    const chosen = paper ?? (part?.type === "tool-requestOrder" && part.state !== "input-streaming" && part.state !== "output-error" ? salesDocument(part.input, collectKnowledge(thread)) : "invoice");
    const skipped = rows.filter((row) => row.quantity === 0);
    return (
      <div className="shop">
        <section aria-label={say("Nowe zamówienie", "New order")}>
          <h3>{say("Przygotuj zamówienie", "Prepare the order")}</h3>
          <ul className="lines">{wanted.map((row) => <li key={row.product.sku}><span><strong>{productName(row.product)}</strong><small>{quantity(row.quantity!, row.product)} × {money(row.product.unitPrice)}</small></span><span className="money">{money(sumOf([row]))}</span></li>)}</ul>
          <fieldset className="row"><legend className="q">{say("Dokument", "Document")}</legend>{(["invoice", "receipt"] as const).map((kind) => <label className="c" key={kind}><input type="radio" name="shop-paper" checked={chosen === kind} disabled={locked} onChange={() => setPaper(kind)} />{kind === "invoice" ? say("faktura VAT", "VAT invoice") : say("paragon", "receipt")}</label>)}</fieldset>
          <p className="quiet">{say("Bez numeru NIP Northdesk wystawia paragon.", "Without a tax id Northdesk gives a receipt.")}</p>
          {invalid}
        </section>
        <aside>
          {total}
          <div className="actions">
            <button type="button" className="main" disabled={locked || wrong.length > 0} onClick={() => void ask([ended(say(`Zamawiam: ${listed(wanted)}`, `I want to order: ${listed(wanted)}`)), skipped.length && say(`Bez: ${skipped.map(({ product }) => productName(product)).join("; ")}.`, `Without: ${skipped.map(({ product }) => productName(product)).join("; ")}.`), chosen === "receipt" ? say("Dokument: paragon.", "Document: a receipt.") : say("Dokument: faktura VAT.", "Document: a VAT invoice.")].filter(Boolean).join(" "))}>{say("Przygotuj z agentem", "Prepare with the agent")}</button>
            <button type="button" onClick={() => onTab("offer")}>{say("Zmień ilości", "Change quantities")}</button>
          </div>
          <p className="quiet">{why || say("Agent zapyta o dane, których brakuje, i pokaże zamówienie do potwierdzenia. Bez Twojego potwierdzenia nic nie wyjdzie.", "The agent asks for what is missing and shows the order to confirm. Nothing goes out without your confirmation.")}</p>
        </aside>
      </div>
    );
  };

  const withdraw = (id: string) => {
    if (confirm(say(`Poprosić agenta o wycofanie prośby ${id}? Wycofanej prośby nie da się przywrócić.`, `Ask the agent to withdraw the request ${id}? A withdrawn request cannot be brought back.`))) void ask(say(`Wycofaj prośbę ${id}.`, `Withdraw the request ${id}.`));
  };
  const withdrawButton = (id: string, className = "") => <button type="button" className={className} disabled={locked} aria-label={say(`Wycofaj prośbę ${id}`, `Withdraw the request ${id}`)} onClick={() => withdraw(id)}>{say("Wycofaj", "Withdraw")}</button>;

  const asksHistory = { label: say("Zapytaj o ostatnie zamówienia", "Ask about recent orders"), text: say("Pokaż moje ostatnie zamówienia.", "Show my recent orders.") };
  const order = () => {
    const opened = request && shop.requests.get(request);
    if (opened) {
      return (
        <>
          {waiting && <p className="issue">{say("Inne zamówienie czeka na Twoją decyzję.", "Another order waits for your decision.")} <button type="button" onClick={() => onTab("order")}>{say("Pokaż je", "Show it")}</button></p>}
          <RequestSheet past={opened} knowledge={collectKnowledge(thread)}>{opened.status === "open" && withdrawButton(opened.request.id)}<button type="button" onClick={() => onTab("history")}>{say("Historia", "History")}</button></RequestSheet>
        </>
      );
    }
    if (waiting) return <Confirmation part={waiting} thread={thread.slice(0, shop.order!.at + 1)} decision={decisionOf(shop.order!.messageId, waiting.approval.id)} />;
    if (sending) return <p role="status">{say("Wysyłam zamówienie…", "Sending the order…")}</p>;
    if (sent && !shop.fresh && !changed.length) return <RequestSheet past={shop.requests.get(sent.id)!} knowledge={collectKnowledge(thread)}>{shop.requests.get(sent.id)!.status === "open" && withdrawButton(sent.id)}<button type="button" onClick={() => onTab("history")}>{say("Historia", "History")}</button></RequestSheet>;
    return (
      <>
        {confirmed && <p className="issue">{lostWords()} <button type="button" disabled={locked} onClick={() => void ask(asksHistory.text)}>{asksHistory.label}</button></p>}
        {!shop.fresh && refused && <p className="issue">{say("Anulowane na karcie, nic nie zostało wysłane. Możesz zmienić ilości i zamówić jeszcze raz.", "Cancelled on the card, nothing was sent. You can change the quantities and order again.")}</p>}
        {!shop.fresh && part?.state === "output-error" && <p className="issue bad">{parseRefusal(part.errorText)?.message ?? say("Nie udało się wysłać zamówienia.", "The order could not be sent.")}</p>}
        {prepare()}
      </>
    );
  };

  const history = () => {
    if (!shop.history.length) return nothing(say("Agent nie pokazał jeszcze żadnych zamówień", "The agent has not shown any orders yet"), say("Najpierw poprosi o e-mail z konta firmy, bo zamówienia widzi tylko jej klient.", "First it asks for the e-mail of the company account, because only that customer sees the orders."), asksHistory);
    return (
      <section className="shop-history" aria-label={say("Historia zamówień", "History of orders")}>
        <h3>{say("Zamówienia", "Orders")}</h3>
        <ul>{shop.history.map((one) => {
          const [word, tone] = "request" in one ? [requestWord(one.request.status), requestTone[one.request.status]] : [orderWord(one.order.status), orderTone[one.order.status]];
          const lines = "request" in one ? one.request.request.lines : one.order.lines;
          return (
            <li key={one.id}><span className="what"><strong>{one.id}</strong><small>{one.company}, {date(one.at)}</small><small>{lines.map((line) => productName(line)).join(", ")}</small></span>
              <b className="num">{money(one.net)}</b><span className={`tag ${tone}`}>{word}</span>
              <span className="row">{"request" in one && <Fragment><button type="button" className="s" aria-label={say(`Pokaż prośbę ${one.id}`, `Show the request ${one.id}`)} onClick={() => onTab("order", one.id)}>{say("Pokaż", "Show")}</button>{one.request.status === "open" && withdrawButton(one.id, "s")}</Fragment>}</span></li>
          );
        })}</ul>
        <p className="quiet">{say("Kwoty netto. „Przekazana” znaczy, że pracownik Northdesk jeszcze ją potwierdzi. Stany pochodzą z odpowiedzi agenta w tej rozmowie.", "Net amounts. “Passed on” means that a Northdesk employee has yet to confirm it. The states come from the agent's answers in this conversation.")}</p>
        <div className="actions"><button type="button" disabled={locked} onClick={() => void ask(asksHistory.text)}>{say("Zapytaj o obecny stan", "Ask for the current state")}</button></div>
        {why && <p className="quiet">{why}</p>}
      </section>
    );
  };

  const tabs: [ShopTab, string][] = [["offer", say("Dostępność", "Availability")], ["order", say("Zamówienie", "Order")], ["history", say("Historia", "History")]];
  return (
    <>
      <nav className="tabs" aria-label={say("Artykuły biurowe", "Office supplies")}>{tabs.map(([key, label]) => <button type="button" key={key} aria-current={tab === key ? "page" : undefined} onClick={() => onTab(key)}>{label}{key === "order" && waiting && <> <span className="tag warn">{say("czeka", "waits")}</span></>}</button>)}</nav>
      <div className="pane"><div className="shop-body" ref={body} tabIndex={-1}>{tab === "offer" ? offer() : tab === "order" ? order() : history()}</div></div>
    </>
  );
}
