import type { ReactNode } from "react";
import { INTERNAL_TOOLS, TOOL_NAMES } from "./northdeskNames";
import { say } from "language";
import { date, money, piecesLine, productName, quantity, unitLabel } from "./northdeskFormat";
import { vat } from "@/lib/agents/vendor/northdesk/format";
import { parseRefusal } from "@/lib/agents/vendor/northdesk/refusal";
import { collectKnowledge, lineName, type OrderSummaryData, previewAmendment, previewDelivery, previewOrder, previewOrderer, salesDocument, type SalesMessage, type SalesPart, summaryFromRequest, type SummaryLine } from "@/lib/agents/vendor/northdesk/salesChat";
import type { AvailabilityResult, CatalogueItem, ChatOrderRequest, DeliveryAddress } from "@/lib/agents/vendor/northdesk/types";

type Knowledge = ReturnType<typeof collectKnowledge>;

function Card({ title, label, tone = "", children }: { title: string; label?: string; tone?: string; children: ReactNode }) {
  return (
    <section className={`card ${tone}`} aria-label={title}>
      <header><span className="card-title">{title}</span>{label && <span className="card-label">{label}</span>}</header>
      {children}
    </section>
  );
}

function Products({ items }: { items: CatalogueItem[] }) {
  return (
    <ul className="lines">
      {items.map((p) => (
        <li key={p.sku}>
          <span><strong>{productName(p)}</strong><small>{p.available > 0 ? say(`dostępne: ${quantity(p.available, p)}`, `available: ${quantity(p.available, p)}`) : p.restock ? say(`brak, dostawa od ${date(p.restock.date)}`, `none, delivery from ${date(p.restock.date)}`) : say("brak w magazynie", "out of stock")}</small></span>
          <span className="money">{money(p.unitPrice)}<small>{say("netto", "net")} / {unitLabel(p)}</small></span>
        </li>
      ))}
    </ul>
  );
}

function Totals({ net, gross, rate, ship, delivery }: { net?: number; gross?: number; rate?: number; ship?: string; delivery?: string }) {
  const tax = net !== undefined && gross !== undefined ? vat(net, gross, rate) : undefined;
  return (
    <dl className="facts totals">
      <dt>{say("Razem netto", "Total net")}</dt><dd className="total">{net === undefined ? say("do potwierdzenia", "to be confirmed") : money(net)}</dd>
      {tax && <><dt>VAT {tax.percent}</dt><dd>{money(tax.amount)}</dd><dt>{say("Razem brutto", "Total gross")}</dt><dd>{money(gross!)}</dd></>}
      <dt>{say("Do wysłania", "Ships")}</dt><dd>{ship ? date(ship) : say("termin do potwierdzenia", "date to be confirmed")}</dd>
      {delivery && <><dt>{say("Dostawa ok.", "Delivery about")}</dt><dd>{date(delivery)}</dd></>}
    </dl>
  );
}

function Availability({ result, query }: { result: AvailabilityResult; query: string }) {
  const label = { available: say("dostępne", "available"), partial: say("część od ręki", "part in stock"), out_of_stock: say("brak na stanie", "out of stock"), ambiguous: say("kilka pasujących", "several match"), not_found: say("brak w ofercie", "not in the offer") }[result.status];
  const unit = result.product;
  return (
    <Card title={say("Dostępność", "Availability")} label={label} tone={result.status === "available" ? "good" : result.status === "not_found" ? "bad" : "warn"}>
      {unit ? (
        <>
          <p><strong>{productName(unit)}</strong><br /><small>{money(unit.unitPrice)} {say("netto", "net")} / {unitLabel(unit)}</small></p>
          <dl className="facts totals">
            {result.requestedQuantity !== undefined && <><dt>{say("Ilość", "Quantity")}</dt><dd>{quantity(result.requestedQuantity, unit)}</dd></>}
            <dt>{say("Od ręki", "In stock now")}</dt><dd>{result.availableNow ? quantity(result.availableNow, unit) : say("brak", "none")}</dd>
            {!!result.missing && <><dt>{say("Brakuje", "Missing")}</dt><dd>{quantity(result.missing, unit)}</dd></>}
          </dl>
          {result.orderOption && <p className="note">{say("Brakującą ilość można zamówić. Całość do wysłania", "The missing quantity can be ordered. All of it ships")} {date(result.orderOption.expectedDate)}.</p>}
          {result.total !== undefined && <Totals net={result.total} gross={result.totalGross} rate={result.vatRate} ship={result.shipDate} delivery={result.deliveryDate} />}
        </>
      ) : <p>{result.candidates?.length ? say("Pasuje kilka produktów:", "Several products match:") : say(`Brak produktu „${query}” w ofercie.`, `No product “${query}” in the offer.`)}</p>}
      {!unit && !!result.candidates?.length && <Products items={result.candidates} />}
      {!!result.alternatives?.length && <><h3>{say("Zamienniki dostępne od ręki", "Substitutes in stock now")}</h3><Products items={result.alternatives} /></>}
    </Card>
  );
}

