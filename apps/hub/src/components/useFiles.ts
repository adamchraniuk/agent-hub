import { useSay } from "language/react";
import { generateId } from "ai";
import { useEffect, useRef, useState } from "react";
import type { FileRef, FilesOffer } from "@/lib/contract";
import { refusalOf, takerOf } from "@/lib/files";
import { api, messageOf, passFile, useApi } from "./api";

export interface Picked {
  key: string;
  file: File;
  problem?: string;
  /** Nobody takes it, so it is not sent. Another problem goes away when the message is sent again. */
  refused?: boolean;
  /** Passed on already, for a message that was not accepted then. */
  ref?: FileRef;
}
export type Files = ReturnType<typeof useFiles>;

const same = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

/** The files for the next message. `active` when they can also be dropped anywhere on the page. */
export function useFiles(active: boolean) {
  const say = useSay();
  const offers = useApi<FilesOffer[]>("/api/files");
  const [picked, setPicked] = useState<Picked[]>([]);
  const [over, setOver] = useState(false);
  const [sending, setSending] = useState(false);
  /** The list of now, for work that goes on while the page draws an older one. */
  const all = useRef(picked);
  const asking = useRef<Promise<void>>(Promise.resolve());
  const change = (next: Picked[]) => { all.current = next; setPicked(next); };

  const check = (known: FilesOffer[]) => {
    const next: Picked[] = [];
    for (const { key, file, ref, problem: before, refused } of all.current) {
      const one: Picked = { key, file, ref, problem: refused ? undefined : before };
      const atOnce = takerOf(known, one.file.name)?.atOnce ?? 0;
      const problem = refusalOf(say, known, one.file) ?? (next.filter(({ refused }) => !refused).length >= atOnce ? `${say("Za dużo plików. Najwyżej naraz", "Too many files. At most at once")}: ${atOnce}.` : null);
      next.push(problem ? { ...one, problem, refused: true } : one);
    }
    change(next);
  };
  const add = (files: File[]) => {
    const fresh = files.filter((file) => !all.current.some((one) => same(one.file, file)));
    if (!fresh.length) return;
    change([...all.current, ...fresh.map((file) => ({ key: generateId(), file }))]);
    if (offers.data?.length) return check(offers.data);
    asking.current = api<FilesOffer[]>("/api/files").catch(() => []).then((known) => { offers.set(known); check(known); });
  };
  const remove = (key: string) => {
    change(all.current.filter((one) => one.key !== key));
    if (offers.data?.length) check(offers.data);
  };
  /** Passes the files on to their agent. One that the agent refuses stays here with the reason, and the others go. */
  const pass = async (): Promise<FileRef[]> => {
    setSending(true);
    await asking.current;
    const refs: FileRef[] = [];
    for (const { key, file, ref, refused } of all.current) {
      if (refused) continue;
      const now = (more: Partial<Picked>) => change(all.current.map((one) => (one.key === key ? { ...one, ...more } : one)));
      try {
        const passed = ref ?? (await passFile(file));
        refs.push(passed);
        now({ ref: passed, problem: undefined });
      } catch (error) {
        now({ problem: messageOf(error) });
      }
    }
    setSending(false);
    return refs;
  };
  const sent = (refs: FileRef[]) => change(all.current.filter((one) => !one.refused && !refs.some(({ id }) => id === one.ref?.id)));

  const latest = useRef(add);
  latest.current = add;
  useEffect(() => {
    if (!active) return;
    const withFiles = (work: (event: DragEvent) => void) => (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      work(event);
    };
    const drag = withFiles(() => setOver(true));
    const leave = (event: DragEvent) => { if (!event.relatedTarget) setOver(false); };
    const drop = withFiles((event) => { setOver(false); latest.current([...event.dataTransfer!.files]); });
    window.addEventListener("dragover", drag);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", drag);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
      setOver(false);
    };
  }, [active]);

  return { offers: offers.data ?? [], picked, ready: picked.some((one) => !one.refused), over, sending, add, remove, pass, sent };
}
