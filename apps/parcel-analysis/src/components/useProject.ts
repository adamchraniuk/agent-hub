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

/** What a change of the site would do, or the plot without which it cannot be made. */
export type SiteAnswer = SiteChange | { between: string; message: string };
export type Work = "parcel" | "site" | "zoning" | "suggest" | "layouts" | "revise";

interface Events {
  /** Another plot is being opened, so what was chosen on the last one ends. */
  onLeave: () => void;
  /** The project came from the server, and changes made before it cannot be taken back. `kept`: the plot was open before, or the hub shows it. `before`: what was shown of the same plot. */
  onLoaded: (project: Project, kept: boolean, before: Project | null) => void;
}

const AGAIN = 5_000;

/** The open plot and its project: loading, autosave, and what happens when another window saved it first. */
export function useProject(events: Events) {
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
  const failed = useRef(false);
  const shown = useRef(project);
  shown.current = project;
  const [start, setStart] = useState<MapStart | null>(null);
  /** The card as it will be with these symbols. */
  const withPatch = (patch: Partial<Pick<ProjectPatch, "zoneSymbol" | "zoneSymbols">>) => plain && project && withUser(plain, { ...project, ...patch } as Project);
  const card = useMemo(() => plain && (project ? withUser(plain, project) : plain), [plain, project?.zoneSymbol, project?.zoneSymbols, project?.withoutReadLines, project?.assumptions]);
  const current = useRef("");
  const wanted = useRef("");
  const framed = useRef(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef<{ id: string; patch: ProjectPatch; timer: ReturnType<typeof setTimeout> | undefined } | null>(null);

  const fail = useCallback((e: unknown) => setError(e instanceof Error ? e.message : String(e)), []);

  /** The version of each plot that this window last saw saved. */
  const versions = useRef(new Map<string, string>());
  /** The plot whose newer state is being loaded. What is changed until then would write over it. */
  const outdated = useRef("");
  const reload = useRef<(id: string) => Promise<void>>(async () => {});
  const settle = (reason: string) => { failed.current = reason !== ""; setUnsaved(reason); };
  const drop = (id: string) => {
    if (pending.current?.id !== id) return false;
    clearTimeout(pending.current.timer);
    pending.current = null;
    settle("");
    return true;
  };
  const flushAgain = useRef<() => Promise<unknown>>(async () => {});
  const flush = useCallback(() => {
    const p = pending.current;
    if (p) {
      clearTimeout(p.timer);
      pending.current = null;
      queue.current = queue.current.then(() => api.save(p.id, p.patch, versions.current.get(p.id) ?? "")).then((saved) => { versions.current.set(p.id, saved.version ?? ""); settle(""); }, (e: unknown) => {
        if (!(e instanceof Refused) || e.status !== 412) {
          const later = pending.current;
          if (later && later.id !== p.id) {
            settle("");
            return fail(e);
          }
          if (later) clearTimeout(later.timer);
          // Sent again unchanged it would be refused again, so it waits for the next change or the button.
          const refused = e instanceof Refused && e.status < 500 && e.status !== 429;
          pending.current = { id: p.id, patch: { ...p.patch, ...later?.patch }, timer: refused && !later ? undefined : setTimeout(() => void flushAgain.current(), later ? 250 : AGAIN) };
          return settle(e instanceof Refused ? e.message : words.current("Brak połączenia z serwerem.", "There is no connection to the server."));
        }
        settle("");
        if (current.current !== p.id) return fail(e);
        drop(p.id);
        if (outdated.current === p.id) return;
        if (wanted.current !== p.id) return fail(e);
        outdated.current = p.id;
        void reload.current(p.id).then(() => { outdated.current = ""; fail(e); });
      });
    }
    return queue.current;
  }, [fail]);
  flushAgain.current = flush;
  /** For work on the server, which must not start from a state without the last changes. */
  const saved = useCallback(async () => {
    await flush();
    if (failed.current) throw new Error(words.current("Najpierw muszą się zapisać ostatnie zmiany.", "The last changes must be saved first."));
  }, [flush]);

  /** Shows a change at once and stores it shortly after, so that dragging does not send a request per pixel. */
  const save = useCallback((patch: ProjectPatch) => {
    const id = current.current;
    if (outdated.current === id) return;
    setProject((p) => (p && p.parcelId === id ? ({ ...p, ...patch } as Project) : p));
    if (pending.current && pending.current.id !== id) void flush();
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = { id, patch: { ...pending.current?.patch, ...patch }, timer: setTimeout(() => void flush(), 250) };
  }, [flush]);

  const open = useCallback(async (id: string, refresh = false, stay = false) => {
    wanted.current = id;
    setBusy("parcel");
    setError("");
    if (!refresh && !stay) told.current.onLeave();
    try {
      await flush();
      const data = await api.parcel(id, refresh);
      if (wanted.current !== id) return;
      const before = current.current === id ? shown.current : null;
      current.current = id;
      setCard(data.card);
      setWithin(data.within);
      if (!framed.current) history.replaceState(null, "", `?parcel=${encodeURIComponent(id)}`);
      const newer = versions.current.has(id) && versions.current.get(id) !== (data.project.version ?? "");
      const lost = newer && drop(id);
      versions.current.set(id, data.project.version ?? "");
      const next = pending.current?.id === id ? ({ ...data.project, ...pending.current.patch } as Project) : data.project;
      setProject(next);
      told.current.onLoaded(next, stay || framed.current, before);
      if (data.stale) setError(data.stale);
      if (lost) setError(words.current("Projekt zmienił się w międzyczasie. Pokazuję aktualny, a ostatnia zmiana stąd nie została zapisana.", "The project was changed meanwhile. This is the present one, and the last change from here was not saved."));
    } catch (e) {
      if (wanted.current === id) fail(e);
    } finally {
      if (wanted.current === id) setBusy(null);
    }
  }, [flush, fail]);
  reload.current = (id) => open(id, false, true);

  useEffect(() => {
    api.state().then((s) => {
      showSpecies(s.species);
      showPieces(s.pieces);
      setApp(s);
      const query = new URLSearchParams(location.search);
      framed.current = query.get("embed") === "1";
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
      versions.current.set(id, next.version ?? "");
      if (current.current === id) {
        setProject(next);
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
    else versions.current.set(id, (await api.parcel(id)).project.version ?? "");
    return api.site(id, plots, versions.current.get(id) ?? "", true).catch((e: unknown) => {
      if (e instanceof Refused && e.between) return { between: e.between, message: e.message };
      throw e;
    });
  });
  const changeSite = async (plots: string[]): Promise<boolean> => {
    const id = plots[0]!;
    const save = () => api.site(id, plots, versions.current.get(id) ?? "", false);
    if (id !== current.current) return (await onSite(async () => { versions.current.set(id, (await save()).project.version ?? ""); return true; })) ?? false;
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

  return { app, setApp, card, withPatch, within, project, busy, error, setError, unsaved, start, save, flush, saved, open, work, readZoning, download, isOpen, checkSite, changeSite };
}
