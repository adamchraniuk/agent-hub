import { useState } from "react";
import type { Quality } from "@/lib/quality";
import { zl } from "@/lib/rules";

type Case = Quality["cases"][number];
const LABELS = 300;
const WIDTH = 960;
const ROW = 30;
const NAMES = ["Najwięcej mocy", "Cichy i z zapasem"];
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
      <p className="tip" role="status">{over === null ? "Najedź na wiersz, żeby zobaczyć szczegóły." : `${rows[over]!.text} ${tip(rows[over]!)}`}</p>
    </div>
  );
}

export function QualityView({ quality }: { quality: Quality | null }) {
  if (!quality) return <section className="ask"><p>Nie ma jeszcze wyników. Uruchom <code>bun run eval</code>.</p></section>;
  const { cases } = quality;
  const priced = cases.filter((c) => c.prices.length && c.budget !== null);
  const builds = cases.reduce((n, c) => n + c.prices.length, 0);
  const good = cases.reduce((n, c) => n + c.good, 0);
  const top = Math.ceil(Math.max(...priced.flatMap((c) => [c.budget!, ...c.prices])) / 5000) * 5000;
  const slow = Math.ceil(Math.max(...cases.map((c) => c.seconds)) / 20) * 20;
  const tiles = [
    [`${cases.filter((c) => !c.wrong.length).length} z ${cases.length}`, "opisów bez błędu"], [`${good} z ${builds}`, "zestawów zgodnych z regułami i budżetem"],
    [String(cases.reduce((n, c) => n + c.corrections, 0)), "poprawek odesłanych do modelu"], [`${Math.max(...cases.map((c) => c.seconds))} s`, "najdłuższe czekanie"],
  ];
  return (
    <div className="quality">
      <section className="ask">
        <h2>Jak dobrze działa agent</h2>
        <p><small>Ocena z {quality.date.split("-").reverse().join(".")}, model {quality.model}, każdy opis raz. Sprawdza reguły i budżet, a nie to, czy znawca sprzętu wybrałby tak samo.</small></p>
        <ul className="tiles">{tiles.map(([value, label]) => <li key={label}><strong>{value}</strong><span>{label}</span></li>)}</ul>
      </section>
      <section className="ask">
        <h2>Cena zestawów a budżet</h2>
        <ul className="legend">{NAMES.map((n, i) => <li key={n}><span className={`dot v${i}`} />{n}</li>)}<li><span className="limit" />Budżet</li></ul>
        <Chart rows={priced} max={top} ticks={Array.from({ length: top / 5000 + 1 }, (_, i) => i * 5000)} unit={(v) => `${v / 1000} tys. zł`} label="Cena obu zestawów i budżet dla każdego opisu"
          tip={(c) => `Budżet ${zl(c.budget!)}. ${c.prices.map((p, i) => `${NAMES[i]}: ${zl(p)}`).join(". ")}.`}
          draw={(c, x) => <><line className="budget" x1={x(c.budget!)} x2={x(c.budget!)} y1={4} y2={ROW - 4} />{c.prices.map((p, i) => <circle key={i} className={`v${i}`} cx={x(p)} cy={i ? 20 : 10} r={4.5} />)}</>} />
      </section>
      <section className="ask">
        <h2>Czas odpowiedzi</h2>
        <Chart rows={cases} max={slow} ticks={Array.from({ length: slow / 20 + 1 }, (_, i) => i * 20)} unit={(v) => `${v} s`} label="Czas od opisu do wyniku"
          tip={(c) => `${c.seconds} s${c.prices.length ? "" : ", bez pytania modelu o części"}.`}
          draw={(c, x) => <><path className="bar" d={`M${LABELS} 8 H${x(c.seconds) - 4} q4 0 4 4 v6 q0 4 -4 4 H${LABELS} Z`} /><text className="value" x={x(c.seconds) + 8} y={ROW / 2 + 4}>{c.seconds} s</text></>} />
      </section>
      <details className="ask"><summary>Wszystkie wyniki w tabeli</summary>
        <div className="canvas"><table><thead><tr><th>Opis</th><th>Wynik</th><th>Budżet</th><th>Zestawy</th><th>Czas</th></tr></thead>
          <tbody>{cases.map((c) => <tr key={c.text}><td>{c.text}</td><td>{c.wrong.length ? c.wrong.join("; ") : "✓ dobrze"}</td><td>{c.budget === null ? "nie podano" : zl(c.budget)}</td><td>{c.prices.length ? c.prices.map(zl).join(", ") : c.cheapest ? `za mało, trzeba ${zl(c.cheapest)}` : "nic nie pasuje"}</td><td>{c.seconds} s</td></tr>)}</tbody></table></div>
      </details>
    </div>
  );
}
