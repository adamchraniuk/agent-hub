import { useSay } from "language/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { withUser } from "@/lib/card";
import { showSpecies } from "@/lib/garden/catalogue";
import type { Project, ProjectPatch } from "@/lib/project";
import type { SiteChange } from "@/lib/server/service";
import type { ParcelCard } from "@/lib/types";
import { showPieces } from "@/lib/garden/pieces/known";
import { api, type AppState, Refused } from "./api";
import type { MapStart } from "./MapPicker";
import { saveQueue } from "./saveQueue";

/** What a change of the site would do, or the plot without which it cannot be made. */
export type SiteAnswer = SiteChange | { between: string; message: string };
export type Work = "parcel" | "site" | "zoning" | "suggest" | "layouts" | "revise";

interface Events {
  /** Another plot is being opened, so what was chosen on the last one ends. */
  onLeave: () => void;
  /** The project came from the server, and changes made before it cannot be taken back. `kept`: the plot was open before, or the hub shows it. `before`: what was shown of the same plot. */
  onLoaded: (project: Project, kept: boolean, before: Project | null) => void;
  /** The server has stored a change of a project, which need not be the open one. */
  onSaved: () => void;
}

/** The open plot and its project: loading, autosave, and what happens when another window saved it first. `search` is used in place of the address of the page. */
export function useProject(events: Events, search?: string) {
  const say = useSay();
  const words = useRef(say);
  words.current = say;
  const told = useRef(events);
  told.current = events;
  const [app, setApp] = useState<AppState | null>(null);
  const [plain, setCard] = useState<ParcelCard | null>(null);
  const [within, setWithin] = useState<string[][]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [busy, setBusy] = useState<Work | null>(null);
  const [error, setError] = useState("");
  /** Why the last changes are not saved yet. They wait, and are sent again. */
  const [unsaved, setUnsaved] = useState("");
  const shown = useRef(project);
  shown.current = project;
  const [start, setStart] = useState<MapStart | null>(null);
  /** The card as it will be with these symbols. */
  const withPatch = (patch: Partial<Pick<ProjectPatch, "zoneSymbol" | "zoneSymbols">>) => plain && project && withUser(plain, { ...project, ...patch } as Project);
  const card = useMemo(() => plain && (project ? withUser(plain, project) : plain), [plain, project?.zoneSymbol, project?.zoneSymbols, project?.withoutReadLines, project?.assumptions]);
  const current = useRef("");
  const wanted = useRef("");
  const framed = useRef(false);
  const fail = useCallback((e: unknown) => setError(e instanceof Error ? e.message : String(e)), []);

  /** The plot whose newer state is being loaded. What is changed until then would write over it. */
  const outdated = useRef("");
  const reload = useRef<(id: string) => Promise<void>>(async () => {});
  const [saves] = useState(() => saveQueue({
    send: api.save,
    onUnsaved: setUnsaved,
    onSaved: () => told.current.onSaved(),
    offline: () => words.current("Brak połączenia z serwerem.", "There is no connection to the server."),
    onOutdated: (id, e) => {
      if (current.current !== id) return fail(e);
      if (outdated.current === id) return;
      if (wanted.current !== id) return fail(e);
      outdated.current = id;
      void reload.current(id).then(() => { outdated.current = ""; fail(e); });
    },
  }));
  const flush = saves.flush;
  /** For work on the server, which must not start from a state without the last changes. */
  const saved = useCallback(async () => {
    await flush();
    if (saves.failed()) throw new Error(words.current("Najpierw muszą się zapisać ostatnie zmiany.", "The last changes must be saved first."));
  }, [flush, saves]);

  /** Shows a change at once and stores it shortly after, so that dragging does not send a request per pixel. */
  const save = useCallback((patch: ProjectPatch) => {
    const id = current.current;
    if (outdated.current === id) return;
    setProject((p) => (p && p.parcelId === id ? ({ ...p, ...patch } as Project) : p));
    saves.add(id, patch);
  }, [saves]);
  /** What the server answered, with the changes made here that it did not have yet. */
  const withUnsent = useCallback((next: Project): Project => ({ ...next, ...saves.unsent(next.parcelId) }) as Project, [saves]);

  const open = useCallback(async (id: string, refresh = false, stay = false) => {
    wanted.current = id;
    setBusy("parcel");
    setError("");
    if (!refresh && !stay) told.current.onLeave();
    try {
      await flush();
      let count = saves.count(id);
      let data = await api.parcel(id, refresh);
      // A change saved meanwhile may be missing in this answer.
      for (let i = 0; i < 3; i++) {
        await flush();
        if (saves.count(id) === count || saves.version(id) === data.project.version) break;
        count = saves.count(id);
        data = await api.parcel(id);
      }
      if (wanted.current !== id) return;
      const before = current.current === id ? shown.current : null;
      current.current = id;
      setCard(data.card);
      setWithin(data.within);
      if (!framed.current) history.replaceState(null, "", `?parcel=${encodeURIComponent(id)}`);
      const seen = saves.version(id);
      const lost = seen !== undefined && seen !== (data.project.version ?? "") && saves.drop(id);
      saves.accepted(id, data.project.version);
      const next = withUnsent(data.project);
      setProject(next);
      told.current.onLoaded(next, stay || framed.current, before);
      if (data.stale) setError(data.stale);
      if (lost) setError(words.current("Projekt zmienił się w międzyczasie. Pokazuję aktualny, a ostatnia zmiana stąd nie została zapisana.", "The project was changed meanwhile. This is the present one, and the last change from here was not saved."));
    } catch (e) {
      if (wanted.current === id) fail(e);
    } finally {
      if (wanted.current === id) setBusy(null);
    }
  }, [flush, fail, saves, withUnsent]);
  reload.current = (id) => open(id, false, true);

  useEffect(() => {
    api.state().then((s) => {
      showSpecies(s.species);
      showPieces(s.pieces);
      setApp(s);
      const query = new URLSearchParams(search ?? location.search);
      framed.current = query.has("embed");
      const first = query.get("parcel");
      if (first) return void open(first);
      const at = query.get("at")?.split(",").map(Number);
      setStart(at?.length === 3 && at.every(Number.isFinite) ? { at: [at[0]!, at[1]!], zoom: at[2]! } : { at: null, zoom: 6 });
    }).catch(fail);
  }, [open, fail]);

  const work = async (name: Work, action: (id: string) => Promise<Project & { notice?: string }>): Promise<boolean> => {
    const id = current.current;
    setBusy(name);
    setError("");
    try {
      await saved();
      const { notice, ...next } = await action(id);
      saves.accepted(id, next.version);
      told.current.onSaved();
      if (current.current === id) {
        setProject(withUnsent(next));
        if (notice) setError(notice);
      }
      return true;
    } catch (e) {
      if (current.current === id) fail(e);
      return false;
    } finally {
      if (current.current === id) setBusy(null);
    }
  };

  /** Work on a site whose main plot need not be the open one. */
  const onSite = async <T,>(action: () => Promise<T>): Promise<T | null> => {
    const id = current.current;
    setBusy("site");
    setError("");
    try {
      return await action();
    } catch (e) {
      if (current.current === id) fail(e);
      return null;
    } finally {
      if (current.current === id) setBusy(null);
    }
  };
  /** Says what would change when the main plot, the first one, had this site. A plot that was never opened is fetched for it, which takes a while. */
  const checkSite = (plots: string[]) => onSite<SiteAnswer>(async () => {
    const id = plots[0]!;
    if (id === current.current) await saved();
    else saves.accepted(id, (await api.parcel(id)).project.version);
    return api.site(id, plots, saves.version(id) ?? "", true).catch((e: unknown) => {
      if (e instanceof Refused && e.between) return { between: e.between, message: e.message };
      throw e;
    });
  });
  const changeSite = async (plots: string[]): Promise<boolean> => {
    const id = plots[0]!;
    const save = () => api.site(id, plots, saves.version(id) ?? "", false);
    if (id !== current.current) return (await onSite(async () => { saves.accepted(id, (await save()).project.version); told.current.onSaved(); return true; })) ?? false;
    return work("site", async () => {
      const { card: joined, project: next } = await save();
      if (current.current === id) setCard(joined);
      return next;
    });
  };

  const readZoning = () => work("zoning", async (id) => {
    const next = await api.zoning(id, project?.zoning != null);
    if (card?.plots.some((p) => p.zoneByUser)) {
      const { card: read } = await api.parcel(id);
      if (current.current === id) setCard(read);
    }
    return next;
  });
  const download = (variant: number, kind: "dxf" | "pdf") => saved().then(() => api.download(current.current, variant, kind)).catch(fail);
  const isOpen = useCallback(() => current.current, []);

  return { app, setApp, card, withPatch, within, project, busy, error, setError, unsaved, start, save, flush, saved, forget: saves.forget, open, work, readZoning, download, isOpen, checkSite, changeSite };
}
