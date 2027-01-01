import { TrailLink } from "./TrailLink";
import { say } from "language";
import type { ReactNode } from "react";
import { vat } from "@/lib/agents/vendor/northdesk/format";
import { collectKnowledge, lineName, type OrderSummaryData, previewAmendment, previewDelivery, previewOrder, previewOrderer, salesDocument, type SalesMessage, summaryFromRequest, type SummaryLine } from "@/lib/agents/vendor/northdesk/salesChat";
import type { CatalogueItem, DeliveryAddress, Order } from "@/lib/agents/vendor/northdesk/types";
import type { OrderPart, PastRequest, RequestStatus } from "@/lib/northdeskShop";
import { date, money, piecesLine, productName, quantity, unitLabel } from "./northdeskFormat";

export type Knowledge = ReturnType<typeof collectKnowledge>;
export interface Decision { sending: boolean; decide: (approved: boolean) => void }

export function Card({ title, label, tone = "", children }: { title: string; label?: string; tone?: string; children: ReactNode }) {
  return (
    <section className={`card shop-card ${tone}`} aria-label={title}>
      <header><span className="card-title">{title}</span>{label && <span className="card-label">{label}</span>}</header>
      {children}
    </section>
  );
}

export const requestTone: Record<RequestStatus, string> = { open: "warn", accepted: "ok", rejected: "bad", cancelled: "", decided: "" };
export const requestWord = (status: RequestStatus) => ({ open: say("przekazana", "passed on"), accepted: say("przyjęta", "accepted"), rejected: say("odrzucona", "rejected"), cancelled: say("wycofana", "withdrawn"), decided: say("rozpatrzona", "decided") })[status];
export const orderTone: Record<Order["status"], string> = { processing: "warn", packed: "warn", shipped: "ok", delivered: "ok", cancelled: "" };
export const orderWord = (status: Order["status"]) => ({ processing: say("w realizacji", "in progress"), packed: say("spakowane", "packed"), shipped: say("wysłane", "shipped"), delivered: say("dostarczone", "delivered"), cancelled: say("anulowane", "cancelled") })[status];

export function Products({ items }: { items: CatalogueItem[] }) {
  return (
    <ul className="lines">
      {items.map((p) => (
        <li key={p.sku}>
          <span><strong>{productName(p)}</strong><small>{money(p.unitPrice)} {say("netto", "net")} / {unitLabel(p)}</small></span>
          <span className={`tag ${p.available > 0 ? "ok" : "warn"}`}>{p.available > 0 ? say(`Na stanie ${p.available}`, `In stock ${p.available}`) : p.restock ? say(`Dostawa od ${date(p.restock.date)}`, `Delivery from ${date(p.restock.date)}`) : say("Brak na stanie", "Out of stock")}</span>
        </li>
      ))}
    </ul>
  );
}

function Totals({ net, gross, rate, ship, delivery }: { net?: number; gross?: number; rate?: number; ship?: string; delivery?: string }) {
  const tax = net !== undefined && gross !== undefined ? vat(net, gross, rate) : undefined;
  return (
    <dl className="facts totals">
      <dt>{say("Netto", "Net")}</dt><dd>{net === undefined ? say("do potwierdzenia", "to be confirmed") : money(net)}</dd>
      {tax && <><dt>VAT {tax.percent}</dt><dd>{money(tax.amount)}</dd><dt>{say("Do zapłaty", "To pay")}</dt><dd className="total">{money(gross!)}</dd></>}
      <dt>{say("Do wysłania", "Ships")}</dt><dd>{ship ? date(ship) : say("termin do potwierdzenia", "date to be confirmed")}</dd>
      {delivery && <><dt>{say("Dostawa ok.", "Delivery about")}</dt><dd>{date(delivery)}</dd></>}
    </dl>
  );
}

export const count = (value: number, line: SummaryLine) => (line.unit || line.unitPl ? quantity(value, line) : String(value));

