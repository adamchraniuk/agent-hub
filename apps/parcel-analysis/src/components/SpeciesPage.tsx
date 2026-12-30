"use client";

import { type Both, localeOf } from "language";
import { LanguageSwitch, useLanguage, useSay } from "language/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ModeSwitch } from "ui/react";
import type { Form, Species } from "@/lib/garden/catalogue";
import { checkedLook, SHAPES } from "@/lib/garden/looks/settings";
import { FORMS } from "@/lib/garden/speciesDraft";
import type { ManagedSpecies } from "@/lib/server/manageSpecies";
import { api, num } from "./api";
import { LookPicture, type Time, TimeOfLook, useStudio } from "./LookPicture";
import { FORM_NAMES, SpeciesForm } from "./SpeciesForm";

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/ł/gi, "l").toLowerCase();
const matches = ({ name, latin }: Species, asked: string) => plain(asked).split(/\s+/).every((w) => plain(`${name.pl} ${name.en} ${latin}`).includes(w));

type Shown = "all" | "offered" | "hidden" | "changed" | "approximate";
const SHOWN: Record<Shown, Both> = { all: { pl: "Wszystkie", en: "All" }, offered: { pl: "Do wyboru", en: "Offered" }, hidden: { pl: "Ukryte", en: "Hidden" }, changed: { pl: "Zmienione", en: "Changed" }, approximate: { pl: "Bez własnego wyglądu", en: "Without a look of their own" } };
const fits: Record<Shown, (m: ManagedSpecies) => boolean> = { all: () => true, offered: (m) => !m.species.hidden, hidden: (m) => Boolean(m.species.hidden), changed: (m) => m.changed !== null, approximate: (m) => !checkedLook(m.species.look) };

