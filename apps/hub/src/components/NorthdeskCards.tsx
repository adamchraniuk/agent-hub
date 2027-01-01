import { say } from "language";
import { collectKnowledge, lineName, type SalesMessage, type SalesPart, summaryFromRequest } from "@/lib/agents/vendor/northdesk/salesChat";
import { parseRefusal } from "@/lib/agents/vendor/northdesk/refusal";
import { TrailLink } from "./TrailLink";
import type { AvailabilityResult, ChatOrderRequest } from "@/lib/agents/vendor/northdesk/types";
import { isOrderPart, isRefused, isWaiting, partKey, type Shop, type ShopTab, sumOf } from "@/lib/northdeskShop";
import { INTERNAL_TOOLS, TOOL_NAMES } from "./northdeskNames";
import { date, money, productName, quantity } from "./northdeskFormat";
import { Card, Confirmation, count, type Decision, orderTone, orderWord, Products, requestTone, requestWord, statusLine } from "./NorthdeskOrder";
import { StockTag } from "./StockTag";

const SHORT = 3;
type Open = (tab: ShopTab, request?: string) => void;
type Checked = { key: string; result: AvailabilityResult };

/** All products that one answer checked, on one card. */
function Offer({ checked, shop, onOpen }: { checked: Checked[]; shop: Shop; onOpen: Open }) {
  const items = checked.map(({ key, result }) => ({ key, result, product: result.product!, quantity: result.requestedQuantity }));
  const current = items.every(({ key }) => shop.offer.some(({ checkedBy }) => checkedBy === key));
  const asked = items.some((item) => item.quantity);
  const ordered = !!shop.order && !shop.fresh && !isRefused(shop.order.part);
  return (
    <Card title={say("Dostępność", "Availability")}>
      <ul className="lines">{items.map(({ key, result, product, quantity: wanted }) => (
        <li key={key}><span><strong>{productName(product)}</strong><small>{wanted === undefined ? "" : `${quantity(wanted, product)} × `}{money(product.unitPrice)}</small>
          {!!result.missing && result.orderOption && <small>{say(`Całość do wysłania ${date(result.orderOption.expectedDate)}`, `All of it ships ${date(result.orderOption.expectedDate)}`)}</small>}
          {!!result.alternatives?.length && <small>{say("Zamiennik od ręki:", "Substitute in stock:")} {result.alternatives.map(productName).join(", ")}</small>}</span><StockTag product={product} quantity={wanted} check={result} /></li>
      ))}</ul>
      {asked && <p className="shop-sum"><span>{say("Razem netto", "Total net")}</span><strong className="num">{money(sumOf(items))}</strong></p>}
      {current ? (
        <div className="actions">{asked && <button type="button" className="main" onClick={() => onOpen("order")}>{ordered ? say("Zobacz zamówienie", "See the order") : say("Przejdź do zamówienia", "Go to the order")}</button>}<button type="button" className={asked ? "" : "main"} onClick={() => onOpen("offer")}>{asked ? say("Zmień ilości", "Change quantities") : say("Podaj ilości", "Give quantities")}</button></div>
      ) : <div className="actions"><span className="quiet">{say("W rozmowie jest już nowsza oferta.", "The conversation has a newer offer now.")}</span><button type="button" onClick={() => onOpen("offer")}>{say("Pokaż ją", "Show it")}</button></div>}
    </Card>
  );
}

