import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fixtureName } from "@/lib/demo";
import { buildSiteCard } from "@/lib/site";
import type { LayoutElement, ParcelCard, ParcelSources, PlanReading } from "@/lib/types";

const read = <T>(id: string, end: string) => JSON.parse(readFileSync(join(process.cwd(), "fixtures", "parcels", `${fixtureName(id)}${end}`), "utf8")) as T;

export const demoSources = (id: string) => read<ParcelSources>(id, ".json");
export const demoPart = (id: string) => ({ sources: demoSources(id), fromFixture: true, reading: existsSync(join(process.cwd(), "fixtures", "parcels", `${fixtureName(id)}.plan.json`)) ? read<PlanReading>(id, ".plan.json") : null });
export const demoCard = (id: string): ParcelCard => buildSiteCard([demoPart(id)]);
/** The two saved layouts of the demo site. */
export const siteLayout = () => JSON.parse(readFileSync(join(process.cwd(), "fixtures", "layouts", "326201_1.4119.16-9+16-10.json"), "utf8")) as LayoutElement[][];
