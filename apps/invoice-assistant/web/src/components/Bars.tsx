import { useLanguage } from "language/react";
import { formats } from "./words";

export function Bars({ rows }: { rows: { name: string; amount: number }[] }) {
  const format = formats(useLanguage());
  const sorted = rows.toSorted((a, b) => b.amount - a.amount);
  const most = Math.max(1, sorted[0]?.amount ?? 0);
  return <div className="bars">{sorted.map(({ name, amount }) => <div key={name}><span>{name}</span><i style={{ width: `${Math.max(0, (amount / most) * 100)}%` }} /><span className="num">{format.money(amount)}</span></div>)}</div>;
}
