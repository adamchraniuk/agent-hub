import { say } from "language";
import type { PcBuildsData } from "@/lib/contract";

type Card = NonNullable<PcBuildsData["cards"]>[number];

function BuildView({ card }: { card: Card }) {
  return (
    <>
      <p className="sum">{card.total}{card.budget && <small>{card.budget}</small>}</p>
      <ul className="lines">{card.lines.map((l) => <li key={l.kind}><span><small>{l.kind}</small><strong>{l.name}</strong>{l.reason && <small>{l.reason}</small>}</span><span className="money">{l.price}</span></li>)}</ul>
      <p className={card.ok ? "verdict" : "verdict bad"}>{card.verdict}</p>
      {card.checks.length > 0 && <details><summary>{say("Szczegóły", "Details")}</summary><ul className="plain">{card.checks.map((c) => <li key={c.title}><strong>{c.title}.</strong> {c.detail}</li>)}</ul></details>}
    </>
  );
}

export function PcCard({ data, chosen, onChoose, active }: { data: PcBuildsData; chosen?: string; onChoose: (name: string) => void; active: boolean }) {
  if (!data.cards) return data.proposals?.length ? <p className="quiet">{say("Karta z wcześniejszej wersji huba", "A card from an earlier version of the hub")}: {data.proposals.map((p) => `"${p.name}"`).join(", ")}. {say("Napisz, co zmienić, a zobaczysz ją od nowa.", "Write what to change, and you will see it again.")}</p> : null;
  if (!data.cards.length) return null;
  const choice = active && data.cards.length > 1;
  const current = data.cards.some((c) => c.name === chosen) ? chosen : (data.chosen ?? data.cards[0]!.name);
  return (
    <div>
      <p className="quiet">{data.summary}. {say("Ceny są szacunkowe.", "The prices are estimates.")}</p>
      <div className="builds">
        {data.cards.map((card) => (
          <section key={card.name} className={`card ${data.shortage ? "warn" : choice && card.name === current ? "chosen" : ""}`} aria-label={card.name} data-testid="build">
            <header><span className="card-title">{card.name}</span>{choice && card.name === current && <span className="card-label">{say("wybrany", "chosen")}</span>}</header>
            <BuildView card={card} />
            {choice && <div className="actions"><button type="button" disabled={card.name === current} aria-pressed={card.name === current} onClick={() => onChoose(card.name)}>{card.name === current ? say("Zmiany dotyczą tego zestawu", "Changes apply to this build") : say("Zmieniaj ten zestaw", "Change this build")}</button></div>}
          </section>
        ))}
      </div>
    </div>
  );
}
