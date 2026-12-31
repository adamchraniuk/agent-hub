import { say } from "language";
import type { AvailabilityResult, CatalogueItem } from "@/lib/agents/vendor/northdesk/types";

/** `check` knows more than the stock only for the quantity that it was made for. */
export function StockTag({ product, quantity, check }: { product: CatalogueItem; quantity: number | undefined; check: AvailabilityResult }) {
  if (quantity === 0) return <span className="tag">{say("Pominięte", "Left out")}</span>;
  const wanted = quantity ?? 1;
  const now = Math.min(wanted, product.available);
  if (now === wanted) return <span className="tag ok">{say("Od ręki", "In stock")}</span>;
  if (now) return <span className="tag warn">{say(`Od ręki ${now} z ${wanted}`, `In stock ${now} of ${wanted}`)}</span>;
  return quantity !== undefined && check.orderOption ? <span className="tag warn">{say("Na zamówienie", "To order")}</span> : <span className="tag bad">{say("Brak na stanie", "Out of stock")}</span>;
}