function Request({ request, thread, shop, title, alreadyOpen, onOpen }: { request: ChatOrderRequest; thread: SalesMessage[]; shop: Shop; title: string; alreadyOpen?: boolean; onOpen: Open }) {
  const { request: now, status } = shop.requests.get(request.id) ?? { request, status: request.status };
  const tone = requestTone[status];
  return (
    <Card title={`${title} ${request.id}`} label={requestWord(status)} tone={tone === "ok" ? "good" : tone}>
      {alreadyOpen && <p><strong>{say("Taka sama prośba już czeka. Nic nowego nie wysłaliśmy.", "The same request is already open. We sent nothing new.")}</strong></p>}
      <p className="quiet">{statusLine(status)}</p>
      <ul className="lines">{summaryFromRequest(now, collectKnowledge(thread).catalogue).lines.map((line) => <li key={line.sku}><span>{lineName(line)}</span><span className="money">{count(line.quantity, line)}</span></li>)}</ul>
      <p className="shop-sum"><span>{say("Do zapłaty", "To pay")}</span><strong className="num">{money(now.totalGross)}</strong></p>
      <div className="actions"><button type="button" onClick={() => onOpen("order", request.id)}>{say("Zobacz zamówienie", "See the order")}</button><TrailLink className="button" kind="order" id={request.id} /></div>
    </Card>
  );
}

/** Any result that has no card of its own. */
export function Fields({ title, value }: { title: string; value: unknown }) {
  return <details className="card fields"><summary>{title}</summary><pre>{JSON.stringify(value, null, 2)}</pre></details>;
}

export const lostWords = () => say("Praca została przerwana po Twoim potwierdzeniu. Nie wiadomo, czy zamówienie doszło do Northdesk. Zapytaj o nie agenta, zanim zamówisz jeszcze raz.", "The work was cut off after your confirmation. It is not known whether the order reached Northdesk. Ask the agent about it before you order again.");

interface Props {
  part: SalesPart;
  message: SalesMessage;
  thread: SalesMessage[];
  shop: Shop;
  /** The answer ended before it said what became of a confirmed order. */
  lost: boolean;
  decisionOf: (approvalId: string) => Decision;
  onOpen: Open;
}

