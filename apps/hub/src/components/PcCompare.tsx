import { say } from "language";
import type { CSSProperties } from "react";
import type { PcBuildsData } from "@/lib/contract";
import { type Build, ChooseBuild, chosenOf, toneOf } from "./PcCard";

/** The kinds in the order of the builds, also when only one of them has a part of a kind. */
const kindsOf = (builds: Build[]) => builds.reduce<string[]>((kinds, { lines }) => {
  lines.forEach(({ kind }, at) => { if (!kinds.includes(kind)) kinds.splice(at ? kinds.indexOf(lines[at - 1]!.kind) + 1 : 0, 0, kind); });
  return kinds;
}, []);

/** All that the card of the agent says about the builds. The roles are written out, because in a narrow window the rows are drawn as a grid and a browser may then forget that this is a table. */
export function PcCompare({ data, chosen, onChoose }: { data: PcBuildsData; chosen?: string; onChoose?: (name: string) => void }) {
  const builds = data.cards ?? [];
  const many = builds.length > 1;
  const current = chosenOf(data, chosen);
  const line = (build: Build, kind: string) => build.lines.find((one) => one.kind === kind);
  return (
    <section className="pc-compare" aria-label={many ? say("Porównanie zestawów", "Comparison of the builds") : say("Części zestawu", "Parts of the build")}>
      <p className="quiet">{[data.summary, say("ceny są szacunkowe", "the prices are estimates")].filter(Boolean).join(" · ")}</p>
      <div className="compare-in" style={{ "--columns": builds.length } as CSSProperties}><table role="table" className="compare">
        <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col"><span className="vh">{say("Część", "Part")}</span></th>{builds.map((build) => (
          <th role="columnheader" scope="col" key={build.name} data-testid="build"><h3>{build.name}</h3><strong className="num">{build.total}</strong><span className={`verdict ${toneOf(build)}`}>{build.verdict}</span><small>{build.budget}</small></th>
        ))}</tr></thead>
        <tbody role="rowgroup">
          {kindsOf(builds).map((kind) => {
            const parts = builds.map((build) => line(build, kind));
            return (
              <tr role="row" key={kind} className={many && parts.every((part) => part?.name === parts[0]?.name) ? "same" : ""}><th role="rowheader" scope="row">{kind}</th>{parts.map((part, at) => (
                <td role="cell" key={builds[at]!.name}>{part ? <>{part.name}<small className="num">{part.price}</small>{part.reason && <small>{part.reason}</small>}</> : say("nie ma w tym zestawie", "not in this build")}</td>
              ))}</tr>
            );
          })}
          {builds.some(({ checks }) => checks.length) && <tr role="row"><th role="rowheader" scope="row">{say("Sprawdzenie", "Check")}</th>{builds.map(({ name, checks }) => <td role="cell" key={name}>{checks.length ? <ul className="plain">{checks.map((c) => <li key={c.title}><strong>{c.title}.</strong> {c.detail}</li>)}</ul> : "—"}</td>)}</tr>}
          {many && onChoose && <tr role="row" className="go"><th role="rowheader" scope="row"><span className="vh">{say("Wybór", "Choice")}</span></th>{builds.map(({ name }) => <td role="cell" key={name}><ChooseBuild name={name} current={name === current} onChoose={onChoose} /></td>)}</tr>}
        </tbody>
      </table></div>
      {many && <p className="quiet">{say("Przygaszony tekst: ta sama część w obu zestawach.", "Quieter text: the same part in both builds.")}</p>}
    </section>
  );
}
