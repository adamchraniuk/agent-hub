import { allows, type Identity, type Role } from "auth-client";
import type { Both } from "language";
import type { IconName } from "ui/react";
import { type InvoicesView, PLOT_ID, type PlotsView, type WaitingAgent, type WaitingKind } from "./contract";

export interface AppPlace { id: string; name: Both<string>; icon: IconName; /** What waits there for the person: the matters to go through one by one, or the things of one kind. */ counts?: "matters" | WaitingKind }
/** What an address may say about a screen, besides the place. */
type Name = "company" | "month" | "state" | "source" | "invoice" | "finding" | "message" | "import" | "parcel" | "variant" | "step" | "at";
/** An address with something else has nothing of it. */
const FORMS: Partial<Record<Name, RegExp>> = { parcel: PLOT_ID, variant: /^\d{1,2}$/, at: /^-?\d{1,3}(\.\d+)?,-?\d{1,3}(\.\d+)?,\d{1,2}$/ };
interface App {
  agent: WaitingAgent;
  role: Role;
  icon: IconName;
  name: Both<string>;
  ask: Both<string>;
  talks: Both<string>;
  go: Both<string>;
  /** What the number of the app counts and the desk does not. */
  apart: Both<string>;
  /** The first one opens when the address names none. */
  places: readonly [AppPlace, ...AppPlace[]];
  add: { id: string; name: Both<string> };
  names: readonly Name[];
  /** What stays when the person goes to another place. */
  kept: readonly Name[];
}
export const APP_IDS = ["invoices", "plots"] as const;
export type AppId = (typeof APP_IDS)[number];
/** An agent that has places of its own in the hub, beside the chat. */
export const APPS: Record<AppId, App> = {
  invoices: {
    agent: "invoices", role: "guest", icon: "layers",
    name: { pl: "Faktury", en: "Invoices" }, ask: { pl: "Zapytaj o faktury", en: "Ask about the invoices" }, talks: { pl: "Rozmowy o fakturach", en: "Conversations about invoices" }, go: { pl: "Przejdź do Faktur", en: "Go to the Invoices" },
    apart: { pl: "sprawy odłożone, czekające na odpowiedź firmy i te z niewysłanych wiadomości", en: "what was put off, what waits for an answer of a company, and what is in messages that are not sent" },
    places: [
      { id: "start", name: { pl: "Start", en: "Start" }, icon: "desk" },
      { id: "list", name: { pl: "Faktury", en: "Invoices" }, icon: "list" },
      { id: "queue", name: { pl: "Do sprawdzenia", en: "To check" }, icon: "check", counts: "matters" },
      { id: "messages", name: { pl: "Wiadomości", en: "Messages" }, icon: "chat", counts: "message" },
      { id: "report", name: { pl: "Raporty", en: "Reports" }, icon: "chart" },
    ],
    add: { id: "add", name: { pl: "Dodaj faktury", en: "Add invoices" } },
    names: ["company", "month", "state", "source", "invoice", "finding", "message", "import"], kept: ["company", "month", "state", "source"],
  },
  plots: {
    agent: "parcel", role: "guest", icon: "map",
    name: { pl: "Działki", en: "Plots" }, ask: { pl: "Zapytaj o działki", en: "Ask about the plots" }, talks: { pl: "Rozmowy o działkach", en: "Conversations about plots" }, go: { pl: "Przejdź do Działek", en: "Go to the Plots" },
    apart: { pl: "sprawy odłożone", en: "what was put off" },
    places: [
      { id: "projects", name: { pl: "Projekty", en: "Projects" }, icon: "layers", counts: "matters" },
      { id: "tasks", name: { pl: "Zadania", en: "Tasks" }, icon: "check" },
    ],
    add: { id: "new", name: { pl: "Nowa działka", en: "New plot" } },
    names: ["parcel", "variant", "step", "at"], kept: [],
  },
};
export const isApp = (id: string): id is AppId => (APP_IDS as readonly string[]).includes(id);
export const mayUseApp = (who: Pick<Identity, "role"> | null, { role }: Pick<App, "role">): boolean => !!who && allows({ id: "", name: "", guests: [], viaHub: false, ...who }, role);

export type AppView = Partial<Record<Name, string>>;
export interface AppAddress { app: AppId; place: string; view: AppView; talk: string | null }
const MAX_VALUE = 200;

export const placesOf = (app: AppId): string[] => [...APPS[app].places, APPS[app].add].map(({ id }) => id);
/** Where in an app this address is, or null when it is outside them. */
export function appAt(path: string, query: URLSearchParams): AppAddress | null {
  const [, app, place = ""] = /^\/apps\/([^/]+)(?:\/([^/]+))?\/?$/.exec(path) ?? [];
  if (!app || !isApp(app)) return null;
  return { app, place: placesOf(app).includes(place) ? place : APPS[app].places[0].id, view: viewIn(app, Object.fromEntries(query)), talk: query.get("c") };
}
/** Only the names that the app knows, in one order, so that the same view has one address. */
export const viewIn = (app: AppId, said: Record<string, unknown>): AppView => Object.fromEntries(APPS[app].names.flatMap((name) => { const value = said[name]; return typeof value === "string" && value && value.length <= MAX_VALUE && (FORMS[name]?.test(value) ?? true) ? [[name, value]] : []; }));
export function addressIn({ app, place, view, talk }: AppAddress): string {
  const query = new URLSearchParams([...Object.entries(viewIn(app, view)), ...(talk ? [["c", talk]] : [])]);
  return `/apps/${app}/${place}${query.size ? `?${query}` : ""}`;
}
export const atPlace = (at: AppAddress, place: string): string => addressIn({ ...at, place, view: Object.fromEntries(APPS[at.app].kept.flatMap((name) => (at.view[name] ? [[name, at.view[name]]] : []))) });
/** Where an app shows what an answer is about. */
export const placeFor = ({ tab, ...view }: InvoicesView): Pick<AppAddress, "place" | "view"> => ({ place: tab ?? (view.import ? "add" : view.message ? "messages" : "list"), view });
export const plotsPlaceFor = (view: PlotsView): Pick<AppAddress, "place" | "view"> => ({ place: view.parcel ? "projects" : "new", view: { ...view } });
