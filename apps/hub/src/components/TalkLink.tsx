"use client";

import Link from "next/link";
import type { ComponentProps } from "react";

/** From one conversation to another, or to the desk, only the address changes. A trip to the server would let the next words fall into the conversation that is left. */
export const goInPage = (href: string): boolean => {
  if (location.pathname !== "/" || !/^\/(\?|$)/.test(href)) return false;
  if (location.pathname + location.search !== href) history.pushState(null, "", href);
  return true;
};

export function TalkLink({ href, ...rest }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  return <Link {...rest} href={href} onNavigate={(event) => { if (goInPage(href)) event.preventDefault(); }} />;
}
