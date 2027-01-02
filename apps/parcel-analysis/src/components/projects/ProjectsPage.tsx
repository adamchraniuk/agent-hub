"use client";

import { useHost } from "../useHost";
import { type Place, Projects } from "./Projects";

export function ProjectsPage({ hub, ...props }: { hub: string; place: Place; embedded: boolean; account: { name: string; url: string } | null }) {
  return <Projects {...props} host={useHost(hub)} />;
}
