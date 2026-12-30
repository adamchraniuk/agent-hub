import type { Both } from "language";
import { localeOf } from "language";
import { useLanguage, useSay } from "language/react";
import { type FormEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import type { Form, Light, Poisonous, Shaped } from "@/lib/garden/catalogue";
import { checkedLook, isColour, type Setting, SHAPES, type ShapeId } from "@/lib/garden/looks/settings";
import { draftOf, drawnFrom, FORMS, LIGHTS, MOISTURES, POISONOUS, problemsOf, REACTIONS, SOILS, type SpeciesDraft, tidied, usualSettings } from "@/lib/garden/speciesDraft";
import { named } from "@/lib/names";
import type { ManagedSpecies } from "@/lib/server/manageSpecies";
import type { Picture } from "@/lib/sources/pictures";
import { api, Refused } from "./api";
import { LookPicture, type Time, TimeOfLook } from "./LookPicture";
import type { LookStudio } from "./lookStudio";
import { photoSrc, usePictures } from "./PlantPicture";

export const FORM_NAMES: Record<Form, Both> = { tree: { pl: "Drzewo", en: "Tree" }, shrub: { pl: "Krzew", en: "Shrub" }, perennial: { pl: "Bylina", en: "Perennial" }, grass: { pl: "Trawa", en: "Grass" } };
const LIGHT_NAMES: Record<Light, Both> = { sun: { pl: "Słońce", en: "Sun" }, half: { pl: "Półcień", en: "Half shade" }, shade: { pl: "Cień", en: "Shade" } };
const SOIL_NAMES: Record<(typeof SOILS)[number], Both> = { sand: { pl: "Piasek", en: "Sand" }, loam: { pl: "Glina lekka", en: "Loam" }, clay: { pl: "Glina ciężka", en: "Clay" }, chalk: { pl: "Kreda", en: "Chalk" }, humus: { pl: "Próchnica", en: "Humus" } };
const REACTION_NAMES: Record<(typeof REACTIONS)[number], Both> = { acid: { pl: "Kwaśny", en: "Acid" }, neutral: { pl: "Obojętny", en: "Neutral" }, alkaline: { pl: "Zasadowy", en: "Alkaline" } };
const MOISTURE_NAMES: Record<(typeof MOISTURES)[number], Both> = { dry: { pl: "Sucho", en: "Dry" }, medium: { pl: "Średnio", en: "Medium" }, wet: { pl: "Mokro", en: "Wet" } };
const POISONOUS_NAMES: Record<Poisonous, Both> = { yes: { pl: "Tak", en: "Yes" }, no: { pl: "Nie", en: "No" }, disputed: { pl: "Źródła są sprzeczne", en: "Sources disagree" }, unknown: { pl: "Nie wiadomo", en: "Not known" } };

interface Props {
  /** Null for a new Species. */
  managed: ManagedSpecies | null;
  studio: LookStudio | null | false;
  time: Time;
  onTime: (t: Time) => void;
  changeOf: (m: ManagedSpecies) => string;
  onSaved: (m: ManagedSpecies) => void;
  onReload: () => Promise<ManagedSpecies[]>;
  onClose: () => void;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const safeLink = (address: string) => /^https:\/\//i.test(address);

export function SpeciesForm({ managed, studio, time, onTime, changeOf, onSaved, onReload, onClose }: Props) {
  const say = useSay();
  const language = useLanguage();
  const [saved, setSaved] = useState(managed);
  const [first, setFirst] = useState(() => draftOf(managed?.species ?? null));
  const [draft, setDraft] = useState(first);
  const [wordsText, setWordsText] = useState(() => first.words.map((all) => all.join(" ")).join("\n"));
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [turn, setTurn] = useState(0.4);
  const title = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLFormElement>(null);
  const dirty = !same(draft, first);
  const drawn = useMemo(() => drawnFrom(draft), [draft]);

  useEffect(() => title.current?.focus(), []);
  useEffect(() => { if (Object.keys(problems).length) box.current?.querySelector<HTMLElement>("[data-bad] :is(input, select, textarea, button)")?.focus(); }, [problems]);
  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);

  const change = (next: Partial<SpeciesDraft>) => { setDraft((d) => ({ ...d, ...next })); setNote(""); };
  const care = (next: Partial<SpeciesDraft["care"]>) => { setDraft((d) => ({ ...d, care: { ...d.care, ...next } })); setNote(""); };
  const show = (next: ManagedSpecies) => {
    const fresh = draftOf(next.species);
    setSaved(next);
    setFirst(fresh);
    setDraft(fresh);
    setWordsText(fresh.words.map((all) => all.join(" ")).join("\n"));
    setProblems({});
    setConflict(false);
  };
  const work = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    setNote("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      if (!(e instanceof Refused)) return;
      setProblems(e.fields);
      if (e.status === 412) setConflict(true);
    } finally {
      setBusy(false);
    }
  };
  const save = (version = saved?.version) => {
    const tidy = tidied(draft);
    const wrong = problemsOf(tidy);
    setProblems(wrong);
    if (Object.keys(wrong).length) { setNote(""); return setError(say("Popraw zaznaczone pola.", "Correct the marked fields.")); }
    void work(async () => {
      const next = saved ? await api.saveSpecies(saved.species.id, version!, tidy) : await api.addSpecies(tidy);
      show(next);
      onSaved(next);
      setNote(say("Zapisano.", "Saved."));
    });
  };
  const newest = async () => {
    const now = (await onReload()).find((m) => m.species.id === saved!.species.id);
    if (!now) throw new Error(say("Nie ma już tego gatunku.", "This species is gone."));
    return now;
  };
  const hide = () => void work(async () => {
    const next = await api.hideSpecies(saved!.species.id, saved!.version, !saved!.species.hidden);
    setSaved(next);
    onSaved(next);
    setNote(next.species.hidden ? say("Ukryto. Nikt go już nie wybierze, a stare ogrody nadal go pokazują.", "Hidden. Nobody can choose it any more, and old gardens still show it.") : say("Gatunek jest znów do wyboru.", "The species is offered again."));
  });
  const restore = () => {
    if (!confirm(say("Przywrócić ustawienia startowe? Zmiany administratorów w tym gatunku znikną.", "Restore the starter settings? The changes that admins made to this species will be lost."))) return;
    void work(async () => {
      const next = await api.restoreSpecies(saved!.species.id, saved!.version);
      show(next);
      onSaved(next);
      setNote(say("Przywrócono ustawienia startowe.", "The starter settings are restored."));
    });
  };
  const close = () => { if (!dirty || confirm(say("Odrzucić niezapisane zmiany?", "Discard the unsaved changes?"))) onClose(); };

  const text = (field: string, label: string, value: string, set: (v: string) => void, more: { lang?: string; long?: boolean; required?: boolean; hint?: string } = {}) => (
    <Field field={field} label={label} problems={problems} required={more.required} hint={more.hint}>{(props) => more.long ? <textarea {...props} rows={2} lang={more.lang} value={value} onChange={(e) => set(e.target.value)} /> : <input {...props} lang={more.lang} value={value} onChange={(e) => set(e.target.value)} />}</Field>
  );
  const number = (field: string, label: string, value: number | null, set: (v: number | null) => void, step: number, required = false) => (
    <Field field={field} label={label} problems={problems} required={required}>{(props) => <input {...props} type="number" step={step} value={value ?? ""} onChange={(e) => set(e.target.value === "" ? null : Number(e.target.value))} />}</Field>
  );
  const colour = (field: string, label: string, value: string, set: (v: string) => void, required = false) => (
    <Field field={field} label={label} problems={problems} required={required}>{(props) => <span className="colour"><input type="color" aria-label={say(`${label}, wybór`, `${label}, picker`)} value={isColour(value) ? value : "#808080"} onChange={(e) => set(e.target.value)} /><input {...props} placeholder="#6f9a50" value={value} onChange={(e) => set(e.target.value)} /></span>}</Field>
  );
  const marks = <T extends string>(field: string, label: string, all: readonly T[], names: Record<T, Both>, value: T[], set: (v: T[]) => void, required = false) => (
    <Group field={field} label={label} problems={problems} required={required}>{all.map((one) => <label key={one} className="mark"><input type="checkbox" checked={value.includes(one)} onChange={(e) => set(all.filter((x) => (x === one ? e.target.checked : value.includes(x))))} />{names[one][language]}</label>)}</Group>
  );
  const inBoth = (field: string, label: string, value: Both, set: (v: Both) => void, hint?: string) => (
    <Group field={field} label={label} problems={problems} hint={hint}>
      <label>{say("Po polsku", "In Polish")}<textarea lang="pl" rows={2} value={value.pl} onChange={(e) => set({ ...value, pl: e.target.value })} /></label>
      <label>{say("Po angielsku", "In English")}<textarea lang="en" rows={2} value={value.en} onChange={(e) => set({ ...value, en: e.target.value })} /></label>
    </Group>
  );
  const month = (label: string, value: number | null, set: (v: number | null) => void) => (
    <label>{label}<select value={value ?? ""} onChange={(e) => set(e.target.value ? Number(e.target.value) : null)}><option value="">–</option>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{new Date(Date.UTC(2026, i, 15)).toLocaleString(localeOf(language), { month: "long", timeZone: "UTC" })}</option>)}</select></label>
  );
  const poisonous = (label: string, value: Poisonous, set: (v: Poisonous) => void) => <label>{label}<select value={value} onChange={(e) => set(e.target.value as Poisonous)}>{POISONOUS.map((p) => <option key={p} value={p}>{POISONOUS_NAMES[p][language]}</option>)}</select></label>;
  const shape = draft.look && Object.hasOwn(SHAPES, draft.look.shape) ? (draft.look.shape as ShapeId) : null;
  const setting = (key: string, s: Setting) => {
    const value = draft.look!.settings[key] ?? s.usual;
    const set = (v: Shaped["settings"][string]) => change({ look: { shape: shape!, settings: { ...draft.look!.settings, [key]: v } } });
    const label = s.name[language];
    if (s.kind === "colour") return <div key={key}>{colour(`look.${key}`, label, String(value), set)}</div>;
    if (s.kind === "yes-no") return <label key={key} className="mark"><input type="checkbox" checked={Boolean(value)} onChange={(e) => set(e.target.checked)} />{label}</label>;
    if (s.kind === "choice") return <Field key={key} field={`look.${key}`} label={label} problems={problems}>{(props) => <select {...props} value={String(value)} onChange={(e) => set(e.target.value)}>{Object.entries(s.options).map(([id, name]) => <option key={id} value={id}>{name[language]}</option>)}</select>}</Field>;
    return (
      <Field key={key} field={`look.${key}`} label={label} problems={problems}>{(props) => (
        <span className="slider"><input type="range" aria-label={say(`${label}, suwak`, `${label}, slider`)} min={s.min} max={s.max} step={s.step} value={Number(value)} onChange={(e) => set(Number(e.target.value))} /><input {...props} type="number" min={s.min} max={s.max} step={s.step} value={Number(value)} onChange={(e) => set(Number(e.target.value))} /></span>
      )}</Field>
    );
  };
  const name = saved ? saved.species.name[language] : say("Nowy gatunek", "New species");

  return (
    <form ref={box} className="species-form" noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); save(); }} aria-label={name}>
      <header>
        <button type="button" onClick={close}>← {say("Wszystkie gatunki", "All species")}</button>
        <h2 ref={title} tabIndex={-1}>{name}{saved?.species.hidden && <> <span className="flag">{say("ukryty", "hidden")}</span></>}</h2>
        {saved && <p><small>{say("Ostatnia zmiana:", "Last change:")} {changeOf(saved)}</small></p>}
        <span className="species-actions">
          {saved && <button type="button" disabled={busy} onClick={hide}>{saved.species.hidden ? say("Pokaż znowu", "Offer again") : say("Ukryj", "Hide")}</button>}
          {saved?.starter && saved.changed && <button type="button" disabled={busy} onClick={restore}>{say("Przywróć startowe", "Restore starter settings")}</button>}
          <button type="submit" className="primary" disabled={busy || (saved !== null && !dirty)}>{busy ? say("Pracuję…", "Working…") : say("Zapisz", "Save")}</button>
        </span>
        {error && <div className="bad" role="alert">{error}{conflict && <> {say("Twoje zmiany są nadal w formularzu.", "Your changes are still in the form.")} <button type="button" disabled={busy} onClick={() => void work(async () => show(await newest()))}>{say("Wczytaj nowszą wersję", "Load the newer version")}</button> <button type="button" disabled={busy} onClick={() => void work(async () => { const now = await newest(); setSaved(now); setConflict(false); save(now.version); })}>{say("Zapisz moją zamiast niej", "Save mine in its place")}</button></>}</div>}
        <p className="good" role="status">{note}</p>
      </header>

      <div className="species-fields">
        <section>
          <h3>{say("Nazwy", "Names")}</h3>
          {text("name.pl", say("Nazwa polska", "Polish name"), draft.name.pl, (pl) => change({ name: { ...draft.name, pl } }), { lang: "pl", required: true })}
          {text("name.en", say("Nazwa angielska", "English name"), draft.name.en, (en) => change({ name: { ...draft.name, en } }), { lang: "en", required: true })}
          {text("latin", say("Nazwa łacińska", "Latin name"), draft.latin, (latin) => change({ latin }), { lang: "la", required: true })}
          <Field field="words" label={say("Początki słów, po których poznaje się nazwę", "Beginnings of words that a name is known by")} problems={problems} hint={say("Każdy wiersz to jeden sposób, np. „hortensj bukietow”. Puste: z nazw powyżej.", "Each line is one way, e.g. “panicle hydrangea”. Empty: from the names above.")}>{(props) => <textarea {...props} rows={3} value={wordsText} onChange={(e) => { setWordsText(e.target.value); change({ words: e.target.value.split("\n").map((l) => l.toLowerCase().split(/\s+/).filter(Boolean)).filter((all) => all.length) }); }} />}</Field>
        </section>
        <section>
          <h3>{say("Roślina", "Plant")}</h3>
          <Field field="form" label={say("Rodzaj", "Kind")} problems={problems} required>{(props) => <select {...props} value={draft.form ?? ""} onChange={(e) => change({ form: (e.target.value || null) as Form | null })}><option value="">–</option>{FORMS.map((f) => <option key={f} value={f}>{FORM_NAMES[f][language]}</option>)}</select>}</Field>
          {number("spread", say("Szerokość dorosłej (m)", "Grown width (m)"), draft.spread, (spread) => change({ spread }), 0.05, true)}
          {number("height", say("Wysokość dorosłej (m)", "Grown height (m)"), draft.height, (height) => change({ height }), 0.05, true)}
          {marks("light", say("Stanowisko", "Light"), LIGHTS, LIGHT_NAMES, draft.light, (light) => change({ light }), true)}
          <label className="mark"><input type="checkbox" checked={draft.evergreen} onChange={(e) => change({ evergreen: e.target.checked })} />{say("Zimozielona", "Evergreen")}</label>
          <p><small>{say("Nowy rozmiar dotyczy roślin posadzonych od teraz. Już posadzone zachowują swój.", "A new size counts for plants planted from now on. Those already planted keep theirs.")}</small></p>
        </section>
        <section>
          <h3>{say("Kwitnienie i kolory", "Flowering and colours")}</h3>
          <Group field="bloom" label={say("Kwitnienie", "Flowering")} problems={problems}>
            {month(say("Od", "From"), draft.bloom.from, (from) => change({ bloom: { ...draft.bloom, from } }))}
            {month(say("Do", "To"), draft.bloom.to, (to) => change({ bloom: { ...draft.bloom, to } }))}
            {colour("bloom.colour", say("Kolor kwiatów", "Colour of the flowers"), draft.bloom.colour, (c) => change({ bloom: { ...draft.bloom, colour: c } }))}
          </Group>
          {colour("leaf", say("Kolor liści", "Colour of the leaves"), draft.leaf, (leaf) => change({ leaf }), true)}
          {colour("autumn", say("Kolor jesienią (puste: bez zmiany)", "Autumn colour (empty: no change)"), draft.autumn, (autumn) => change({ autumn }))}
        </section>
        <section>
          <h3>{say("Wygląd w 3D", "Look in 3D")}</h3>
          <Field field="look" label={say("Kształt", "Shape")} problems={problems} required>{(props) => <select {...props} value={shape ?? ""} onChange={(e) => change({ look: e.target.value ? { shape: e.target.value, settings: usualSettings(e.target.value as ShapeId) } : null })}><option value="">–</option>{(Object.keys(SHAPES) as ShapeId[]).map((id) => <option key={id} value={id}>{SHAPES[id].name[language]}</option>)}</select>}</Field>
          {shape && Object.entries<Setting>(SHAPES[shape].settings).map(([key, s]) => setting(key, s))}
        </section>
        <section>
          <h3>{say("Pielęgnacja", "Care")}</h3>
          <p><small>{say("Zostaw puste to, czego źródła nie mówią.", "Leave empty what the sources do not say.")}</small></p>
          {marks("care.soil", say("Gleba", "Soil"), SOILS, SOIL_NAMES, draft.care.soil, (soil) => care({ soil }))}
          {marks("care.ph", say("Odczyn", "Reaction"), REACTIONS, REACTION_NAMES, draft.care.ph, (ph) => care({ ph }))}
          {marks("care.moisture", say("Wilgotność", "Moisture"), MOISTURES, MOISTURE_NAMES, draft.care.moisture, (moisture) => care({ moisture }))}
          {number("care.hardiness", say("Najniższa temperatura (°C)", "Lowest temperature (°C)"), draft.care.hardiness, (hardiness) => care({ hardiness }), 1)}
          {inBoth("care.feeding", say("Nawożenie", "Feeding"), draft.care.feeding, (feeding) => care({ feeding }), say("Ogólnie, bez dawek.", "In general words, without doses."))}
          {inBoth("care.pruning", say("Cięcie", "Pruning"), draft.care.pruning, (pruning) => care({ pruning }))}
          <Group field="care.poisonous" label={say("Trująca", "Poisonous")} problems={problems} hint={say("Tylko „Nie” znaczy, że roślina jest bezpieczna.", "Only “No” means that the plant is safe.")}>
            {poisonous(say("Dla ludzi", "For people"), draft.care.people, (people) => care({ people }))}
            {poisonous(say("Dla zwierząt", "For animals"), draft.care.pets, (pets) => care({ pets }))}
          </Group>
          {inBoth("care.note", say("Uwaga o truciznach", "Note on poison"), draft.care.note, (n) => care({ note: n }))}
          <Group field="care.sources" label={say("Źródła", "Sources")} problems={problems}>
            {draft.care.sources.map((s, i) => {
              const set = (next: Partial<typeof s>) => care({ sources: draft.care.sources.map((x, k) => (k === i ? { ...x, ...next } : x)) });
              return (
                <div key={i} className="source">
                  <input aria-label={say(`Tytuł źródła ${i + 1}`, `Title of source ${i + 1}`)} value={s.title} onChange={(e) => set({ title: e.target.value })} />
                  <input aria-label={say(`Adres źródła ${i + 1}`, `Address of source ${i + 1}`)} type="url" placeholder="https://" value={s.url} onChange={(e) => set({ url: e.target.value })} />
                  {safeLink(s.url) && <a href={s.url} target="_blank" rel="noreferrer">{say("Otwórz", "Open")}</a>}
                  <button type="button" aria-label={say(`Usuń źródło ${i + 1}`, `Remove source ${i + 1}`)} onClick={() => care({ sources: draft.care.sources.filter((_, k) => k !== i) })}>×</button>
                </div>
              );
            })}
            <button type="button" onClick={() => care({ sources: [...draft.care.sources, { title: "", url: "" }] })}>{say("Dodaj źródło", "Add a source")}</button>
          </Group>
        </section>
        <section>
          <h3>{say("Opis i zdjęcie", "Description and photo")}</h3>
          {text("description", say("Opis dla modelu obrazów (po angielsku)", "Description for an image model (in English)"), draft.description, (description) => change({ description }), { lang: "en", long: true })}
          <PhotoField key={saved?.version} saved={saved} page={draft.photo} latin={draft.latin} problems={problems} onChoose={(photo) => change({ photo })} />
        </section>
      </div>

      <aside className="species-preview" aria-label={say("Podgląd 3D", "3D preview")}>
        {drawn ? <LookPicture studio={studio} species={drawn} time={time} turn={turn} onTurn={(by) => setTurn((t) => t + by)} /> : <p className="warn">{say("Podgląd pojawi się po wybraniu rodzaju i podaniu rozmiaru.", "The preview appears when the kind and the size are given.")}</p>}
        <TimeOfLook time={time} onChange={onTime} />
        <label className="turn-look">{say("Obrót", "Turn")}<input type="range" min={0} max={360} step={5} value={Math.round((((turn * 180) / Math.PI) % 360 + 360) % 360)} onChange={(e) => setTurn((Number(e.target.value) * Math.PI) / 180)} /></label>
        {drawn && !checkedLook(draft.look) && <p className="warn">{say("Bez kształtu widać tylko przybliżony wygląd.", "Without a Shape only an approximate look is shown.")}</p>}
        <p><small>{say("Kadr mieści dorosłą roślinę, więc młoda wygląda na małą. Podgląd pokazuje zmiany przed zapisem.", "The frame fits the grown plant, so a young one looks small. The preview shows changes before you save.")}</small></p>
      </aside>
    </form>
  );
}

