import { useSay } from "language/react";
import { Menu } from "ui/react";
import { variantName } from "@/lib/names";
import type { Variant } from "@/lib/project";
import type { Skill } from "@/lib/skills";

export type PanelKind = "element" | "rules" | "parts" | "edits" | "trial" | "paving";

interface Props {
  skills: Skill[];
  variants: Variant[];
  active: number;
  comparing: boolean;
  panel: PanelKind | null;
  failed: number;
  toCheck: number;
  edits: number;
  garden: boolean;
  onActive: (i: number) => void;
  onCompare: () => void;
  onPanel: (panel: PanelKind) => void;
  onDownload: (kind: "dxf" | "pdf") => void;
  onPhoto: () => void;
}

export function DesignBar({ skills, variants, active, comparing, panel, failed, toCheck, edits, garden, onActive, onCompare, onPanel, onDownload, onPhoto }: Props) {
  const say = useSay();
  const [tone, state] = failed ? ["bad", say(`Naruszone: ${failed}`, `Broken: ${failed}`)] : toCheck ? ["warn", say(`Do sprawdzenia: ${toCheck}`, `To check: ${toCheck}`)] : ["ok", say("Reguły spełnione", "Rules met")];
  return (
    <div className="bar design-bar">
      <div className="seg" role="group" aria-label={say("Wariant", "Variant")}>
        {variants.map((v, i) => <button key={i} type="button" aria-pressed={i === active} onClick={() => onActive(i)}>{variantName(v.layout.name, skills)}</button>)}
      </div>
      {variants.length > 1 && <button type="button" aria-pressed={comparing} onClick={onCompare}>{say("Porównaj", "Compare")}</button>}
      <button type="button" className={`state ${tone} push`} aria-expanded={panel === "rules"} aria-live="polite" data-testid="rules-state" onClick={() => onPanel("rules")}>{state}</button>
      <button type="button" aria-expanded={panel === "parts"} onClick={() => onPanel("parts")}>{say("Elementy", "Elements")}</button>
      <button type="button" aria-expanded={panel === "edits"} onClick={() => onPanel("edits")}>{say("Zmiany", "Changes")}{edits > 0 && `: ${edits}`}</button>
      <Menu label={say("Więcej", "More")}>
        <button type="button" onClick={() => onDownload("dxf")}>{say("Pobierz DXF", "Download DXF")}</button>
        <button type="button" onClick={() => onDownload("pdf")}>{say("Pobierz PDF", "Download PDF")}</button>
        {garden && <button type="button" onClick={onPhoto}>{say("Pokaż jak na zdjęciu", "Show as a photo")}</button>}
      </Menu>
    </div>
  );
}
