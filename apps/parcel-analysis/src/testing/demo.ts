import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildCard } from "@/lib/card";
import { fixtureName } from "@/lib/demo";
import type { ParcelCard, ParcelSources, PlanReading } from "@/lib/types";

const read = <T>(id: string, end: string) => JSON.parse(readFileSync(join(process.cwd(), "fixtures", "parcels", `${fixtureName(id)}${end}`), "utf8")) as T;

export const demoSources = (id: string) => read<ParcelSources>(id, ".json");
export const demoCard = (id: string): ParcelCard =>
  buildCard(demoSources(id), true, existsSync(join(process.cwd(), "fixtures", "parcels", `${fixtureName(id)}.plan.json`)) ? read<PlanReading>(id, ".plan.json") : null);
