import { useSay } from "language/react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ProjectPatch } from "@/lib/project";
import { hearOfChanges, tellOfChange } from "@/lib/projectChanges";
import type { CountedState, ListedProject } from "@/lib/projectList";
import { api } from "../api";

const REST_MS = 120;

const withStates = (projects: ListedProject[], states: CountedState[]) => projects.map((p): ListedProject => {
  const found = states.find(({ id, version }) => id === p.id && version === p.version);
  return found && p.state.kind === "counting" ? { ...p, state: found.state, variant: found.variant, shapes: found.shapes ?? p.shapes } : p;
});
const isCounting = ({ state }: ListedProject) => state.kind === "counting";

/** The projects of the person. Their states come after them, and only while somebody looks. */
export function useProjects() {
  const say = useSay();
  const words = useRef(say);
  words.current = say;
  const [projects, setProjects] = useState<ListedProject[] | null>(null);
  const [error, setError] = useState("");
  const [stuck, setStuck] = useState(false);
  const [seen, setSeen] = useState(true);
  const asked = useRef(0);
  const list = useRef(projects);
  list.current = projects;

  const newest = useRef<Promise<void>>(Promise.resolve());

  /** Ends when the newest list is there, also when a later load has overtaken this one. */
  const load = useCallback((): Promise<void> => {
    const mine = ++asked.current;
    const read = async () => {
      try {
        const { projects } = await api.projects();
        if (mine !== asked.current) return newest.current;
        list.current = projects;
        setProjects(projects);
        setStuck(false);
      } catch (e) {
        if (mine !== asked.current) return newest.current;
        setError(e instanceof Error ? e.message : String(e));
      }
    };
    return (newest.current = read());
  }, []);

  useEffect(() => {
    void load();
    const look = () => { const now = document.visibilityState === "visible"; setSeen(now); if (now) void load(); };
    const stop = hearOfChanges(() => void load());
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    return () => { asked.current++; newest.current = Promise.resolve(); stop(); document.removeEventListener("visibilitychange", look); window.removeEventListener("focus", look); };
  }, [load]);

  const counting = projects?.some(isCounting) ?? false;
  useEffect(() => {
    if (!counting || !seen || stuck) return;
    const leave = new AbortController();
    const count = async () => {
      while (!leave.signal.aborted) {
        const { states, left } = await api.projectStates(leave.signal);
        if (leave.signal.aborted) return;
        const next = withStates(list.current ?? [], states);
        list.current = next;
        setProjects(next);
        if (!next.some(isCounting)) return;
        // What is not among the counted ones was changed meanwhile.
        if (!left) await load();
        await new Promise((done) => setTimeout(done, REST_MS));
      }
    };
    count().catch((e: unknown) => {
      if (leave.signal.aborted) return;
      setStuck(true);
      setError(e instanceof Error ? e.message : String(e));
    });
    return () => leave.abort();
  }, [counting, seen, stuck, load]);

  /** Returns whether it was saved. */
  const save = async (id: string, patch: ProjectPatch): Promise<boolean> => {
    const project = list.current?.find((p) => p.id === id);
    if (!project) return false;
    setError("");
    try {
      await api.save(id, patch, project.version);
      tellOfChange();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      await load();
    }
  };
  return { projects, error, setError, stuck, again: () => { setError(""); setStuck(false); void load(); }, save };
}