export function SpeciesPage({ hub }: { hub: string }) {
  const say = useSay();
  const language = useLanguage();
  const studio = useStudio();
  const [all, setAll] = useState<ManagedSpecies[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [gallery, setGallery] = useState(false);
  const [asked, setAsked] = useState("");
  const [form, setForm] = useState<Form | "all">("all");
  const [shown, setShown] = useState<Shown>("all");
  const [time, setTime] = useState<Time>({ state: "bloom", years: 20 });
  const [note, setNote] = useState("");
  /** Another number is another visit to the form. A new Species that was just saved stays in the same one. */
  const [visit, setVisit] = useState(0);
  const back = useRef<string | null>(null);

  const load = useCallback(async () => {
    const { species } = await api.managedSpecies();
    setAll(species);
    return species;
  }, []);
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    setGallery(query.get("view") === "gallery");
    load().then((species) => { const id = query.get("species"); if (id === "new" || species.some((m) => m.species.id === id)) setOpen(id); }).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [load]);

  /** The address keeps the place, because a change of the language loads the page again. */
  const remember = (id: string | null, view = gallery) => {
    const query = new URLSearchParams({ ...(view && { view: "gallery" }), ...(id && { species: id }) });
    history.replaceState(null, "", query.size ? `?${query}` : location.pathname);
  };
  const go = (id: string | null, view = gallery) => {
    remember(id, view);
    setVisit((v) => v + 1);
    back.current = id ? null : open;
    setOpen(id);
    setGallery(view);
    setNote("");
  };
  useEffect(() => {
    if (open) window.scrollTo(0, 0);
    else if (back.current) document.getElementById(`open-${back.current}`)?.focus();
    back.current = null;
  }, [open]);

  const put = (next: ManagedSpecies) => setAll((now) => now && (now.some((m) => m.species.id === next.species.id) ? now.map((m) => (m.species.id === next.species.id ? next : m)) : [...now, next]));
  const hide = async ({ species, version }: ManagedSpecies) => {
    setError("");
    try {
      const next = await api.hideSpecies(species.id, version, !species.hidden);
      put(next);
      setNote(next.species.hidden ? say(`Ukryto: ${species.name.pl}. Stare ogrody nadal go pokazują.`, `Hidden: ${species.name.en}. Old gardens still show it.`) : say(`Znów do wyboru: ${species.name.pl}.`, `Offered again: ${species.name.en}.`));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      await load().catch(() => {});
    }
  };
  const list = useMemo(() => (all ?? []).filter((m) => (form === "all" || m.species.form === form) && fits[shown](m) && matches(m.species, asked.trim())), [all, form, shown, asked]);
  const when = (at: string) => new Date(at).toLocaleString(localeOf(language), { dateStyle: "medium", timeStyle: "short" });
  const changeOf = ({ changed, starter }: ManagedSpecies) => (changed ? `${changed.by}, ${when(changed.at)}` : starter ? say("ustawienia startowe", "starter settings") : "");
  const edited = open === "new" ? null : all?.find((m) => m.species.id === open);

  return (
    <main className="species">
      <header className="top">
        <div><h1>{say("Gatunki roślin", "Plant species")}</h1><p><a href="/">{say("Działki", "Plots")}</a> · <a href={`${hub}/agents`}>Agent Hub</a></p></div>
        <ModeSwitch className="seg" />
        <LanguageSwitch className="seg" />
      </header>
      {error && <p className="error" role="alert">{error} <button type="button" onClick={() => setError("")}>{say("Ukryj komunikat", "Dismiss")}</button></p>}
      {!all && !error && <p className="loading">{say("Wczytuję gatunki…", "Loading the species…")}</p>}
      {all && open && edited !== undefined && <SpeciesForm key={visit} managed={edited} studio={studio} time={time} onTime={setTime} changeOf={changeOf} onSaved={(next) => { put(next); if (open === "new") { remember(next.species.id); setOpen(next.species.id); } }} onReload={load} onClose={() => go(null)} />}
      {all && !open && (
        <>
          <div className="species-tools">
            <input type="search" aria-label={say("Szukaj gatunku", "Search the species")} placeholder={say("Szukaj po nazwie polskiej, angielskiej lub łacińskiej", "Search by Polish, English or Latin name")} value={asked} onChange={(e) => setAsked(e.target.value)} />
            <select aria-label={say("Rodzaj", "Kind")} value={form} onChange={(e) => setForm(e.target.value as Form | "all")}><option value="all">{say("Każdy rodzaj", "Every kind")}</option>{FORMS.map((f) => <option key={f} value={f}>{FORM_NAMES[f][language]}</option>)}</select>
            <select aria-label={say("Które", "Which")} value={shown} onChange={(e) => setShown(e.target.value as Shown)}>{(Object.keys(SHOWN) as Shown[]).map((k) => <option key={k} value={k}>{SHOWN[k][language]}</option>)}</select>
            <span className="states" role="group" aria-label={say("Widok", "View")}><button type="button" aria-pressed={!gallery} onClick={() => go(null, false)}>{say("Lista", "List")}</button><button type="button" aria-pressed={gallery} onClick={() => go(null, true)}>{say("Galeria 3D", "3D gallery")}</button></span>
            <button type="button" id="open-new" className="main" onClick={() => go("new")}>{say("Dodaj gatunek", "Add a species")}</button>
            {gallery && <TimeOfLook time={time} onChange={setTime} />}
          </div>
          <p className="species-count" role="status">{note || say(`Gatunki: ${list.length} z ${all.length}`, `Species: ${list.length} of ${all.length}`)}</p>
          {!list.length && <p className="species-count">{say("Żaden gatunek nie pasuje.", "No species fits.")}</p>}
          {gallery ? (
            <ul className="gallery" data-testid="gallery">
              {list.map(({ species: s }) => (
                <li key={s.id}>
                  <button type="button" id={`open-${s.id}`} onClick={() => go(s.id)}>
                    <LookPicture studio={studio} species={s} time={time} />
                    <strong>{s.name[language]}</strong><em lang="la">{s.latin}</em>
                    <small>{num(s.spread, 1)} × {num(s.height, 1)} m{!checkedLook(s.look) && <> · <span className="flag">{say("wygląd przybliżony", "approximate look")}</span></>}{s.hidden && <> · <span className="flag">{say("ukryty", "hidden")}</span></>}</small>
                  </button>
                </li>
              ))}
            </ul>
          ) : list.length > 0 && (
            <div className="species-list">
              <table>
                <thead><tr><th>{say("Gatunek", "Species")}</th><th>{say("Nazwa łacińska", "Latin name")}</th><th>{say("Rodzaj", "Kind")}</th><th>{say("Szer. × wys.", "Width × height")}</th><th>{say("Kształt", "Shape")}</th><th>{say("Ostatnia zmiana", "Last change")}</th><th><span className="vh">{say("Działania", "Actions")}</span></th></tr></thead>
                <tbody>
                  {list.map((m) => {
                    const { species: s } = m;
                    const look = checkedLook(s.look);
                    return (
                      <tr key={s.id} className={s.hidden ? "off" : undefined}>
                        <th scope="row"><button type="button" id={`open-${s.id}`} className="link" onClick={() => go(s.id)}>{s.name[language]}</button>{s.hidden && <> <span className="flag">{say("ukryty", "hidden")}</span></>}</th>
                        <td lang="la">{s.latin}</td><td>{FORM_NAMES[s.form][language]}</td><td>{num(s.spread, 2)} × {num(s.height, 2)} m</td><td>{look ? SHAPES[look.shape].name[language] : say("przybliżony", "approximate")}</td><td>{changeOf(m)}</td>
                        <td><button type="button" aria-label={s.hidden ? say(`Pokaż znowu: ${s.name.pl}`, `Offer again: ${s.name.en}`) : say(`Ukryj: ${s.name.pl}`, `Hide: ${s.name.en}`)} onClick={() => void hide(m)}>{s.hidden ? say("Pokaż znowu", "Offer again") : say("Ukryj", "Hide")}</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </main>
  );
}
