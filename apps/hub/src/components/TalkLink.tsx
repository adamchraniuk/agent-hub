"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { appAt } from "@/lib/apps";

const appOf = (path: string) => appAt(path, new URLSearchParams())?.app;
/** From one conversation to another, to the desk, or to another place of the same app, only the address changes. A trip to the server would let the next words fall into the conversation that is left. */
export const goInPage = (href: string): boolean => {
  const [path] = href.split("?") as [string];
  const app = appOf(location.pathname);
  if (app ? appOf(path) !== app : location.pathname !== "/" || path !== "/") return false;
  if (location.pathname + location.search !== href) history.pushState(null, "", href);
  return true;
};

export function TalkLink({ href, ...rest }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  return <Link {...rest} href={href} onNavigate={(event) => { if (goInPage(href)) event.preventDefault(); }} />;
}
