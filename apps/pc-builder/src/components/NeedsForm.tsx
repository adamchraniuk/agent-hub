import { say } from "language";
import { useState } from "react";
import { budgetProblem } from "@/lib/budget";
import { BUDGET, type Build, type Kind, kindName, KINDS, type Needs, type Part, RESOLUTIONS, useName, USES } from "@/lib/types";

interface Props {
  catalog: Part[];
  needs: Needs;
  owned: Build;
  disabled: boolean;
  onNeeds: (needs: Needs) => void;
  onOwned: (owned: Build) => void;
}

export function NeedsForm({ catalog, needs, owned, disabled, onNeeds, onOwned }: Props) {
  const [kind, setKind] = useState<Kind>("case");
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const set = (change: Partial<Needs>) => onNeeds({ ...needs, ...change });
  const amount = (id: string, label: string, key: "budget" | "ramGb" | "storageGb", min: number, max: number, hint: string) => (
    <label className="f" htmlFor={id}>{label}
      <input id={id} type="number" min={min} max={max} placeholder={hint} defaultValue={needs[key] ?? ""} key={`${id}-${needs[key] ?? ""}`}
        onBlur={(e) => {
          const v = Math.round(Number(e.target.value));
          if (key === "budget") {
            const wrong = e.target.value === "" ? null : budgetProblem(v);
            setProblem(wrong);
            if (wrong) {
              e.target.value = "";
              return set({ budget: null });
            }
          }
          set({ [key]: e.target.value === "" || !Number.isFinite(v) ? null : Math.min(max, Math.max(min, v)) });
        }} />
    </label>
  );
  const add = () => {
    const known = catalog.find((p) => p.kind === kind && p.id === name);
    if (!name.trim()) return;
    onOwned({ ...owned, [kind]: known ? { id: known.id, owned: true } : { unlisted: name.trim().slice(0, 80) } });
    setName("");
  };
  return (
    <fieldset className="needs" disabled={disabled}>
      <div className="grid">
        <label className="f" htmlFor="use">{say("Do czego", "Purpose")}
          <select id="use" value={needs.use} onChange={(e) => set({ use: e.target.value as Needs["use"] })}>{USES.map((u) => <option key={u} value={u}>{useName(u)}</option>)}</select>
        </label>
        {amount("budget", say("Budżet (zł)", "Budget (zł)"), "budget", BUDGET.min, BUDGET.max, say("nie podano", "not given"))}
        <label className="f" htmlFor="resolution">Monitor
          <select id="resolution" value={needs.resolution ?? ""} onChange={(e) => set({ resolution: (e.target.value || null) as Needs["resolution"] })}>
            <option value="">{say("nie podano", "not given")}</option>{RESOLUTIONS.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
        {amount("ram", say("Pamięć, min. (GB)", "Memory, min. (GB)"), "ramGb", 8, 256, say("dobierz", "choose for me"))}
        {amount("disk", say("Dysk, min. (GB)", "Disk, min. (GB)"), "storageGb", 250, 16_000, say("dobierz", "choose for me"))}
      </div>
      {problem && needs.budget === null && <p className="issue" role="alert">{problem}</p>}
      <div className="row">
        {([["quiet", say("Cichy", "Quiet")], ["small", say("Mała obudowa", "Small case")], ["wifi", "Wi-Fi"]] as const).map(([key, label]) => <label key={key} className="c"><input type="checkbox" checked={needs[key]} onChange={(e) => set({ [key]: e.target.checked })} /> {label}</label>)}
      </div>
      <label className="f" htmlFor="wishes">{say("Inne życzenia", "Other wishes")}<textarea id="wishes" rows={2} maxLength={600} value={needs.wishes} onChange={(e) => set({ wishes: e.target.value })} /></label>
      <h3>{say("Już mam", "I already have")}</h3>
      <ul className="owned" data-testid="owned">
        {KINDS.filter((k) => owned[k]).map((k) => {
          const slot = owned[k]!;
          return <li key={k}><span><strong>{kindName(k)}</strong> {"unlisted" in slot ? <>{slot.unlisted} <small>{say("spoza katalogu, więc zgodność trzeba sprawdzić samemu", "outside the catalogue, so you have to check yourself whether it fits")}</small></> : catalog.find((p) => p.id === slot.id)?.name}</span>
            <button type="button" onClick={() => { const { [k]: _, ...rest } = owned; onOwned(rest); }}>{say("Usuń", "Remove")}</button></li>;
        })}
      </ul>
      <div className="row">
        <select aria-label={say("Rodzaj części, którą mam", "Kind of the part I have")} value={kind} onChange={(e) => { setKind(e.target.value as Kind); setName(""); }}>{KINDS.map((k) => <option key={k} value={k}>{kindName(k)}</option>)}</select>
        <select aria-label={say("Część z katalogu", "Part from the catalogue")} value={catalog.some((p) => p.id === name) ? name : ""} onChange={(e) => setName(e.target.value)}><option value="">{say("spoza katalogu", "outside the catalogue")}</option>{catalog.filter((p) => p.kind === kind).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        {!catalog.some((p) => p.id === name) && <input aria-label={say("Nazwa części, którą mam", "Name of the part I have")} maxLength={80} placeholder={say("nazwa", "name")} value={name} onChange={(e) => setName(e.target.value)} />}
        <button type="button" onClick={add} disabled={!name.trim()}>{say("Dodaj", "Add")}</button>
      </div>
    </fieldset>
  );
}
