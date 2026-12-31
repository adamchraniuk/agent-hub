import { say } from "language";
import type { PcBuildsData } from "@/lib/contract";

export type Build = NonNullable<PcBuildsData["cards"]>[number];

/** The build that the next message changes. */
export const chosenOf = (data: PcBuildsData, asked?: string) => (data.cards?.some((c) => c.name === asked) ? asked : (data.chosen ?? data.cards?.[0]?.name));
export const toneOf = ({ ok, checks }: Build) => (!ok ? "bad" : checks.length ? "warn" : "ok");
const cardOf = ({ lines }: Build) => lines.find(({ kind }) => kind === "Karta graficzna" || kind === "Graphics card")?.name;

export function ChooseBuild({ name, current, onChoose }: { name: string; current: boolean; onChoose: (name: string) => void }) {
  return <button type="button" className="s" disabled={current} aria-pressed={current} aria-label={current ? undefined : `${say("Zmieniaj ten zestaw", "Change this build")}: ${name}`} onClick={() => onChoose(name)}>{current ? say("Zmiany dotyczą tego zestawu", "Changes apply to this build") : say("Zmieniaj ten zestaw", "Change this build")}</button>;
}

interface Props {
  data: PcBuildsData;
  chosen?: string;
  onChoose?: (name: string) => void;
  onOpen?: () => void;
}

/** `onChoose` only for the last builds of a conversation, because the agent changes those. */
export function PcCard({ data, chosen, onChoose, onOpen }: Props) {
  if (!data.cards) return data.proposals?.length ? <p className="quiet">{say("Karta z wcześniejszej wersji huba", "A card from an earlier version of the hub")}: {data.proposals.map((p) => `"${p.name}"`).join(", ")}. {say("Napisz, co zmienić, a zobaczysz ją od nowa.", "Write what to change, and you will see it again.")}</p> : null;
  if (!data.cards.length) return null;
  const many = data.cards.length > 1;
  const current = chosenOf(data, chosen);
  return (
    <section className={`card pc ${data.shortage ? "warn" : ""}`} aria-label={say("Zestawy komputerowe", "Computer builds")}>
      <header><span className="card-title">{say("Komputer", "Computer")}</span><span className="quiet">{data.summary}</span></header>
      <ul className="lines">{data.cards.map((build) => (
        <li key={build.name} data-testid="build" aria-label={build.name}>
          <span><strong>{build.name}</strong><small>{cardOf(build) ?? say("bez osobnej karty graficznej", "no separate graphics card")}</small></span>
          <span className="money">{build.total}{build.budget && <small>{build.budget}</small>}</span>
          <div className="row"><span className={`verdict ${toneOf(build)}`}>{build.verdict}</span>{many && onChoose && <ChooseBuild name={build.name} current={build.name === current} onChoose={onChoose} />}</div>
        </li>
      ))}</ul>
      <p className="quiet">{say("Ceny są szacunkowe.", "The prices are estimates.")}</p>
      {onOpen && <div className="actions"><button type="button" className="main" onClick={onOpen}>{many ? say("Porównaj zestawy", "Compare the builds") : say("Zobacz części", "See the parts")}</button></div>}
    </section>
  );
}