interface Framed { field: string; label: string; problems: Record<string, string>; required?: boolean; hint?: string }

function Field({ field, label, problems, required, hint, children }: Framed & { children: (props: { id: string; "aria-invalid": boolean; "aria-describedby"?: string; "aria-required"?: boolean }) => ReactNode }) {
  const id = useId();
  const problem = problems[field];
  return (
    <div className="species-field" data-field={field} data-bad={problem ? "" : undefined}>
      <label htmlFor={id}>{label}{required && <span aria-hidden="true"> *</span>}</label>
      {children({ id, "aria-invalid": Boolean(problem), "aria-describedby": problem || hint ? `${id}-about` : undefined, "aria-required": required || undefined })}
      {(problem || hint) && <small id={`${id}-about`} className={problem ? "bad" : undefined}>{problem || hint}</small>}
    </div>
  );
}

function Group({ field, label, problems, required, hint, children }: Framed & { children: ReactNode }) {
  const id = useId();
  const problem = problems[field];
  return (
    <fieldset className="species-group" data-field={field} data-bad={problem ? "" : undefined} aria-describedby={problem || hint ? id : undefined}>
      <legend>{label}{required && <span aria-hidden="true"> *</span>}</legend>
      {children}
      {(problem || hint) && <small id={id} className={problem ? "bad" : undefined}>{problem || hint}</small>}
    </fieldset>
  );
}