function OrderLines({ lines }: { lines: SummaryLine[] }) {
  return (
    <ul className="lines">
      {lines.map((line) => (
        <li key={line.sku}>
          <span><strong>{lineName(line)}</strong><small>{count(line.quantity, line)}{line.unitPrice !== undefined && ` × ${money(line.unitPrice)}`}</small>{piecesLine(line.quantity, line) && <small>{piecesLine(line.quantity, line)}</small>}
            {!!line.toOrder && <small>{line.toOrderSource === "planned_restock" ? say(`${count(line.toOrder, line)} z dostawy w drodze`, `${count(line.toOrder, line)} from a delivery on its way`) : say(`${count(line.toOrder, line)} do zamówienia u dostawcy`, `${count(line.toOrder, line)} to order from the supplier`)}</small>}
          </span>
          <span className="money">{line.unitPrice === undefined ? say("cena do potwierdzenia", "price to be confirmed") : money(line.quantity * line.unitPrice)}</span>
        </li>
      ))}
    </ul>
  );
}

const addressOf = (to: DeliveryAddress) => (to.street ? `${to.street}, ${to.postalCode} ${to.city}` : `${say("adres firmy z konta", "company address from the account")}${to.city ? `, ${to.city}` : ""}`);
function Delivery({ to, fromAccount, title }: { to: DeliveryAddress; fromAccount?: boolean; title?: string }) {
  return <div><dt>{title ?? say("Dostawa", "Delivery")}</dt><dd>{to.recipient && <b>{to.recipient}</b>}{addressOf(to)}{to.street && fromAccount ? say(" (z konta)", " (from the account)") : ""}{to.phone && <small>{say("tel.", "phone")} {to.phone}</small>}</dd></div>;
}
const Paper = ({ receipt }: { receipt: boolean }) => <div><dt>{say("Dokument", "Document")}</dt><dd><b>{receipt ? say("paragon", "receipt") : say("faktura VAT", "VAT invoice")}</b></dd></div>;

/** Details on the left, sums and buttons on the right where there is room for both. */
const Sheet = ({ facts, lines, side }: { facts: ReactNode; lines: ReactNode; side: ReactNode }) => <div className="sheet"><div><dl className="who">{facts}</dl>{lines}</div><div className="sheet-side">{side}</div></div>;
const Sums = ({ data }: { data: Omit<OrderSummaryData, "allFromStock" | "lines"> }) => <Totals net={data.total} gross={data.totalGross} rate={data.vatRate} ship={data.shipDate} delivery={data.deliveryDate} />;

function Decide({ yes, no, decision: { sending, decide }, children }: { yes: string; no: string; decision: Decision; children?: ReactNode }) {
  return (
    <>
      <p className="quiet" role="status">{sending ? say("Przekazuję Twoją decyzję…", "Passing on your decision…") : say("Nic nie wyjdzie bez Twojego potwierdzenia.", "Nothing goes out without your confirmation.")}</p>
      <div className="actions"><button type="button" className="main" disabled={sending} onClick={() => decide(true)}>{yes}</button><button type="button" disabled={sending} onClick={() => decide(false)}>{no}</button>{children}</div>
    </>
  );
}

