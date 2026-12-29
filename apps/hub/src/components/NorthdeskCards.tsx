import type { ReactNode } from "react";
import { INTERNAL_TOOLS, TOOL_NAMES } from "./northdeskNames";
import { datePl, piecesLine, quantityPl, unitLabelPl, vat, zl } from "@/lib/agents/vendor/northdesk/format";
import { parseRefusal } from "@/lib/agents/vendor/northdesk/refusal";
import { collectKnowledge, type OrderSummaryData, previewAmendment, previewDelivery, previewOrder, previewOrderer, salesDocument, type SalesMessage, type SalesPart, summaryFromRequest, type SummaryLine } from "@/lib/agents/vendor/northdesk/salesChat";
import type { AvailabilityResult, CatalogueItem, DeliveryAddress, OrderRequest } from "@/lib/agents/vendor/northdesk/types";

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
          <span><strong>{p.namePl || p.name}</strong><small>{p.available > 0 ? `dostępne: ${quantityPl(p.available, p)}` : p.restock ? `brak, dostawa od ${datePl(p.restock.date)}` : "brak w magazynie"}</small></span>
          <span className="money">{zl(p.unitPrice)}<small>netto / {unitLabelPl(p)}</small></span>
        </li>
      ))}
    </ul>
  );
}

function Totals({ net, gross, rate, ship, delivery }: { net?: number; gross?: number; rate?: number; ship?: string; delivery?: string }) {
  const tax = net !== undefined && gross !== undefined ? vat(net, gross, rate) : undefined;
  return (
    <dl className="facts totals">
      <dt>Razem netto</dt><dd className="total">{net === undefined ? "do potwierdzenia" : zl(net)}</dd>
      {tax && <><dt>VAT {tax.percent}</dt><dd>{zl(tax.amount)}</dd><dt>Razem brutto</dt><dd>{zl(gross!)}</dd></>}
      <dt>Do wysłania</dt><dd>{ship ? datePl(ship) : "termin do potwierdzenia"}</dd>
      {delivery && <><dt>Dostawa ok.</dt><dd>{datePl(delivery)}</dd></>}
    </dl>
  );
}

function Availability({ result, query }: { result: AvailabilityResult; query: string }) {
  const label = { available: "dostępne", partial: "część od ręki", out_of_stock: "brak na stanie", ambiguous: "kilka pasujących", not_found: "brak w ofercie" }[result.status];
  const unit = result.product;
  return (
    <Card title="Dostępność" label={label} tone={result.status === "available" ? "good" : result.status === "not_found" ? "bad" : "warn"}>
      {unit ? (
        <>
          <p><strong>{unit.namePl || unit.name}</strong><br /><small>{zl(unit.unitPrice)} netto / {unitLabelPl(unit)}</small></p>
          <dl className="facts totals">
            {result.requestedQuantity !== undefined && <><dt>Ilość</dt><dd>{quantityPl(result.requestedQuantity, unit)}</dd></>}
            <dt>Od ręki</dt><dd>{result.availableNow ? quantityPl(result.availableNow, unit) : "brak"}</dd>
            {!!result.missing && <><dt>Brakuje</dt><dd>{quantityPl(result.missing, unit)}</dd></>}
          </dl>
          {result.orderOption && <p className="note">Brakującą ilość można zamówić. Całość do wysłania {datePl(result.orderOption.expectedDate)}.</p>}
          {result.total !== undefined && <Totals net={result.total} gross={result.totalGross} rate={result.vatRate} ship={result.shipDate} delivery={result.deliveryDate} />}
        </>
      ) : <p>{result.candidates?.length ? "Pasuje kilka produktów:" : `Brak produktu „${query}” w ofercie.`}</p>}
      {!unit && !!result.candidates?.length && <Products items={result.candidates} />}
      {!!result.alternatives?.length && <><h3>Zamienniki dostępne od ręki</h3><Products items={result.alternatives} /></>}
    </Card>
  );
}

