import { say } from "language";
import { useMemo } from "react";
import { type Basis, optionsOf } from "./build";
import { zl } from "@/lib/rules";
import { type Build, type Kind, kindName } from "@/lib/types";

const differenceOf = (difference: number | null) =>
  difference === null ? say("różnica nieznana", "difference unknown") : difference === 0 ? say("tyle samo", "the same price") : `${difference > 0 ? "+" : "−"}${zl(Math.abs(difference))}`;

export function PartOptions({ basis, build, kind, busy, onChoose }: { basis: Basis; build: Build; kind: Kind; busy: boolean; onChoose: (id: string) => void }) {
  const options = useMemo(() => optionsOf(basis, build, kind), [basis, build, kind]);
  return (
    <ul className="options" aria-label={say(`${kindName(kind)}: do wyboru`, `${kindName(kind)}: options`)}>{options.map(({ id, name, price, difference, fit, why }) => (
      <li key={id}><button type="button" className={fit} disabled={busy} data-fit={fit} onClick={() => onChoose(id)}>
        <span><b>{name}</b><small>{why}</small></span>
        <span className="num">{price === null ? <b>{say("brak ceny", "no price")}</b> : <><b>{differenceOf(difference)}</b>{id && <small>{zl(price)}</small>}</>}</span>
      </button></li>
    ))}</ul>
  );
}
