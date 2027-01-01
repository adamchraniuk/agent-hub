import { say } from "language";
import type { ReactNode } from "react";
import { vat } from "@/lib/agents/vendor/northdesk/format";
import type { OrderSummaryData, SummaryLine } from "@/lib/agents/vendor/northdesk/salesChat";
import type { AvailabilityResult } from "@/lib/agents/vendor/northdesk/types";
import { date, money, piecesLine, productName, quantity, unitLabel } from "./northdeskFormat";

/** `quantity` is missing where the person has not said how much. */
export type FormLine = Omit<SummaryLine, "quantity"> & { quantity?: number; /** Where the quantity is written by hand. */ field?: ReactNode; note?: ReactNode; /** The agent checked this quantity, and the missing part cannot be ordered. */ lacks?: boolean };
export interface Stamped { word: string; tone?: "waits" | "open" | "off" | "bad" | ""; at?: string }
export type Sums = Pick<OrderSummaryData, "total" | "totalGross" | "vatRate" | "shipDate" | "deliveryDate"> & { /** The agent has not said the VAT rate of these products. */ noRate?: boolean; /** The agent has not checked these quantities, so the form says nothing of a date. */ noDate?: boolean };

interface Props {
  title: string;
  stamp?: Stamped;
  facts?: ReactNode;
  parts: { title?: string; lines: FormLine[] }[];
  sums?: Sums;
  /** In the chat, where the whole form is one click away. */
  short?: boolean;
  /** Beside the sums. */
  remarks?: ReactNode;
  /** What to do with the form. */
  children?: ReactNode;
}

export const count = (value: number, line: Omit<SummaryLine, "quantity">) => (line.unit || line.unitPl ? quantity(value, line) : String(value));
export const Fact = ({ name, children }: { name: string; children: ReactNode }) => <div><dt>{name}</dt><dd>{children}</dd></div>;

function waits(line: FormLine, part: number) {
  if (line.lacks) return say(`brakuje ${part}`, `${part} missing`);
  if (line.toOrderSource === "planned_restock") return say(`${part} z dostawy w drodze`, `${part} from a delivery on its way`);
  if (line.toOrderSource) return say(`${part} do zamówienia u dostawcy`, `${part} to order from the supplier`);
  return say(`${part} musi poczekać`, `${part} must wait`);
}

/** The wanted quantity as a strip: what is on the shelf, and what has to come. */
function Stock({ line }: { line: FormLine }) {
  const { quantity: wanted, fromStock: now, toOrder: later } = line;
  if (wanted === 0) return <p className="stock">{say("Pominięte", "Left out")}</p>;
  if (!wanted || now === undefined || later === undefined) return null;
  return (
    <p className={line.lacks ? "stock lacks" : "stock"}>
      <span className="strip" aria-hidden="true">{now > 0 && <i style={{ flexGrow: now }} />}{later > 0 && <i className="later" style={{ flexGrow: later }} />}</span>
      {!later ? say("Od ręki", "In stock") : now ? `${say(`Od ręki ${now} z ${wanted}`, `In stock ${now} of ${wanted}`)}, ${waits(line, later)}` : `${say("Brak na stanie", "Out of stock")}, ${waits(line, later)}`}
    </p>
  );
}

function Line({ line, short }: { line: FormLine; short?: boolean }) {
  const { quantity: many, unitPrice: price } = line;
  const sum = price === undefined ? say("cena do potwierdzenia", "price to be confirmed") : many === undefined ? "—" : money(Math.round(many * price * 100) / 100);
  const pieces = many ? piecesLine(many, line) : undefined;
  return (
    <li className={many === 0 ? "out" : undefined}>
      <div className="what"><strong>{say(line.name, line.nameEn ?? line.name)}</strong>{price !== undefined && <small>{short && many !== undefined && `${count(many, line)} × `}{money(price)}{!short && ` / ${unitLabel(line)}`}</small>}{!short && pieces && <small>{pieces}</small>}</div>
      {!short && <div className="many">{line.field ?? <b className="num">{many !== undefined && count(many, line)}</b>}</div>}
      <b className="sum num">{sum}</b>
      <Stock line={line} />
      {line.note && <div className="margin">{line.note}</div>}
    </li>
  );
}

