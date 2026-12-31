import { useSay } from "language/react";
import { skillDescription, skillTitle } from "@/lib/names";
import type { Project, ProjectPatch } from "@/lib/project";
import { zoneAllows } from "@/lib/rules/check";
import type { Skill } from "@/lib/skills";
import type { ParcelCard } from "@/lib/types";
import type { AppState } from "./api";
import { StepView } from "./StepView";
import type { Work } from "./useProject";

interface Props {
  app: AppState;
  card: ParcelCard;
  project: Project;
  skill: Skill | null;
  busy: Work | null;
  picking: boolean;
  onSave: (patch: ProjectPatch) => void;
  onSkill: (skill: Skill) => void;
  onSuggest: () => void;
  onPicking: (on: boolean, byKey: boolean) => void;
  onTask: (title: string, about: string) => void;
  onDesign: () => void;
  /** Absent where the zone allows no garden. */
  onByHand?: () => void;
}

export function BriefTab({ app, card, project, skill, busy, picking, onSave, onSkill, onSuggest, onPicking, onTask, onDesign, onByHand }: Props) {
  const say = useSay();
  const { brief, assumptions } = project;
  const garden = skill?.rules.use === "garden";
  const allowed = app.skills.filter((s) => zoneAllows(card, s.rules.zones));
  const confirmed = Boolean(project.zoning?.confirmed);
  const change = (next: Partial<Project["brief"]>) => onSave({ brief: { ...brief, ...next } });
  return (
    <StepView next={(
      <>
        <button type="button" className="main" disabled={busy !== null || (!confirmed && !garden) || !skill || !allowed.includes(skill) || !app.model.ready} onClick={onDesign}>{garden ? (busy === "layouts" ? say("Projektuję dwa ogrody…", "Designing two gardens…") : say("Zaprojektuj dwa warianty ogrodu", "Design two garden variants")) : busy === "layouts" ? say("Układam dwa warianty…", "Laying out two variants…") : say("Ułóż dwa warianty", "Lay out two variants")}</button>
        {garden && onByHand && <button type="button" disabled={busy !== null} onClick={onByHand}>{say("Ułóż ręcznie", "Lay out by hand")}</button>}
        {!confirmed && !garden && <small>{say("Najpierw zatwierdź parametry w zakładce „Plan”.", "First confirm the parameters in the “Plan” tab.")}</small>}
        {!app.model.ready && <small>{app.model.message}</small>}
        {garden && <small>{say("Zajmuje zwykle 2–4 minuty. Zdjęcie działki trafia do modelu.", "Usually takes 2–4 minutes. The photo of the plot goes to the model.")}</small>}
      </>
    )}>
      <section>
        <h2>{say("Co ma powstać", "What to build")}</h2>
        {allowed.length ? (
          <>
            <fieldset className="kinds"><legend className="vh">Skill</legend>
              {app.skills.map((s) => {
                const fits = allowed.includes(s);
                return <label key={s.id} className={fits ? undefined : "off"}><input type="radio" name="skill" checked={project.skillId === s.id} disabled={!fits || busy !== null} onChange={() => onSkill(s)} /><span><strong>{skillTitle(s)}</strong><small>{fits ? skillDescription(s) : say("Strefa nie dopuszcza tej zabudowy.", "The zone does not allow this building.")}</small></span></label>;
              })}
            </fieldset>
            {project.skillReason && <p><small>{project.skillReason}</small></p>}
            {skill && <details className="more"><summary>{say("Treść skilla:", "Text of the skill (in Polish):")} {skillTitle(skill)}</summary><pre lang="pl">{skill.guidance}</pre><pre>{JSON.stringify(skill.rules.rules, null, 1)}</pre></details>}
          </>
        ) : <p className="note">{say("Żaden skill nie pasuje do strefy", "No skill fits zone")} {card.localPlan?.zone || card.generalPlan?.zone}.</p>}
      </section>
      <section>
        <label className="f">{say("Typ zabudowy", "Type of building")}
          <input maxLength={200} value={brief.buildingType} placeholder={say("np. dom jednorodzinny, sklep, ogród", "e.g. a detached house, a shop, a garden")} onChange={(e) => change({ buildingType: e.target.value })} /></label>
        <label className="f">{say("Wymagania własnymi słowami", "Requirements in your own words")}
          <textarea rows={4} maxLength={1500} value={brief.wishes} onChange={(e) => change({ wishes: e.target.value })} /></label>
        {allowed.length > 0 && <button type="button" className="s" disabled={busy !== null} onClick={onSuggest}>{busy === "suggest" ? say("Wybieram…", "Choosing…") : say("Zaproponuj na podstawie opisu", "Suggest from the description")}</button>}
        {(!garden || brief.minArea !== null) && <label className="f">{say("Minimalna powierzchnia kondygnacji (m²)", "Minimum floor area (m²)")}
          <input type="number" min={1} value={brief.minArea ?? ""} placeholder={say("bez minimum", "no minimum")} onChange={(e) => change({ minArea: Number(e.target.value) > 0 ? Number(e.target.value) : null })} /></label>}
      </section>
      <section>
        <h3>{garden ? say("Wjazd dla auta", "Entrance for a car") : say("Zjazd z drogi", "Access from the road")}</h3>
        <p><small>{assumptions.access ? say("Miejsce zjazdu to Twoje założenie. Na rysunku oznacza je czerwony punkt.", "The access point is your assumption. A red dot marks it on the drawing.") : garden ? say("Nie wskazano. Agent odczyta wjazd ze zdjęcia.", "Not marked. The agent will read the entrance from the photo.") : say("Nie wskazano. Agent wybierze miejsce przy granicy z drogą.", "Not marked. The agent will choose a place on the boundary with the road.")}</small></p>
        <div className="row">
          <button type="button" className="s" aria-pressed={picking} onClick={(e) => onPicking(!picking, e.detail === 0)}>{picking ? say("Kliknij granicę na rysunku…", "Click the boundary on the drawing…") : say("Wskaż na rysunku", "Point on the drawing")}</button>
          {assumptions.access && <><button type="button" className="s" onClick={() => onSave({ assumptions: { access: null } })}>{say("Usuń", "Remove")}</button><button type="button" className="s" onClick={() => onTask("Sprawdź: zjazd w założonym miejscu", "Zjazd na działkę")}>{say("Dodaj zadanie", "Add a task")}</button></>}
        </div>
      </section>
    </StepView>
  );
}
