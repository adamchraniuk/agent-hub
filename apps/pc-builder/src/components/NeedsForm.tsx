import { useState } from "react";
import { type Build, type Kind, KIND_NAMES, KINDS, type Needs, type Part, RESOLUTIONS, USE_NAMES, USES } from "@/lib/types";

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
  const set = (change: Partial<Needs>) => onNeeds({ ...needs, ...change });
  const amount = (id: string, label: string, key: "budget" | "ramGb" | "storageGb", min: number, max: number, hint: string) => (
    <label htmlFor={id}>{label}
      <input id={id} type="number" min={min} max={max} placeholder={hint} defaultValue={needs[key] ?? ""} key={`${id}-${needs[key] ?? ""}`}
        onBlur={(e) => { const v = Math.round(Number(e.target.value)); set({ [key]: e.target.value === "" || !Number.isFinite(v) ? null : Math.min(max, Math.max(min, v)) }); }} />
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
        <label htmlFor="use">Do czego
          <select id="use" value={needs.use} onChange={(e) => set({ use: e.target.value as Needs["use"] })}>{USES.map((u) => <option key={u} value={u}>{USE_NAMES[u]}</option>)}</select>
        </label>
        {amount("budget", "Budżet (zł)", "budget", 500, 100_000, "nie podano")}
        <label htmlFor="resolution">Monitor
          <select id="resolution" value={needs.resolution ?? ""} onChange={(e) => set({ resolution: (e.target.value || null) as Needs["resolution"] })}>
            <option value="">nie podano</option>{RESOLUTIONS.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
        {amount("ram", "Pamięć, min. (GB)", "ramGb", 8, 256, "dobierz")}
        {amount("disk", "Dysk, min. (GB)", "storageGb", 250, 16_000, "dobierz")}
      </div>
      <div className="row">
        {([["quiet", "Cichy"], ["small", "Mała obudowa"], ["wifi", "Wi-Fi"]] as const).map(([key, label]) => <label key={key} className="check"><input type="checkbox" checked={needs[key]} onChange={(e) => set({ [key]: e.target.checked })} /> {label}</label>)}
      </div>
      <label htmlFor="wishes">Inne życzenia<textarea id="wishes" rows={2} maxLength={600} value={needs.wishes} onChange={(e) => set({ wishes: e.target.value })} /></label>
      <h3>Już mam</h3>
      <ul className="owned" data-testid="owned">
        {KINDS.filter((k) => owned[k]).map((k) => {
          const slot = owned[k]!;
          return <li key={k}><span><strong>{KIND_NAMES[k]}</strong> {"unlisted" in slot ? <>{slot.unlisted} <small>spoza katalogu, więc zgodność trzeba sprawdzić samemu</small></> : catalog.find((p) => p.id === slot.id)?.name}</span>
            <button type="button" onClick={() => { const { [k]: _, ...rest } = owned; onOwned(rest); }}>Usuń</button></li>;
        })}
      </ul>
      <div className="row">
        <select aria-label="Rodzaj części, którą mam" value={kind} onChange={(e) => { setKind(e.target.value as Kind); setName(""); }}>{KINDS.map((k) => <option key={k} value={k}>{KIND_NAMES[k]}</option>)}</select>
        <select aria-label="Część z katalogu" value={catalog.some((p) => p.id === name) ? name : ""} onChange={(e) => setName(e.target.value)}><option value="">spoza katalogu</option>{catalog.filter((p) => p.kind === kind).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        {!catalog.some((p) => p.id === name) && <input aria-label="Nazwa części, którą mam" maxLength={80} placeholder="nazwa" value={name} onChange={(e) => setName(e.target.value)} />}
        <button type="button" onClick={add} disabled={!name.trim()}>Dodaj</button>
      </div>
    </fieldset>
  );
}
