import { allows, type Identity, type Role } from "auth-client";
import type { Both } from "language";
import type { IconName } from "ui/react";
import type { InvoicesView, WaitingAgent, WaitingKind } from "./contract";

export interface AppPlace { id: string; name: Both<string>; icon: IconName; /** What waits there for the person: the matters to go through one by one, or the things of one kind. */ counts?: "matters" | WaitingKind }
interface App {
  agent: WaitingAgent;
  role: Role;
  icon: IconName;
  name: Both<string>;
  ask: Both<string>;
  talks: Both<string>;
  go: Both<string>;
  /** The first one opens when the address names none. */
  places: readonly [AppPlace, ...AppPlace[]];
  add: { id: string; name: Both<string> };
}
export const APP_IDS = ["invoices"] as const;
export type AppId = (typeof APP_IDS)[number];
/** An agent that has places of its own in the hub, beside the chat. */
export const APPS: Record<AppId, App> = {
  invoices: {
    agent: "invoices", role: "guest", icon: "layers",
    name: { pl: "Faktury", en: "Invoices" }, ask: { pl: "Zapytaj o faktury", en: "Ask about the invoices" }, talks: { pl: "Rozmowy o fakturach", en: "Conversations about invoices" }, go: { pl: "Przejdź do Faktur", en: "Go to the Invoices" },
    places: [
      { id: "start", name: { pl: "Start", en: "Start" }, icon: "desk" },
      { id: "list", name: { pl: "Faktury", en: "Invoices" }, icon: "list" },
      { id: "queue", name: { pl: "Do sprawdzenia", en: "To check" }, icon: "check", counts: "matters" },
      { id: "messages", name: { pl: "Wiadomości", en: "Messages" }, icon: "chat", counts: "message" },
      { id: "report", name: { pl: "Raporty", en: "Reports" }, icon: "chart" },
    ],
    add: { id: "add", name: { pl: "Dodaj faktury", en: "Add invoices" } },
  },
};
export const isApp = (id: string): id is AppId => (APP_IDS as readonly string[]).includes(id);
export const mayUseApp = (who: Pick<Identity, "role"> | null, { role }: Pick<App, "role">): boolean => !!who && allows({ id: "", name: "", guests: [], viaHub: false, ...who }, role);

/** What the address may say about the screen, besides the place. */
const NAMES = ["company", "month", "state", "source", "invoice", "finding", "message", "import"] as const;
/** What stays when the person goes to another place. */
const KEPT: readonly Name[] = ["company", "month", "state", "source"];
type Name = (typeof NAMES)[number];
export type AppView = Partial<Record<Name, string>>;
export interface AppAddress { app: AppId; place: string; view: AppView; talk: string | null }
const MAX_VALUE = 200;

export const placesOf = (app: AppId): string[] => [...APPS[app].places, APPS[app].add].map(({ id }) => id);
/** Where in an app this address is, or null when it is outside them. */
export function appAt(path: string, query: URLSearchParams): AppAddress | null {
  const [, app, place = ""] = /^\/apps\/([^/]+)(?:\/([^/]+))?\/?$/.exec(path) ?? [];
  if (!app || !isApp(app)) return null;
  return { app, place: placesOf(app).includes(place) ? place : APPS[app].places[0].id, view: viewIn(Object.fromEntries(query)), talk: query.get("c") };
}
/** Only the known names, in one order, so that the same view has one address. */
export const viewIn = (said: Record<string, unknown>): AppView => Object.fromEntries(NAMES.flatMap((name) => { const value = said[name]; return typeof value === "string" && value && value.length <= MAX_VALUE ? [[name, value]] : []; }));
export function addressIn({ app, place, view, talk }: AppAddress): string {
  const query = new URLSearchParams([...Object.entries(viewIn(view)), ...(talk ? [["c", talk]] : [])]);
  return `/apps/${app}/${place}${query.size ? `?${query}` : ""}`;
}
export const atPlace = (at: AppAddress, place: string): string => addressIn({ ...at, place, view: Object.fromEntries(KEPT.flatMap((name) => (at.view[name] ? [[name, at.view[name]]] : []))) });
/** Where an app shows what an answer is about. */
export const placeFor = ({ tab, ...view }: InvoicesView): Pick<AppAddress, "place" | "view"> => ({ place: tab ?? (view.import ? "add" : view.message ? "messages" : "list"), view });
