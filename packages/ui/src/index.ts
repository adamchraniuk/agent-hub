export const MODES = ["light", "dark"] as const;
export type Mode = (typeof MODES)[number];

/** Every app reads it: the browser sends one cookie to all ports of a host. */
export const MODE_COOKIE = "agent-hub.mode";

export const isMode = (value: unknown): value is Mode => MODES.includes(value as Mode);

/** What the person chose. Undefined: the system decides, and `<html>` has no `data-mode`. */
export function modeInCookies(cookies: string | null | undefined): Mode | undefined {
  const value = cookies?.split(";").map((c) => c.trim()).find((c) => c.startsWith(`${MODE_COOKIE}=`))?.slice(MODE_COOKIE.length + 1);
  return isMode(value) ? value : undefined;
}
export const modeOf = (headers: Pick<Headers, "get">) => modeInCookies(headers.get("cookie"));