function PhotoField({ saved, page, latin, problems, onChoose }: { saved: ManagedSpecies | null; page: string | null; latin: string; problems: Record<string, string>; onChoose: (page: string | null) => void }) {
  const say = useSay();
  const language = useLanguage();
  const [offered, setOffered] = useState<Picture[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const own = saved?.species.photo ?? null;
  const name = saved?.species.name.pl ?? "";
  const { found, pending } = usePictures(name ? [name] : []);
  const kept = page === (own?.page ?? null) && found[name]?.version === own?.path ? found[name] : undefined;
  const picked = offered?.find((p) => p.page === page);
  const now = picked ? { src: picked.url, ...picked } : kept ? { src: photoSrc(name, kept), ...kept } : null;
  const search = async () => {
    setBusy(true);
    setError("");
    try {
      setOffered((await api.speciesPhotos(latin)).photos);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Group field="photo" label={say("Zdjęcie", "Photo")} problems={problems}>
      {now ? <figure className="species-photo"><img src={now.src} alt={saved?.species.name[language] ?? ""} referrerPolicy="no-referrer" /><figcaption><small>{say("Fot.", "Photo:")} {named(now.author)}, {now.license}{safeLink(now.page) && <>, <a href={now.page} target="_blank" rel="noreferrer">Wikimedia Commons</a></>}</small></figcaption></figure>
        : <p><small>{pending.length ? say("Szukam zdjęcia…", "Looking for a picture…") : page ? say("Tego zdjęcia nie ma teraz na dysku. Aplikacja pobierze je ponownie.", "This photo is not on the disk now. The app will fetch it again.") : say("Aplikacja sama poszuka wolnego zdjęcia.", "The app looks for a free photo by itself.")}</small></p>}
      <p><small>{page ? say("Wybrane ręcznie.", "Chosen by hand.") : say("Dobierane automatycznie.", "Found automatically.")}</small></p>
      <span className="species-actions">
        <button type="button" disabled={busy || !latin.trim()} onClick={() => void search()}>{busy ? say("Szukam w Wikimedia…", "Searching Wikimedia…") : say("Wybierz inne zdjęcie", "Choose another photo")}</button>
        {page && <button type="button" onClick={() => onChoose(null)}>{say("Wróć do automatycznego", "Back to the automatic one")}</button>}
      </span>
      {error && <p className="bad" role="alert">{error}</p>}
      {offered && !offered.length && <p role="status">{say("Wikimedia nie ma wolnych zdjęć tej nazwy.", "Wikimedia has no free photos under this name.")}</p>}
      {offered && offered.length > 0 && (
        <ul className="photo-choice" aria-label={say("Wolne zdjęcia z Wikimedia", "Free photos from Wikimedia")}>
          {offered.map((p, i) => <li key={p.page}><button type="button" aria-pressed={p.page === page} aria-label={say(`Zdjęcie ${i + 1}, autor: ${named(p.author)}, ${p.license}`, `Photo ${i + 1}, author: ${named(p.author)}, ${p.license}`)} onClick={() => onChoose(p.page)}><img src={p.url} alt="" loading="lazy" referrerPolicy="no-referrer" /><small>{named(p.author)}, {p.license}</small></button></li>)}
        </ul>
      )}
    </Group>
  );
}