/** The one confirmation of an order. The chat and the window draw the same card, so the customer clicks beside the same data in both. */
export function Confirmation({ part, thread, decision, children }: { part: OrderPart & { state: "approval-requested" }; thread: SalesMessage[]; decision: Decision; children?: ReactNode }) {
  const knowledge = collectKnowledge(thread);
  const label = say("czeka na potwierdzenie", "waits for confirmation");
  if (part.type === "tool-amendOrderRequest") {
    const preview = previewAmendment(part.input, knowledge);
    const { request } = preview;
    return (
      <Card title={say(`Czy zmienić zamówienie ${preview.requestId}?`, `Change the order ${preview.requestId}?`)} label={label} tone="warn asks">
        <Sheet
          facts={<>
            {request && <div><dt>{say("Zamawiający", "Ordered by")}</dt><dd><b>{request.customer.company}</b>{request.customer.city}</dd></div>}
            {preview.delivery ? <Delivery to={preview.delivery} title={say("Nowy adres", "New address")} /> : request && <Delivery to={request.delivery} fromAccount={request.deliveryFromAccount} />}
            {request && <Paper receipt={!!request.receipt} />}
          </>}
          lines={<>
            {preview.lines.length > 0 && <><h3>{say("Dochodzi", "Added")}</h3><OrderLines lines={preview.lines} /></>}
            {request && <><h3>{say("Już w prośbie", "Already in the request")}</h3><OrderLines lines={summaryFromRequest(request, knowledge.catalogue).lines} /></>}
          </>}
          side={<>
            <Sums data={preview.lines.length || !request ? preview : summaryFromRequest(request, knowledge.catalogue)} />
            <Decide yes={say("Potwierdzam zmianę", "Confirm the change")} no={say("Nie zmieniaj", "Do not change")} decision={decision}>{children}</Decide>
          </>} />
      </Card>
    );
  }
  const orderer = previewOrderer(part.input, knowledge);
  const to = previewDelivery(part.input, knowledge);
  const data = previewOrder(part.input, knowledge);
  const [company, city] = orderer.kind === "new" ? [orderer.company, orderer.city] : [orderer.customer?.company, orderer.customer?.city];
  return (
    <Card title={say("Czy wysłać to zamówienie?", "Send this order?")} label={label} tone="warn asks">
      <Sheet
        facts={<>
          <div><dt>{say("Zamawiający", "Ordered by")}</dt><dd><b>{company ? `${company}, ${city}` : say("konto klienta", "customer account")}</b>{orderer.email}{orderer.kind === "new" && <small>{[orderer.contactName, orderer.taxId && `${say("NIP", "tax id")} ${orderer.taxId}`].filter(Boolean).join(", ")}</small>}</dd></div>
          {to && <Delivery to={to.delivery} fromAccount={to.fromAccount} />}
          <Paper receipt={salesDocument(part.input, knowledge) === "receipt"} />
        </>}
        lines={<OrderLines lines={data.lines} />}
        side={<>
          <Sums data={data} />
          {orderer.kind === "new" && <p className="note">{say("Razem z zamówieniem powstanie konto klienta dla tej firmy.", "A customer account for this company will be made with the order.")}</p>}
          {part.input.secondRequest && <p className="note">{say("To druga taka sama prośba: obie trafią do Northdesk osobno.", "This is a second request just like the open one: Northdesk will get both.")}</p>}
          <Decide yes={say("Potwierdzam", "Confirm")} no={say("Anuluj", "Cancel")} decision={decision}>{children}</Decide>
        </>} />
    </Card>
  );
}

export const statusLine = (status: RequestStatus) => ({
  open: say("Pracownik Northdesk jeszcze ją potwierdzi.", "A Northdesk employee has yet to confirm it."),
  accepted: say("Pracownik Northdesk ją przyjął.", "A Northdesk employee accepted it."),
  rejected: say("Pracownik Northdesk ją odrzucił. Nic nie zostanie wysłane.", "A Northdesk employee rejected it. Nothing will be sent."),
  cancelled: say("Prośba została wycofana. Nic nie zostanie wysłane.", "The request was withdrawn. Nothing will be sent."),
  decided: say("Northdesk już ją rozpatrzył. O wynik zapytaj agenta.", "Northdesk has already decided. Ask the agent for the result."),
})[status];

export function RequestSheet({ past: { request, status }, knowledge, children }: { past: PastRequest; knowledge: Knowledge; children?: ReactNode }) {
  const data = summaryFromRequest(request, knowledge.catalogue);
  return (
    <Card title={say(`Prośba o zamówienie ${request.id}`, `Order request ${request.id}`)} label={requestWord(status)} tone={requestTone[status] === "ok" ? "good" : requestTone[status]}>
      <Sheet
        facts={<><div><dt>{say("Zamawiający", "Ordered by")}</dt><dd><b>{request.customer.company}</b>{request.customer.city}</dd></div><Delivery to={request.delivery} fromAccount={request.deliveryFromAccount} /><Paper receipt={!!request.receipt} /></>}
        lines={<OrderLines lines={data.lines} />}
        side={<><Sums data={data} /><p className="quiet">{statusLine(status)}</p><div className="actions">{children}<TrailLink className="button" kind="order" id={request.id} /></div></>} />
    </Card>
  );
}
