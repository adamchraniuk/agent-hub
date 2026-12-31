import { say } from "language";
import { useState } from "react";
import { buildName } from "@/lib/buildNames";
import { day } from "@/lib/day";
import type { Quality } from "@/lib/quality";
import { zl } from "@/lib/rules";

type Case = Quality["cases"][number];
const LABELS = 300;
const WIDTH = 960;
const ROW = 30;
const names = () => [say("Najwięcej mocy", "Most power"), buildName("Cichy i z zapasem")];
const short = (text: string) => (text.length > 44 ? `${text.slice(0, 42).trimEnd()}…` : text);

function Chart({ rows, max, ticks, unit, label, tip, draw }: { rows: Case[]; max: number; ticks: number[]; unit: (v: number) => string; label: string; tip: (c: Case) => string; draw: (c: Case, x: (v: number) => number) => React.ReactNode }) {
  const [over, setOver] = useState<number | null>(null);
  const x = (v: number) => LABELS + (v / max) * (WIDTH - LABELS - 60);
  const height = rows.length * ROW + 30;
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label={label}>
        {ticks.map((t) => <g key={t}><line className="tick" x1={x(t)} x2={x(t)} y1={4} y2={height - 24} /><text className="axis" x={x(t)} y={height - 8}>{unit(t)}</text></g>)}
        {rows.map((c, i) => (
          <g key={c.text} transform={`translate(0 ${i * ROW + 4})`} onMouseEnter={() => setOver(i)} onMouseLeave={() => setOver(null)}>
            <rect className={over === i ? "hit over" : "hit"} width={WIDTH} height={ROW} rx={4} />
            <text className="name" x={LABELS - 14} y={ROW / 2 + 4}>{short(c.text)}</text>
            {draw(c, x)}
          </g>
        ))}
      </svg>
      <p className="tip" role="status">{over === null ? say("Najedź na wiersz, żeby zobaczyć szczegóły.", "Point at a row to see the details.") : `${rows[over]!.text} ${tip(rows[over]!)}`}</p>
    </div>
  );
}

export function QualityView({ quality }: { quality: Quality | null }) {
  if (!quality) return <section className="ask"><p>{say("Nie ma jeszcze wyników. Uruchom", "There are no results yet. Run")} <code>bun run eval</code>.</p></section>;
  const { cases } = quality;
  const priced = cases.filter((c) => c.prices.length && c.budget !== null);
  const builds = cases.reduce((n, c) => n + c.prices.length, 0);
  const good = cases.reduce((n, c) => n + c.good, 0);
  const top = Math.ceil(Math.max(...priced.flatMap((c) => [c.budget!, ...c.prices])) / 5000) * 5000;
  const slow = Math.ceil(Math.max(...cases.map((c) => c.seconds)) / 20) * 20;
  const tiles = [
    [say(`${cases.filter((c) => !c.wrong.length).length} z ${cases.length}`, `${cases.filter((c) => !c.wrong.length).length} of ${cases.length}`), say("opisów bez błędu", "descriptions without a mistake")], [say(`${good} z ${builds}`, `${good} of ${builds}`), say("zestawów zgodnych z regułami i budżetem", "builds within the rules and the budget")],
    [String(cases.reduce((n, c) => n + c.corrections, 0)), say("poprawek odesłanych do modelu", "corrections sent back to the model")], [`${Math.max(...cases.map((c) => c.seconds))} s`, say("najdłuższe czekanie", "longest wait")],
  ];
  return (
    <div className="quality">
      <section className="ask">
        <h2>{say("Jak dobrze działa agent", "How well the agent works")}</h2>
        <p><small>{say(`Ocena z ${day(quality.date)}, model ${quality.model}, każdy opis raz. Sprawdza reguły i budżet, a nie to, czy znawca sprzętu wybrałby tak samo.`, `Evaluation from ${day(quality.date)}, model ${quality.model}, each description once. It checks the rules and the budget, not whether an expert would choose the same.`)}</small></p>
        <ul className="tiles">{tiles.map(([value, label]) => <li key={label}><strong>{value}</strong><span>{label}</span></li>)}</ul>
      </section>
      <section className="ask">
        <h2>{say("Cena zestawów a budżet", "Price of the builds and the budget")}</h2>
        <ul className="legend">{names().map((n, i) => <li key={n}><span className={`dot v${i}`} />{n}</li>)}<li><span className="limit" />{say("Budżet", "Budget")}</li></ul>
        <Chart rows={priced} max={top} ticks={Array.from({ length: top / 5000 + 1 }, (_, i) => i * 5000)} unit={(v) => say(`${v / 1000} tys. zł`, `${v / 1000}k zł`)} label={say("Cena obu zestawów i budżet dla każdego opisu", "Price of both builds and the budget for each description")}
          tip={(c) => `${say("Budżet", "Budget")} ${zl(c.budget!)}. ${c.prices.map((p, i) => `${names()[i]}: ${zl(p)}`).join(". ")}.`}
          draw={(c, x) => <><line className="budget" x1={x(c.budget!)} x2={x(c.budget!)} y1={4} y2={ROW - 4} />{c.prices.map((p, i) => i ? <rect key={i} className="v1" x={x(p) - 4} y={16} width={8} height={8} /> : <circle key={i} className="v0" cx={x(p)} cy={10} r={4.5} />)}</>} />
      </section>
      <section className="ask">
        <h2>{say("Czas odpowiedzi", "Time to answer")}</h2>
        <Chart rows={cases} max={slow} ticks={Array.from({ length: slow / 20 + 1 }, (_, i) => i * 20)} unit={(v) => `${v} s`} label={say("Czas od opisu do wyniku", "Time from the description to the result")}
          tip={(c) => `${c.seconds} s${c.prices.length ? "" : say(", bez pytania modelu o części", ", without asking the model for parts")}.`}
          draw={(c, x) => <><path className="bar" d={`M${LABELS} 8 H${x(c.seconds) - 4} q4 0 4 4 v6 q0 4 -4 4 H${LABELS} Z`} /><text className="value" x={x(c.seconds) + 8} y={ROW / 2 + 4}>{c.seconds} s</text></>} />
      </section>
      <details className="ask"><summary>{say("Wszystkie wyniki w tabeli", "All results in a table")}</summary>
        <div className="canvas"><table><thead><tr><th>{say("Opis", "Description")}</th><th>{say("Wynik", "Result")}</th><th>{say("Budżet", "Budget")}</th><th>{say("Zestawy", "Builds")}</th><th>{say("Czas", "Time")}</th></tr></thead>
          <tbody>{cases.map((c) => <tr key={c.text}><td>{c.text}</td><td>{c.wrong.length ? c.wrong.join("; ") : say("✓ dobrze", "✓ good")}</td><td>{c.budget === null ? say("nie podano", "not given") : zl(c.budget)}</td><td>{c.prices.length ? c.prices.map(zl).join(", ") : c.cheapest ? say(`za mało, trzeba ${zl(c.cheapest)}`, `too little, ${zl(c.cheapest)} needed`) : say("nic nie pasuje", "nothing fits")}</td><td>{c.seconds} s</td></tr>)}</tbody></table></div>
      </details>
    </div>
  );
}