function OrderLines({ lines }: { lines: SummaryLine[] }) {
  const count = (value: number, line: SummaryLine) => (line.unit || line.unitPl ? quantity(value, line) : String(value));
  return (
    <ul className="lines">
      {lines.map((line) => (
        <li key={line.sku}>
          <span><strong>{lineName(line)}</strong>
            <small>{piecesLine(line.quantity, line)}</small>
          </span>
          <span className="money">{line.unitPrice === undefined ? say("cena do potwierdzenia", "price to be confirmed") : money(line.quantity * line.unitPrice)}<small>{count(line.quantity, line)}{line.unitPrice !== undefined && ` × ${money(line.unitPrice)}`}</small></span>
          {line.fromStock !== undefined && line.toOrder !== undefined && (
            <span className="tags">{line.fromStock > 0 && <span className="tag">{line.toOrder === 0 ? say("całość od ręki", "all in stock") : say(`${count(line.fromStock, line)} od ręki`, `${count(line.fromStock, line)} in stock`)}</span>}{line.toOrder > 0 && <span className="tag later">{count(line.toOrder, line)} {line.toOrderSource === "planned_restock" ? say("z dostawy w drodze", "from a delivery on its way") : say("do zamówienia u dostawcy", "to order from the supplier")}</span>}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
const Summary = ({ data }: { data: OrderSummaryData }) => <><OrderLines lines={data.lines} /><Totals net={data.total} gross={data.totalGross} rate={data.vatRate} ship={data.shipDate} delivery={data.deliveryDate} /></>;

function Delivery({ to, fromAccount, receipt, title = say("Dostawa", "Delivery") }: { to: DeliveryAddress; fromAccount?: boolean; receipt?: boolean; title?: string }) {
  return (
    <section className="box" aria-label={title}><h4>{title}</h4><dl className="facts">
      {to.recipient && <><dt>{say("Odbiorca", "Recipient")}</dt><dd>{to.recipient}</dd></>}
      <dt>{say("Adres", "Address")}</dt><dd>{to.street ? `${to.street}, ${to.postalCode} ${to.city}` : `${say("Adres firmy z konta", "Company address from the account")}${to.city ? `, ${to.city}` : ""}`}{to.street && fromAccount ? say(" (z konta)", " (from the account)") : ""}</dd>
      {to.phone && <><dt>{say("Telefon", "Phone")}</dt><dd>{to.phone}</dd></>}
      {receipt !== undefined && <><dt>{say("Dokument", "Document")}</dt><dd>{receipt ? say("paragon", "receipt") : say("faktura VAT", "VAT invoice")}</dd></>}
    </dl></section>
  );
}

function Decide({ yes, no, onDecide }: { yes: string; no: string; onDecide: (approved: boolean) => void }) {
  return <div className="actions"><button type="button" className="primary" onClick={() => onDecide(true)}>{yes}</button><button type="button" onClick={() => onDecide(false)}>{no}</button></div>;
}

function RequestCard({ request, knowledge, title, alreadyOpen }: { request: ChatOrderRequest; knowledge: Knowledge; title: string; alreadyOpen?: boolean }) {
  const status = { open: say("przekazana", "passed on"), accepted: say("przyjęta", "accepted"), rejected: say("odrzucona", "rejected"), cancelled: say("wycofana", "withdrawn") }[request.status];
  return (
    <Card title={`${title} ${request.id}`} label={status} tone={request.status === "cancelled" ? "" : "good"}>
      {request.status === "cancelled" ? <p>{say("Prośba została wycofana. Nic nie zostanie wysłane.", "The request was withdrawn. Nothing will be sent.")}</p> : (
        <>
          {request.status === "open" && <p className="thanks"><span className="tick" aria-hidden="true">✓</span><span><strong>{alreadyOpen ? say("Taka sama prośba już czeka. Nic nowego nie wysłaliśmy.", "The same request is already open. We sent nothing new.") : say("Prośba została przekazana.", "The request was passed on.")}</strong><span>{say("Pracownik Northdesk ją potwierdzi.", "A Northdesk employee will confirm it.")}</span></span></p>}
          <Delivery to={request.delivery} fromAccount={request.deliveryFromAccount} receipt={!!request.receipt} />
          <Summary data={summaryFromRequest(request, knowledge.catalogue)} />
        </>
      )}
    </Card>
  );
}

/** Any result that has no card of its own. */
export function Fields({ title, value }: { title: string; value: unknown }) {
  return <details className="card fields"><summary>{title}</summary><pre>{JSON.stringify(value, null, 2)}</pre></details>;
}

export function NorthdeskPart({ part, thread, onDecide }: { part: SalesPart; thread: SalesMessage[]; onDecide: (id: string, approved: boolean) => void }) {
  if (!("toolCallId" in part)) return null;
  const tool = part.type.replace(/^tool-/, "");
  if (INTERNAL_TOOLS.has(tool)) return null;
  const name = (TOOL_NAMES[tool] && say(TOOL_NAMES[tool].pl, TOOL_NAMES[tool].en)) ?? tool;
  const knowledge = collectKnowledge(thread);

  if (part.state === "approval-requested") {
    if (part.approval.isAutomatic) return null;
    const decide = (approved: boolean) => onDecide(part.approval.id, approved);
    if (part.type === "tool-requestOrder") {
      const orderer = previewOrderer(part.input, knowledge);
      const to = previewDelivery(part.input, knowledge);
      return (
        <Card title={say("Czy wysłać to zamówienie?", "Send this order?")} label={say("czeka na potwierdzenie", "waits for confirmation")} tone="warn asks">
          <section className="box" aria-label={say("Zamawiający", "Ordered by")}><h4>{say("Zamawiający", "Ordered by")}</h4><dl className="facts">
            <dt>{say("Firma", "Company")}</dt><dd>{orderer.kind === "new" ? `${orderer.company}, ${orderer.city}` : orderer.customer ? `${orderer.customer.company}, ${orderer.customer.city}` : say("konto klienta", "customer account")}</dd>
            <dt>E-mail</dt><dd>{orderer.email}</dd>
            {orderer.kind === "new" && <><dt>{say("Kontakt", "Contact")}</dt><dd>{orderer.contactName}</dd>{orderer.taxId && <><dt>{say("NIP", "Tax id")}</dt><dd>{orderer.taxId}</dd></>}</>}
          </dl></section>
          {to && <Delivery to={to.delivery} fromAccount={to.fromAccount} receipt={salesDocument(part.input) === "receipt"} />}
          <Summary data={previewOrder(part.input, knowledge)} />
          {orderer.kind === "new" && <p className="note">{say("Razem z zamówieniem powstanie konto klienta dla tej firmy.", "A customer account for this company will be made with the order.")}</p>}
          {part.input.secondRequest && <p className="note">{say("To druga taka sama prośba: obie trafią do Northdesk osobno.", "This is a second request just like the open one: Northdesk will get both.")}</p>}
          <Decide yes={say("Potwierdzam", "Confirm")} no={say("Anuluj", "Cancel")} onDecide={decide} />
        </Card>
      );
    }
    if (part.type === "tool-amendOrderRequest") {
      const preview = previewAmendment(part.input, knowledge);
      return (
        <Card title={say(`Czy zmienić zamówienie ${preview.requestId}?`, `Change the order ${preview.requestId}?`)} label={say("czeka na potwierdzenie", "waits for confirmation")} tone="warn asks">
          {preview.delivery && <Delivery to={preview.delivery} title={say("Nowy adres", "New address")} />}
          {preview.lines.length > 0 && <><OrderLines lines={preview.lines} /><Totals net={preview.total} gross={preview.totalGross} rate={preview.vatRate} ship={preview.shipDate} /></>}
          <Decide yes={say("Potwierdzam zmianę", "Confirm the change")} no={say("Nie zmieniaj", "Do not change")} onDecide={decide} />
        </Card>
      );
    }
    return <Card title={name} label={say("czeka na potwierdzenie", "waits for confirmation")} tone="warn"><Fields title={say("Szczegóły", "Details")} value={part.input} /><Decide yes={say("Potwierdzam", "Confirm")} no={say("Anuluj", "Cancel")} onDecide={decide} /></Card>;
  }
  if (part.state === "output-denied" || (part.state === "approval-responded" && !part.approval.approved)) return part.approval?.isAutomatic ? null : <p className="quiet">{name}{say(": anulowane na karcie, nic nie zostało wysłane.", ": cancelled on the card, nothing was sent.")}</p>;
  if (part.state === "output-error") return <p className="quiet">{name}: {parseRefusal(part.errorText)?.message ?? say("nie udało się.", "it did not work.")}</p>;
  if (part.state !== "output-available") return <p className="quiet">{name}…</p>;

  switch (part.type) {
    case "tool-checkAvailability": return <Availability result={part.output} query={part.input.product} />;
    case "tool-findProducts": return part.output.matches.length ? <Card title={say("Produkty", "Products")}><Products items={part.output.matches} /></Card> : <p className="quiet">{say("Brak produktów dla „", "No products for “")}{part.input.query}”.</p>;
    case "tool-findCompatible": return part.output.products.length
      ? <Card title={say(`Pasuje do: ${part.output.device ?? part.output.cartridgeCodes.join(", ")}`, `Fits: ${part.output.device ?? part.output.cartridgeCodes.join(", ")}`)} label={part.output.status === "suggested" ? say("sprawdź kod na wkładzie", "check the code on the cartridge") : undefined} tone={part.output.status === "suggested" ? "warn" : ""}><Products items={part.output.products} /></Card>
      : <p className="quiet">{part.output.status === "device_unknown" ? say("Nie rozpoznano modelu urządzenia.", "The model of the device was not recognised.") : say("Brak pasującego produktu w ofercie.", "No matching product in the offer.")}</p>;
    case "tool-suggestAddOns": return part.output.suggestions.length ? <Card title={say("Może się przydać", "May be useful")}><Products items={part.output.suggestions.map((s) => s.product)} /></Card> : null;
    case "tool-identifyCustomer": return <p className="quiet">{name}: {part.output.customer ? `${part.output.customer.company}, ${part.output.customer.city}` : part.output.status === "ambiguous" ? say("pasuje kilka kont", "several accounts match") : say("brak konta", "no account")}</p>;
    case "tool-getRecentOrders": return (
      <Card title={say(`Zamówienia: ${part.output.customer.company}`, `Orders: ${part.output.customer.company}`)}>
        <ul className="lines">{part.output.orders.map((o) => <li key={o.id}><span><strong>{o.id}</strong><small>{o.lines.map((l) => productName(l)).join(", ")}</small></span><span className="money">{money(o.total)}<small>{date(o.placedAt)}</small></span></li>)}</ul>
      </Card>
    );
    case "tool-requestOrder": return <RequestCard request={part.output.request} alreadyOpen={part.output.alreadyOpen} knowledge={knowledge} title={say("Prośba o zamówienie", "Order request")} />;
    case "tool-amendOrderRequest": return <RequestCard request={part.output.request} knowledge={knowledge} title={say("Zmienione zamówienie", "Changed order")} />;
    case "tool-cancelOrderRequest": return <RequestCard request={part.output.request} knowledge={knowledge} title={say("Prośba", "Request")} />;
    default: return <Fields title={name} value={(part as { output?: unknown }).output} />;
  }
}
