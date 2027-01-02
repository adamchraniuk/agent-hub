"use client";

import { useHost } from "./useHost";
import { Workspace } from "./Workspace";

/** The editor of one plot, alone or in the window of a conversation in the hub. */
export function Editor({ hub }: { hub: string }) {
  return <Workspace host={useHost(hub)} />;
}
