import { localeOf, say, spoken } from "language";
import type { Project, ProjectPatch } from "@/lib/project";
import type { Skill } from "@/lib/skills";
import type { PlantPictures } from "@/lib/server/pictures";
import type { Located } from "@/lib/locate";
import type { ParcelCard } from "@/lib/types";

export interface AppState {
  account: { name: string; url: string };
  parcels: { id: string; title: string; private: boolean }[];
  skills: Skill[];
  model: { ready: boolean; fake: boolean; name: string; message: string };
  team: string[];
}

async function read<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({ error: say(`Błąd serwera (${response.status}).`, `Server error (${response.status}).`) }))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? say(`Błąd serwera (${response.status}).`, `Server error (${response.status}).`));
  return data;
}
const send = <T,>(method: string, path: string, body: unknown) =>
  fetch(`/api/${path}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => read<T>(r));

export const api = {
  state: () => fetch("/api/state").then((r) => read<AppState>(r)),
  parcel: (id: string, refresh = false) =>
    fetch(`/api/parcel?id=${encodeURIComponent(id)}${refresh ? "&refresh=1" : ""}`).then((r) => read<{ card: ParcelCard; stale: string | null; project: Project }>(r)),
  parcelAt: (lng: number, lat: number) => fetch(`/api/parcel-at?lng=${lng}&lat=${lat}`).then((r) => read<Located["places"][number]>(r)),
  find: (text: string) => fetch(`/api/find?q=${encodeURIComponent(text)}`).then((r) => read<Located>(r)),
  save: (id: string, patch: ProjectPatch) => send<Project>("PUT", "project", { id, patch }),
  zoning: (id: string) => send<Project>("POST", "zoning", { id }),
  pictures: (names: string[]) => send<PlantPictures>("POST", "plant-pictures", { names }),
  suggest: (id: string) => send<Project>("POST", "suggest", { id }),
  layouts: (id: string) => send<Project & { notice: string }>("POST", "layouts", { id }),
  revise: (id: string, variant: number, request: string) => send<Project>("POST", "revise", { id, variant, request }),
};

export const num = (v: number, digits = 2) => v.toLocaleString(localeOf(spoken()), { minimumFractionDigits: digits, maximumFractionDigits: digits });
