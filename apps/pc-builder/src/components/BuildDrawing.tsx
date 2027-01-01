import { numbersOf, type Taken } from "pc-drawing";
import { PcChecks, PcSheet } from "pc-drawing/react";
import { type ReactNode, useMemo, useRef } from "react";
import { api } from "./api";
import { type Basis, type Shown, stateOf } from "./build";
import { buildName } from "@/lib/buildNames";
import { linesOf } from "@/lib/lines";
import type { Priced } from "@/lib/trial";
import type { Build, Fixed, MyPrices } from "@/lib/types";

interface Props {
  basis: Basis;
  shown: Shown;
  fixed: Fixed;
  prices: MyPrices;
  /** The other builds of the page ask for nothing. */
  visible: boolean;
  busy: boolean;
  onTake: (taken: Taken, build: Build) => void;
  children: (numbers: Map<string, number>) => ReactNode;
}

/** The drawing and the slider over the parts that the person changes. */
export function BuildDrawing({ basis, shown, fixed, prices, visible, busy, onTake, children }: Props) {
  const { name, build, reasons } = shown;
  const offers = useRef<Priced[]>([]);
  const lines = useMemo(() => linesOf(basis.catalog, build, reasons), [basis.catalog, build, reasons]);
  const { total, sum, left, short, tone, failed, verify } = stateOf(basis, build);
  const load = async () => {
    const counted = await api.budgets(basis.needs, fixed, prices, shown);
    offers.current = counted.offers;
    return counted.trial;
  };
  return (
    <div className="ground">
      <PcSheet id={JSON.stringify([build, fixed, basis.needs, prices])} card={{ name: buildName(name), total: sum, lines }} busy={busy} load={visible && total !== null ? load : undefined}
        onTake={(taken) => onTake(taken, offers.current.find(({ budget, seen }) => budget === taken.budget && seen === taken.seen)!.build)} own={children(numbersOf(lines))}>
        <h3>{buildName(name)}</h3>
        <p>{[sum, left].filter(Boolean).join(", ")}</p>
        <p className={tone}>{short}</p>
        <PcChecks checks={[...failed, ...verify]} />
      </PcSheet>
    </div>
  );
}