export function NorthdeskPart({ part, message, thread, shop, lost, decisionOf, onOpen }: Props) {
  if (!("toolCallId" in part)) return null;
  const tool = part.type.replace(/^tool-/, "");
  if (INTERNAL_TOOLS.has(tool)) return null;
  const name = (TOOL_NAMES[tool] && say(TOOL_NAMES[tool].pl, TOOL_NAMES[tool].en)) ?? tool;

  if (part.state === "approval-requested") {
    if (!isWaiting(part)) return null;
    const decision = decisionOf(part.approval.id);
    if (isOrderPart(part) && part.state === "approval-requested") return <Confirmation part={part} thread={thread} decision={decision}><button type="button" onClick={() => onOpen("order")}>{say("Otwórz w oknie", "Open in the window")}</button></Confirmation>;
    return <Card title={name} label={say("czeka na potwierdzenie", "waits for confirmation")} tone="warn"><Fields title={say("Szczegóły", "Details")} value={part.input} /><div className="actions"><button type="button" className="main" disabled={decision.sending} onClick={() => decision.decide(true)}>{say("Potwierdzam", "Confirm")}</button><button type="button" disabled={decision.sending} onClick={() => decision.decide(false)}>{say("Anuluj", "Cancel")}</button></div></Card>;
  }
  if (isRefused(part)) return "approval" in part && part.approval?.isAutomatic ? null : <p className="quiet">{name}{say(": anulowane na karcie, nic nie zostało wysłane.", ": cancelled on the card, nothing was sent.")}</p>;
  if (part.state === "output-error") return <p className="quiet">{name}: {parseRefusal(part.errorText)?.message ?? say("nie udało się.", "it did not work.")}</p>;
  if (part.state === "approval-responded" && lost) return <p className="issue">{lostWords()}</p>;
  if (part.state !== "output-available") return <p className="quiet">{name}…</p>;

  switch (part.type) {
    case "tool-checkAvailability": {
      const { product, candidates } = part.output;
      if (!product) return candidates?.length
        ? <Card title={say("Dostępność", "Availability")} label={part.output.status === "ambiguous" ? say("kilka pasujących", "several match") : say("brak w ofercie", "not in the offer")} tone="warn"><p>{part.output.status === "ambiguous" ? say("Pasuje kilka produktów:", "Several products match:") : say(`Nie ma „${part.input.product}”, ale są:`, `There is no “${part.input.product}”, but there are:`)}</p><Products items={candidates} /></Card>
        : <Card title={say("Dostępność", "Availability")} label={say("brak w ofercie", "not in the offer")} tone="bad"><p>{say(`Brak produktu „${part.input.product}” w ofercie.`, `No product “${part.input.product}” in the offer.`)}</p></Card>;
      const checked = message.parts.flatMap((p): Checked[] => (p.type === "tool-checkAvailability" && p.state === "output-available" && p.output.product ? [{ key: partKey(message, p), result: p.output }] : []));
      return checked[0]!.key === partKey(message, part) ? <Offer checked={checked} shop={shop} onOpen={onOpen} /> : null;
    }
    case "tool-findProducts": return part.output.matches.length ? <Card title={say("Produkty", "Products")}><Products items={part.output.matches} /></Card> : <p className="quiet">{say("Brak produktów dla „", "No products for “")}{part.input.query}”.</p>;
    case "tool-findCompatible": return part.output.products.length
      ? <Card title={say(`Pasuje do: ${part.output.device ?? part.output.cartridgeCodes.join(", ")}`, `Fits: ${part.output.device ?? part.output.cartridgeCodes.join(", ")}`)} label={part.output.status === "suggested" ? say("sprawdź kod na wkładzie", "check the code on the cartridge") : undefined} tone={part.output.status === "suggested" ? "warn" : ""}><Products items={part.output.products} /></Card>
      : <p className="quiet">{part.output.status === "device_unknown" ? say("Nie rozpoznano modelu urządzenia.", "The model of the device was not recognised.") : say("Brak pasującego produktu w ofercie.", "No matching product in the offer.")}</p>;
    case "tool-suggestAddOns": return part.output.suggestions.length ? <Card title={say("Może się przydać", "May be useful")}><Products items={part.output.suggestions.map((s) => s.product)} /></Card> : null;
    case "tool-identifyCustomer": return <p className="quiet">{name}: {part.output.customer ? `${part.output.customer.company}, ${part.output.customer.city}` : part.output.status === "ambiguous" ? say("pasuje kilka kont", "several accounts match") : say("brak konta", "no account")}</p>;
    case "tool-getRecentOrders": {
      const { customer, orders, openRequests } = part.output;
      const rows = [
        ...openRequests.map((r) => { const status = shop.requests.get(r.id)?.status ?? r.status; return { id: r.id, at: r.createdAt, net: r.total, tone: requestTone[status], word: requestWord(status) }; }),
        ...orders.map((o) => ({ id: o.id, at: o.placedAt, net: o.total, tone: orderTone[o.status], word: orderWord(o.status) })),
      ];
      return (
        <Card title={say(`Zamówienia: ${customer.company}`, `Orders: ${customer.company}`)}>
          {rows.length ? <ul className="lines">{rows.slice(0, SHORT).map((row) => <li key={row.id}><span><strong>{row.id}</strong><small>{date(row.at)}, {money(row.net)} {say("netto", "net")}</small></span><span className={`tag ${row.tone}`}>{row.word}</span></li>)}</ul> : <p>{say("Nie ma jeszcze żadnych zamówień.", "There are no orders yet.")}</p>}
          {rows.length > 0 && <div className="actions"><button type="button" onClick={() => onOpen("history")}>{rows.length > SHORT ? say(`Zobacz wszystkie: ${rows.length}`, `See all: ${rows.length}`) : say("Zobacz historię", "See the history")}</button></div>}
        </Card>
      );
    }
    case "tool-requestOrder": return <Request request={part.output.request} alreadyOpen={part.output.alreadyOpen} thread={thread} shop={shop} title={say("Prośba o zamówienie", "Order request")} onOpen={onOpen} />;
    case "tool-amendOrderRequest": return <Request request={part.output.request} thread={thread} shop={shop} title={say("Zmienione zamówienie", "Changed order")} onOpen={onOpen} />;
    case "tool-cancelOrderRequest": return <Request request={part.output.request} thread={thread} shop={shop} title={say("Prośba", "Request")} onOpen={onOpen} />;
    default: return <Fields title={name} value={(part as { output?: unknown }).output} />;
  }
}
