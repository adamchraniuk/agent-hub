import { localeOf, say, spoken } from "language";
import type { Project, ProjectPatch } from "@/lib/project";
import type { CountedStates, ListedProject } from "@/lib/projectList";
import type { Species } from "@/lib/garden/catalogue";
import type { Moment } from "@/lib/garden/growth";
import type { Piece } from "@/lib/garden/pieces/piece";
import type { SpeciesDraft } from "@/lib/garden/speciesDraft";
import type { Skill } from "@/lib/skills";
import type { PlantPictures } from "@/lib/server/pictures";
import type { SiteChange } from "@/lib/server/service";
import type { ManagedSpecies } from "@/lib/server/manageSpecies";
import type { Picture } from "@/lib/sources/pictures";
import type { Located } from "@/lib/locate";
import type { ParcelCard } from "@/lib/types";

export interface PlanLayer {
  image: string;
  box: { minX: number; minY: number; maxX: number; maxY: number };
}

export interface AppState {
  account: { name: string; url: string };
  parcels: { id: string; title: string; private: boolean }[];
  skills: Skill[];
  species: Species[];
  pieces: Piece[];
  model: { ready: boolean; fake: boolean; name: string; message: string };
  /** Making realistic pictures: set up here, and allowed for this person. */
  pictures: { ready: boolean; name: string; allowed: boolean };
  team: string[];
}

export class Refused extends Error {
  constructor(message: string, readonly status: number, readonly fields: Record<string, string> = {}, /** The plot that lies between plots which cannot be joined without it. */ readonly between?: string) { super(message); }
}

async function read<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({ error: say(`Błąd serwera (${response.status}).`, `Server error (${response.status}).`) }))) as T & { error?: string; fields?: Record<string, string>; between?: string };
  if (!response.ok) throw new Refused(data.error ?? say(`Błąd serwera (${response.status}).`, `Server error (${response.status}).`), response.status, data.fields, data.between);
  return data;
}
const send = <T,>(method: string, path: string, body: unknown) =>
  fetch(`/api/${path}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => read<T>(r));

export const api = {
  projects: () => fetch("/api/projects").then((r) => read<{ projects: ListedProject[] }>(r)),
  projectStates: (signal: AbortSignal) => fetch("/api/projects/states", { signal }).then((r) => read<CountedStates>(r)),
  state: () => fetch("/api/state").then((r) => read<AppState>(r)),
  parcel: (id: string, refresh = false) =>
    fetch(`/api/parcel?id=${encodeURIComponent(id)}${refresh ? "&refresh=1" : ""}`).then((r) => read<{ card: ParcelCard; stale: string | null; project: Project; within: string[][] }>(r)),
  site: (id: string, plots: string[], version: string, check: boolean) => send<SiteChange & { card: ParcelCard; project: Project }>("POST", "site", { id, plots, version, check }),
  drawing: (id: string) => fetch(`/api/drawing?id=${encodeURIComponent(id)}`).then((r) => read<PlanLayer>(r)),
  parcelAt: (lng: number, lat: number) => fetch(`/api/parcel-at?lng=${lng}&lat=${lat}`).then((r) => read<Located["places"][number]>(r)),
  find: (text: string) => fetch(`/api/find?q=${encodeURIComponent(text)}`).then((r) => read<Located>(r)),
  save: (id: string, patch: ProjectPatch, version: string) => send<Project>("PUT", "project", { id, patch, version }),
  /** A link would open the text of a refusal in the place of the editor. */
  download: async (id: string, variant: number, kind: "dxf" | "pdf") => {
    const response = await fetch(`/api/export/${kind}?id=${encodeURIComponent(id)}&variant=${variant}`);
    if (!response.ok) return void (await read(response));
    const url = URL.createObjectURL(await response.blob());
    const link = Object.assign(document.createElement("a"), { href: url, download: /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? `plot.${kind}` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  },
  zoning: (id: string, again: boolean) => send<Project>("POST", "zoning", { id, again }),
  pictures: (names: string[]) => send<PlantPictures>("POST", "plant-pictures", { names }),
  species: () => fetch("/api/species").then((r) => read<{ species: Species[] }>(r)),
  managedSpecies: () => fetch("/api/species/manage").then((r) => read<{ species: ManagedSpecies[] }>(r)),
  addSpecies: (draft: SpeciesDraft) => send<ManagedSpecies>("POST", "species/manage", { draft }),
  saveSpecies: (id: string, version: string, draft: SpeciesDraft) => send<ManagedSpecies>("PUT", "species/manage", { id, version, draft }),
  hideSpecies: (id: string, version: string, hidden: boolean) => send<ManagedSpecies>("POST", "species/hide", { id, version, hidden }),
  restoreSpecies: (id: string, version: string) => send<ManagedSpecies>("POST", "species/restore", { id, version }),
  speciesPhotos: (latin: string) => fetch(`/api/species/photos?latin=${encodeURIComponent(latin)}`).then((r) => read<{ photos: Picture[] }>(r)),
  suggest: (id: string) => send<Project>("POST", "suggest", { id }),
  layouts: (id: string) => send<Project & { notice: string }>("POST", "layouts", { id }),
  picture: async (body: { id: string; variant: number; moment: Moment; ratio: string; view: string; board?: { image: string; photos: string[] } }, signal: AbortSignal): Promise<Blob> => {
    const response = await fetch("/api/garden-picture", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
    return response.ok ? response.blob() : read<Blob>(response);
  },
  revise: (id: string, variant: number, request: string) => send<Project & { notice: string }>("POST", "revise", { id, variant, request }),
};

export const num = (v: number, digits = 2) => v.toLocaleString(localeOf(spoken()), { minimumFractionDigits: digits, maximumFractionDigits: digits });
