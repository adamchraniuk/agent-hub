"use client";

import { useEffect, useRef, useState } from "react";
import { hearOfChanges } from "@/lib/projectChanges";
import { Projects } from "./projects/Projects";
import { type How, useHost, type View } from "./useHost";
import { Workspace } from "./Workspace";

const NAMES = ["tab", "parcel", "variant", "step", "at"] as const;
const same = (a: View, b: View) => NAMES.every((name) => (a[name] ?? "") === (b[name] ?? ""));
/** The same plot, or the same place without one. */
const samePage = (a: View, b: View) => a.tab === b.tab && a.parcel === b.parcel && a.at === b.at;

/** The plots as an app of the hub. All its places are one page, so the frame loads only once. The address is in the hub. */
export function PlotsApp({ hub, first }: { hub: string; first: View }) {
  /** Another `page` is another visit, and another `turn` shows the same plot at another step. */
  const [shown, setShown] = useState({ view: first, page: 0, turn: 0 });
  const now = useRef(shown.view);
  /** False when the changes of the open plot could not be saved and nobody has agreed to lose them. */
  const mayLeave = useRef<() => Promise<boolean>>(async () => true);
  const visit = useRef(0);

  const go = async (next: View, how?: How) => {
    const own = ++visit.current;
    if (same(next, now.current)) return;
    const leaves = !samePage(next, now.current);
    if (leaves && !(await mayLeave.current())) {
      if (own === visit.current) host.place(now.current, "replaceState");
      return;
    }
    if (own !== visit.current) return;
    now.current = next;
    setShown(({ page, turn }) => ({ view: next, page: page + Number(leaves), turn: turn + 1 }));
    if (how) host.place(next, how);
  };
  const host = useHost(hub, (view) => void go(view));
  /** The editor has moved by itself, so it stays as it is. */
  const moved = (next: View) => {
    if (same(next, now.current)) return;
    const how = samePage(next, now.current) ? "replaceState" : "pushState";
    now.current = next;
    setShown((all) => ({ ...all, view: next }));
    host.place(next, how);
  };
  useEffect(() => hearOfChanges(host.changed), []);

  const { view, page, turn } = shown;
  const isEditor = view.tab === "new" || (!view.tab && view.parcel);
  return isEditor
    ? <Workspace key={page} host={host} app={{ view, turn, onMoved: moved, mayLeave }} />
    : <Projects key={page} place={view.tab === "tasks" ? "tasks" : "projects"} host={host} app={{ hub, onGo: (next) => void go(next, "pushState") }} account={null} />;
}