function Totals({ of: { total: net, totalGross: gross, vatRate, shipDate, deliveryDate, noRate, noDate } }: { of: Sums }) {
  const tax = net !== undefined && gross !== undefined ? vat(net, gross, vatRate) : undefined;
  return (
    <dl className="sums">
      <dt>{say("Netto", "Net")}</dt><dd>{net === undefined ? say("do potwierdzenia", "to be confirmed") : money(net)}</dd>
      {tax && <><dt>VAT {tax.percent}</dt><dd>{money(tax.amount)}</dd><dt className="pay">{say("Do zapłaty", "To pay")}</dt><dd className="pay">{money(gross!)}</dd></>}
      {noRate && <><dt>VAT</dt><dd>{say("doliczy agent", "added by the agent")}</dd></>}
      {!noDate && <><dt>{say("Do wysłania", "Ships")}</dt><dd>{shipDate ? date(shipDate) : say("termin do potwierdzenia", "date to be confirmed")}</dd></>}
      {!noDate && deliveryDate && <><dt>{say("Dostawa ok.", "Delivery about")}</dt><dd>{date(deliveryDate)}</dd></>}
    </dl>
  );
}

/** One order as one sheet of paper: before it is sent, while it waits, and after. */
export function OrderForm({ title, stamp, facts, parts, sums, short, remarks, children }: Props) {
  return (
    <section className={short ? "doc order form short" : "doc order form"} aria-label={title}>
      <header><div><small>{say("Northdesk, artykuły biurowe", "Northdesk, office supplies")}</small><h3>{title}</h3></div>{stamp && <p className={`stamp ${stamp.tone ?? ""}`}>{stamp.word}{stamp.at && <span>{stamp.at}</span>}</p>}</header>
      {facts && <dl className="facts">{facts}</dl>}
      {parts.map(({ title: name, lines }, at) => <div key={at}>{name && <h4>{name}</h4>}<ul className="form-lines">{lines.map((line, i) => <Line key={`${line.sku} ${i}`} line={line} short={short} />)}</ul></div>)}
      {short ? <>{sums && <p className="short-sum"><span>{sums.totalGross === undefined ? say("Razem netto", "Total net") : say("Do zapłaty", "To pay")}</span><strong className="num">{money(sums.totalGross ?? sums.total ?? 0)}</strong></p>}{children}</>
        : <div className="foot"><div>{remarks}</div><div>{sums && <Totals of={sums} />}{children}</div></div>}
    </section>
  );
}

/** A product of the offer with the quantity that the agent checked, or with one that the person wants to try. */
export function checkedLine(check: AvailabilityResult, wanted = check.requestedQuantity): FormLine {
  const { sku, name, namePl, unit, unitPl, piecesPerUnit, unitPrice, available } = check.product!;
  const isChecked = wanted === check.requestedQuantity;
  const toOrder = Math.max(0, (wanted ?? 0) - available);
  const option = check.orderOption;
  return {
    sku, name: namePl || name, nameEn: name, unit, unitPl, piecesPerUnit, unitPrice, quantity: wanted, fromStock: (wanted ?? 0) - toOrder, toOrder,
    ...(isChecked && toOrder > 0 && (option ? { toOrderSource: option.source } : { lacks: true })),
    note: toOrder > 0 && <>
      <b>{!isChecked ? say("Termin poda agent, gdy sprawdzi tę ilość.", "The agent gives the date when it has checked this quantity.") : option ? say(`Całość do wysłania ${date(option.expectedDate)}.`, `All of it ships ${date(option.expectedDate)}.`) : say("Tej części nie da się zamówić.", "This part cannot be ordered.")}</b>
      {check.alternatives?.map((other) => <span key={other.sku}>{say("Zamiennik:", "Substitute:")} {productName(other)}, {money(other.unitPrice)}, {say("na stanie", "in stock")} {other.available}</span>)}
    </>,
  };
}