function OrderLines({ lines }: { lines: SummaryLine[] }) {
  const count = (value: number, line: SummaryLine) => (line.unit || line.unitPl ? quantityPl(value, line) : String(value));
  return (
    <ul className="lines">
      {lines.map((line) => (
        <li key={line.sku}>
          <span><strong>{line.name}</strong>
            <small>{piecesLine(line.quantity, line)}</small>
          </span>
          <span className="money">{line.unitPrice === undefined ? "cena do potwierdzenia" : zl(line.quantity * line.unitPrice)}<small>{count(line.quantity, line)}{line.unitPrice !== undefined && ` × ${zl(line.unitPrice)}`}</small></span>
          {line.fromStock !== undefined && line.toOrder !== undefined && (
            <span className="tags">{line.fromStock > 0 && <span className="tag">{line.toOrder === 0 ? "całość od ręki" : `${count(line.fromStock, line)} od ręki`}</span>}{line.toOrder > 0 && <span className="tag later">{count(line.toOrder, line)} {line.toOrderSource === "planned_restock" ? "z dostawy w drodze" : "do zamówienia u dostawcy"}</span>}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
const Summary = ({ data }: { data: OrderSummaryData }) => <><OrderLines lines={data.lines} /><Totals net={data.total} gross={data.totalGross} rate={data.vatRate} ship={data.shipDate} delivery={data.deliveryDate} /></>;

function Delivery({ to, fromAccount, receipt, title = "Dostawa" }: { to: DeliveryAddress; fromAccount?: boolean; receipt?: boolean; title?: string }) {
  return (
    <section className="box" aria-label={title}><h4>{title}</h4><dl className="facts">
      <dt>Odbiorca</dt><dd>{to.recipient}</dd>
      <dt>Adres</dt><dd>{to.street ? `${to.street}, ${to.postalCode} ${to.city}` : `Adres firmy z konta${to.city ? `, ${to.city}` : ""}`}{to.street && fromAccount ? " (z konta)" : ""}</dd>
      {to.phone && <><dt>Telefon</dt><dd>{to.phone}</dd></>}
      {receipt !== undefined && <><dt>Dokument</dt><dd>{receipt ? "paragon" : "faktura VAT"}</dd></>}
    </dl></section>
  );
}

function Decide({ yes, no, onDecide }: { yes: string; no: string; onDecide: (approved: boolean) => void }) {
  return <div className="actions"><button type="button" className="primary" onClick={() => onDecide(true)}>{yes}</button><button type="button" onClick={() => onDecide(false)}>{no}</button></div>;
}

function RequestCard({ request, knowledge, title }: { request: OrderRequest; knowledge: Knowledge; title: string }) {
  const status = { open: "przekazana", accepted: "przyjęta", rejected: "odrzucona", cancelled: "wycofana" }[request.status];
  return (
    <Card title={`${title} ${request.id}`} label={status} tone={request.status === "cancelled" ? "" : "good"}>
      {request.status === "cancelled" ? <p>Prośba została wycofana. Nic nie zostanie wysłane.</p> : (
        <>
          {request.status === "open" && <p className="thanks"><span className="tick" aria-hidden="true">✓</span><span><strong>Prośba została przekazana.</strong><span>Pracownik Northdesk ją potwierdzi.</span></span></p>}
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
  const name = TOOL_NAMES[tool] ?? tool;
  const knowledge = collectKnowledge(thread);

  if (part.state === "approval-requested") {
    if (part.approval.isAutomatic) return null;
    const decide = (approved: boolean) => onDecide(part.approval.id, approved);
    if (part.type === "tool-requestOrder") {
      const orderer = previewOrderer(part.input, knowledge);
      const to = previewDelivery(part.input, knowledge);
      return (
        <Card title="Czy wysłać to zamówienie?" label="czeka na potwierdzenie" tone="warn asks">
          <section className="box" aria-label="Zamawiający"><h4>Zamawiający</h4><dl className="facts">
            <dt>Firma</dt><dd>{orderer.kind === "new" ? `${orderer.company}, ${orderer.city}` : orderer.customer ? `${orderer.customer.company}, ${orderer.customer.city}` : "konto klienta"}</dd>
            <dt>E-mail</dt><dd>{orderer.email}</dd>
            {orderer.kind === "new" && <><dt>Kontakt</dt><dd>{orderer.contactName}</dd>{orderer.taxId && <><dt>NIP</dt><dd>{orderer.taxId}</dd></>}</>}
          </dl></section>
          {to && <Delivery to={to.delivery} fromAccount={to.fromAccount} receipt={salesDocument(part.input) === "receipt"} />}
          <Summary data={previewOrder(part.input, knowledge)} />
          {orderer.kind === "new" && <p className="note">Razem z zamówieniem powstanie konto klienta dla tej firmy.</p>}
          <Decide yes="Potwierdzam" no="Anuluj" onDecide={decide} />
        </Card>
      );
    }
    if (part.type === "tool-amendOrderRequest") {
      const preview = previewAmendment(part.input, knowledge);
      return (
        <Card title={`Czy zmienić zamówienie ${preview.requestId}?`} label="czeka na potwierdzenie" tone="warn asks">
          {preview.delivery && <Delivery to={preview.delivery} title="Nowy adres" />}
          {preview.lines.length > 0 && <><OrderLines lines={preview.lines} /><Totals net={preview.total} gross={preview.totalGross} rate={preview.vatRate} ship={preview.shipDate} /></>}
          <Decide yes="Potwierdzam zmianę" no="Nie zmieniaj" onDecide={decide} />
        </Card>
      );
    }
    return <Card title={name} label="czeka na potwierdzenie" tone="warn"><Fields title="Szczegóły" value={part.input} /><Decide yes="Potwierdzam" no="Anuluj" onDecide={decide} /></Card>;
  }
  if (part.state === "output-denied" || (part.state === "approval-responded" && !part.approval.approved)) return part.approval?.isAutomatic ? null : <p className="quiet">{name}: anulowane na karcie, nic nie zostało wysłane.</p>;
  if (part.state === "output-error") return <p className="quiet">{name}: {parseRefusal(part.errorText)?.message ?? "nie udało się."}</p>;
  if (part.state !== "output-available") return <p className="quiet">{name}…</p>;

  switch (part.type) {
    case "tool-checkAvailability": return <Availability result={part.output} query={part.input.product} />;
    case "tool-findProducts": return part.output.matches.length ? <Card title="Produkty"><Products items={part.output.matches} /></Card> : <p className="quiet">Brak produktów dla „{part.input.query}”.</p>;
    case "tool-findCompatible": return part.output.products.length
      ? <Card title={`Pasuje do: ${part.output.device ?? part.output.cartridgeCodes.join(", ")}`} label={part.output.status === "suggested" ? "sprawdź kod na wkładzie" : undefined} tone={part.output.status === "suggested" ? "warn" : ""}><Products items={part.output.products} /></Card>
      : <p className="quiet">{part.output.status === "device_unknown" ? "Nie rozpoznano modelu urządzenia." : "Brak pasującego produktu w ofercie."}</p>;
    case "tool-suggestAddOns": return part.output.suggestions.length ? <Card title="Może się przydać"><Products items={part.output.suggestions.map((s) => s.product)} /></Card> : null;
    case "tool-identifyCustomer": return <p className="quiet">{name}: {part.output.customer ? `${part.output.customer.company}, ${part.output.customer.city}` : part.output.status === "ambiguous" ? "pasuje kilka kont" : "brak konta"}</p>;
    case "tool-getRecentOrders": return (
      <Card title={`Zamówienia: ${part.output.customer.company}`}>
        <ul className="lines">{part.output.orders.map((o) => <li key={o.id}><span><strong>{o.id}</strong><small>{o.lines.map((l) => l.namePl ?? l.name).join(", ")}</small></span><span className="money">{zl(o.total)}<small>{datePl(o.placedAt)}</small></span></li>)}</ul>
      </Card>
    );
    case "tool-requestOrder": return <RequestCard request={part.output.request} knowledge={knowledge} title="Prośba o zamówienie" />;
    case "tool-amendOrderRequest": return <RequestCard request={part.output.request} knowledge={knowledge} title="Zmienione zamówienie" />;
    case "tool-cancelOrderRequest": return <RequestCard request={part.output.request} knowledge={knowledge} title="Prośba" />;
    default: return <Fields title={name} value={(part as { output?: unknown }).output} />;
  }
}
