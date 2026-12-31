import { say } from "language";
import { type Basis, same, type Shown, stateOf } from "./build";
import { buildName } from "@/lib/buildNames";
import { isOwned, partOf } from "@/lib/catalog";
import { zl } from "@/lib/rules";
import { type Kind, kindName, KINDS } from "@/lib/types";

/** The roles are written out, because on a phone the rows are drawn as a grid and a browser may then forget that this is a table. */
export function Compare({ basis, builds, working, onEdit }: { basis: Basis; builds: Shown[]; working: (index: number) => boolean; onEdit: (index: number) => void }) {
  const cell = ({ build }: Shown, kind: Kind) => {
    const slot = build[kind];
    if (!slot) return kind === "gpu" ? say("bez osobnej karty", "no separate card") : kind === "cooler" ? say("z zestawu procesora", "the one that comes with the processor") : say("brak", "none");
    const part = partOf(basis.catalog, kind, slot);
    return <>{part?.name ?? say("część spoza katalogu", "a part outside the catalogue")}<small className="num">{isOwned(slot) ? say("już masz", "you have it") : part?.price ? zl(part.price) : say("brak ceny", "no price")}</small></>;
  };
  return (
    <section aria-label={say("Porównanie zestawów", "Comparison of the builds")}>
      <div className="compare-in"><table role="table" className="compare">
        <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col"><span className="vh">{say("Część", "Part")}</span></th>{builds.map((shown, i) => {
          const { sum, left, over, tone, short } = stateOf(basis, shown.build);
          return <th role="columnheader" scope="col" key={shown.name} data-testid="build" aria-busy={working(i)}><h3>{buildName(shown.name)}</h3><strong className="num">{sum}</strong><span className={`tag ${tone}`}>{short}</span><small className={over ? "over" : ""}>{left}</small></th>;
        })}</tr></thead>
        <tbody role="rowgroup">
          {KINDS.map((kind) => {
            const alike = builds.every(({ build }) => same(build[kind], builds[0]!.build[kind]));
            return <tr role="row" key={kind} className={alike ? "same" : ""} data-testid={`compare-${kind}`}><th role="rowheader" scope="row">{kindName(kind)}</th>{builds.map((shown) => <td role="cell" key={shown.name}>{cell(shown, kind)}</td>)}</tr>;
          })}
          <tr role="row" className="go"><th role="rowheader" scope="row"><span className="vh">{say("Zmiana", "Change")}</span></th>{builds.map((shown, i) => <td role="cell" key={shown.name}><button type="button" onClick={() => onEdit(i)} aria-label={say(`Zmień części: ${buildName(shown.name)}`, `Change parts: ${buildName(shown.name)}`)}>{say("Zmień części", "Change parts")}</button></td>)}</tr>
        </tbody>
      </table></div>
      <p className="q">{say("Przygaszony tekst: ta sama część w obu zestawach.", "Quieter text: the same part in both builds.")}</p>
    </section>
  );
}
