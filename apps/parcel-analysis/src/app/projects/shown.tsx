import { headers } from "next/headers";
import type { Place } from "@/components/projects/Projects";
import { ProjectsPage } from "@/components/projects/ProjectsPage";
import { auth } from "@/lib/server/access";
import { hubOrigin } from "@/lib/server/hub";
import "./projects.css";

export type Asked = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function shown(place: Place, { searchParams }: Asked) {
  const sent = await headers();
  const who = await auth().identify(sent);
  return <ProjectsPage place={place} embedded={(await searchParams).embed === "1"} hub={hubOrigin()} account={who && { name: who.name, url: auth().loginUrl(`http://${sent.get("host")}/projects`) }} />;
}
