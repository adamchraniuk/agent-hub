import { TrailLink } from "./TrailLink";
import { say } from "language";
import type { ReactNode } from "react";
import { collectKnowledge, previewAmendment, previewDelivery, previewOrder, previewOrderer, salesDocument, type SalesMessage, summaryFromRequest } from "@/lib/agents/vendor/northdesk/salesChat";
import type { CatalogueItem, ChatOrderRequest, DeliveryAddress, Order } from "@/lib/agents/vendor/northdesk/types";
import type { OrderPart, PastRequest, RequestStatus } from "@/lib/northdeskShop";
import { date, money, productName, unitLabel } from "./northdeskFormat";
import { Fact, OrderForm, type Stamped } from "./OrderForm";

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
export const requestWord = (status: RequestStatus) => ({ open: say("Przekazane", "Passed on"), accepted: say("Przyjęte", "Accepted"), rejected: say("Odrzucone", "Rejected"), cancelled: say("Wycofane", "Withdrawn"), decided: say("Rozpatrzone", "Decided") })[status];
export const orderTone: Record<Order["status"], string> = { processing: "warn", packed: "warn", shipped: "ok", delivered: "ok", cancelled: "" };
export const orderWord = (status: Order["status"]) => ({ processing: say("W realizacji", "In progress"), packed: say("Spakowane", "Packed"), shipped: say("Wysłane", "Shipped"), delivered: say("Dostarczone", "Delivered"), cancelled: say("Anulowane", "Cancelled") })[status];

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

const STAMPS: Record<string, Stamped["tone"]> = { warn: "open", ok: "", bad: "bad", "": "off" };
export const stampOf = (word: string, tone: string, at?: string): Stamped => ({ word, tone: STAMPS[tone], at: at && date(at) });
export const requestStamp = ({ request, status }: PastRequest) => stampOf(requestWord(status), requestTone[status], status === "open" ? request.createdAt : request.decidedAt);

const addressOf = (to: DeliveryAddress) => (to.street ? `${to.street}, ${to.postalCode} ${to.city}` : `${say("adres firmy z konta", "company address from the account")}${to.city ? `, ${to.city}` : ""}`);
const Delivery = ({ to, fromAccount, title }: { to: DeliveryAddress; fromAccount?: boolean; title?: string }) => (
  <Fact name={title ?? say("Dostawa", "Delivery")}>{to.recipient && <b>{to.recipient}</b>}{addressOf(to)}{to.street && fromAccount ? say(" (z konta)", " (from the account)") : ""}{to.phone && <small>{say("tel.", "phone")} {to.phone}</small>}</Fact>
);
const Orderer = ({ name, children }: { name: string; children?: ReactNode }) => <Fact name={say("Zamawiający", "Ordered by")}><b>{name}</b>{children}</Fact>;
const Paper = ({ receipt }: { receipt: boolean }) => <Fact name={say("Dokument", "Document")}><b>{receipt ? say("paragon", "receipt") : say("faktura VAT", "VAT invoice")}</b></Fact>;
const OfRequest = ({ request }: { request: ChatOrderRequest }) => <><Orderer name={request.customer.company}>{request.customer.city}</Orderer><Delivery to={request.delivery} fromAccount={request.deliveryFromAccount} /><Paper receipt={!!request.receipt} /></>;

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
  const stamp: Stamped = { word: say("Czeka na Twoją decyzję", "Waits for your decision"), tone: "waits" };
  if (part.type === "tool-amendOrderRequest") {
    const preview = previewAmendment(part.input, knowledge);
    const { request } = preview;
    return (
      <OrderForm title={say(`Czy zmienić zamówienie ${preview.requestId}?`, `Change the order ${preview.requestId}?`)} stamp={stamp}
        facts={request && !preview.delivery ? <OfRequest request={request} /> : <>
          {request && <Orderer name={request.customer.company}>{request.customer.city}</Orderer>}
          {preview.delivery && <Delivery to={preview.delivery} title={say("Nowy adres", "New address")} />}
          {request && <Paper receipt={!!request.receipt} />}
        </>}
        parts={[
          ...(preview.lines.length ? [{ title: say("Dochodzi", "Added"), lines: preview.lines }] : []),
          ...(request ? [{ title: say("Już w prośbie", "Already in the request"), lines: summaryFromRequest(request, knowledge.catalogue).lines }] : []),
        ]}
        sums={preview.lines.length || !request ? preview : summaryFromRequest(request, knowledge.catalogue)}>
        <Decide yes={say("Potwierdzam zmianę", "Confirm the change")} no={say("Nie zmieniaj", "Do not change")} decision={decision}>{children}</Decide>
      </OrderForm>
    );
  }
  const orderer = previewOrderer(part.input, knowledge);
  const to = previewDelivery(part.input, knowledge);
  const data = previewOrder(part.input, knowledge);
  const [company, city] = orderer.kind === "new" ? [orderer.company, orderer.city] : [orderer.customer?.company, orderer.customer?.city];
  return (
    <OrderForm title={say("Czy wysłać to zamówienie?", "Send this order?")} stamp={stamp}
      facts={<>
        <Orderer name={company ? `${company}, ${city}` : say("konto klienta", "customer account")}>{orderer.email}{orderer.kind === "new" && <small>{[orderer.contactName, orderer.taxId && `${say("NIP", "tax id")} ${orderer.taxId}`].filter(Boolean).join(", ")}</small>}</Orderer>
        {to && <Delivery to={to.delivery} fromAccount={to.fromAccount} />}
        <Paper receipt={salesDocument(part.input, knowledge) === "receipt"} />
      </>}
      parts={[{ lines: data.lines }]}
      sums={data}
      remarks={<>
        {orderer.kind === "new" && <p>{say("Razem z zamówieniem powstanie konto klienta dla tej firmy.", "A customer account for this company will be made with the order.")}</p>}
        {part.input.secondRequest && <p>{say("To druga taka sama prośba: obie trafią do Northdesk osobno.", "This is a second request just like the open one: Northdesk will get both.")}</p>}
      </>}>
      <Decide yes={say("Potwierdzam", "Confirm")} no={say("Anuluj", "Cancel")} decision={decision}>{children}</Decide>
    </OrderForm>
  );
}

export const statusLine = (status: RequestStatus) => ({
  open: say("Pracownik Northdesk jeszcze ją potwierdzi.", "A Northdesk employee has yet to confirm it."),
  accepted: say("Pracownik Northdesk ją przyjął.", "A Northdesk employee accepted it."),
  rejected: say("Pracownik Northdesk ją odrzucił. Nic nie zostanie wysłane.", "A Northdesk employee rejected it. Nothing will be sent."),
  cancelled: say("Prośba została wycofana. Nic nie zostanie wysłane.", "The request was withdrawn. Nothing will be sent."),
  decided: say("Northdesk już ją rozpatrzył. O wynik zapytaj agenta.", "Northdesk has already decided. Ask the agent for the result."),
})[status];

export function RequestSheet({ past, knowledge, children }: { past: PastRequest; knowledge: Knowledge; children?: ReactNode }) {
  const { request, status } = past;
  const data = summaryFromRequest(request, knowledge.catalogue);
  return (
    <OrderForm title={say(`Prośba o zamówienie ${request.id}`, `Order request ${request.id}`)} stamp={requestStamp(past)} facts={<OfRequest request={request} />} parts={[{ lines: data.lines }]} sums={data} remarks={<p>{statusLine(status)}</p>}>
      <div className="actions">{children}<TrailLink kind="order" id={request.id} /></div>
    </OrderForm>
  );
}
